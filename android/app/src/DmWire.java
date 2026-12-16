package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.spec.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;
import static org.fromnextworld.dafeiyu.offline.DmCore.*;

/** v1. ECDH domain and endpoint are deliberately independent of UsbSession/life163. */
final class DmWire {
    static final String SERVICE="dafeiyu.dm363.v1";
    static final int MAX=1048576;
    interface Gate {
        boolean alive();
        boolean armed();
        boolean confirm(String digits)throws Exception;
        void connected()throws Exception;
        void changed();
    }
    private static byte[] utf(String s){return s.getBytes(StandardCharsets.UTF_8);}
    static String b64(byte[] b){return Base64.getEncoder().encodeToString(b);}
    static byte[] raw(String s)throws IOException{
        byte[] b=Base64.getDecoder().decode(s);require(b64(b).equals(s));return b;
    }
    static byte[] sha(byte[] b)throws Exception{return MessageDigest.getInstance("SHA-256").digest(b);}
    static byte[] mac(byte[] key,byte[]... parts)throws Exception{
        Mac h=Mac.getInstance("HmacSHA256");h.init(new SecretKeySpec(key,"HmacSHA256"));
        for(byte[] p:parts)h.update(p);
        return h.doFinal();
    }
    static byte[] hkdf(byte[] shared,byte[] psk,byte[] t)throws Exception{
        byte[] prk=mac(sha(t),shared,psk),prev=new byte[0],m=new byte[96];
        for(int i=1;i<=3;i++){
            prev=mac(prk,prev,utf("dm363/v1"),new byte[]{(byte)i});
            System.arraycopy(prev,0,m,(i-1)*32,32);
        }
        Arrays.fill(prk,(byte)0);Arrays.fill(prev,(byte)0);return m;
    }
    static byte[] box(byte[] m,byte[] t,long n,boolean encrypt,byte[] data)throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(encrypt?Cipher.ENCRYPT_MODE:Cipher.DECRYPT_MODE,
            new SecretKeySpec(m,encrypt?32:0,32,"AES"),
            new GCMParameterSpec(128,ByteBuffer.allocate(12).putInt(0).putLong(n).array()));
        c.updateAAD(t);return c.doFinal(data);
    }
    private final DataInputStream in;
    private final DataOutputStream out;
    private final Gate gate;
    private final DmCore core;
    private long send,recv;
    private byte[] t,m;
    DmWire(InputStream input,OutputStream output,DmCore c,Gate g){
        in=new DataInputStream(input);out=new DataOutputStream(output);gate=g;core=c;
    }
    private Map<String,Object> read()throws Exception{
        int len=in.readInt();require(len>0&&len<=(m==null?4096:MAX));
        byte[] frame=new byte[len];in.readFully(frame);
        require(gate.alive());
        Map<String,Object> q=parse(frame);
        if(m==null)return q;
        require(q.size()==2&&num(q,"n")==recv&&recv<Integer.MAX_VALUE);
        return parse(box(m,t,recv++,false,raw(str(q,"box"))));
    }
    private void write(Map<String,Object> r)throws Exception{
        byte[] data=bytes(r);
        if(m!=null){
            require(send<Integer.MAX_VALUE);
            data=bytes(map("n",send,"box",b64(box(m,t,send,true,data))));send++;
        }
        require(data.length<=MAX&&gate.alive());
        out.writeInt(data.length);out.write(data);out.flush();
    }
    private void hello(Map<String,Object> q,long token)throws Exception{
        String op=str(q,"op");boolean pair=op.equals("pair");
        need(pair||op.equals("resume"),"UNSUPPORTED");
        need(q.size()==3&&(!pair||gate.armed()),"LOCKED");
        byte[] pin=core.binding(token,pair);
        KeyPairGenerator gen=KeyPairGenerator.getInstance("EC");
        gen.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair ephemeral=gen.generateKeyPair();
        byte[] mine=ephemeral.getPublic().getEncoded();String s=b64(mine);
        write(map("ok",true,"key",s));
        Map<String,Object> reveal=read();require(reveal.size()==1);
        String c=str(reveal,"key");
        require(MessageDigest.isEqual(sha(utf(c)),raw(str(q,"commit"))));
        byte[] peer=raw(c);
        require(peer.length==91&&mine.length==91&&!Arrays.equals(peer,mine)&&
            Arrays.equals(Arrays.copyOf(peer,27),Arrays.copyOf(mine,27)));
        KeyAgreement ec=KeyAgreement.getInstance("ECDH");ec.init(ephemeral.getPrivate());
        ec.doPhase(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(peer)),true);
        byte[] secret=ec.generateSecret();
        t=utf("dm363|1|"+op+"|"+c+"|"+s);
        byte[] keys=hkdf(secret,pair?new byte[0]:pin,t);
        Arrays.fill(secret,(byte)0);
        if(pin!=null)Arrays.fill(pin,(byte)0);
        try{
            if(pair){
                long code=(ByteBuffer.wrap(keys,64,4).getInt()&0xffffffffL)%1000000;
                need(gate.confirm(String.format(Locale.ROOT,"%06d",code)),DENIED);
            }
            need(gate.alive(),DENIED);
            gate.connected();
            Map<String,Object> ready=core.begin(token,pair?Arrays.copyOfRange(keys,64,96):null);
            m=keys;write(ready);
        }finally{if(m==null)Arrays.fill(keys,(byte)0);}
    }
    void serve()throws Exception{
        long token=core.epoch();
        require(gate.alive());
        try{
            Map<String,Object> q=read();
            if(num(q,"v")!=1){write(error("VERSION"));return;}
            if("ping".equals(q.get("op"))){
                write(map("v",1,"ok",true,"service","dm363","caps",Arrays.asList(CAPS)));return;
            }
            try{hello(q,token);}catch(Bad b){write(error(b.getMessage()));return;}
            for(;;){
                Map<String,Object> request=read();
                Map<String,Object> result;
                try{result=core.answer(token,request);}
                catch(Bad e){write(error(e.getMessage()));return;}
                catch(Exception e){write(error("STORAGE"));throw e;}
                gate.changed();
                write(result);
            }
        }finally{
            if(m!=null)Arrays.fill(m,(byte)0);
            core.lost(token);gate.changed();
        }
    }
}
