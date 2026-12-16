package org.fromnextworld.dafeiyu.offline;
import java.io.*;
import java.net.*;
import java.nio.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.ECPublicKey;
import java.security.spec.*;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;

/** Shell and the phone exchange only ephemeral public keys. Each message is a new,
 * non-retrying HTTP request with an authenticated counter and a distinct response key. */
final class RicePipe implements Closeable {
    static final int PORT=0;
    final String source,publicReply,offer;
    private final byte[] tx,rx,aad;
    private final Set<Socket> sockets=new HashSet<>();
    private volatile long until=System.nanoTime()+1800000000000L;
    private int requests;
    private long sent;
    private volatile boolean dead,claimed;
    private static byte[] utf(String s){return s.getBytes(StandardCharsets.UTF_8);}
    private static void need(boolean x)throws IOException{if(!x)throw new IOException();}
    private static byte[] mac(byte[] k,byte[] data)throws Exception{
        Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(k,"HmacSHA256"));return m.doFinal(data);
    }
    private static String hex(byte[] b){
        StringBuilder v=new StringBuilder();
        for(byte x:b)v.append(String.format(Locale.ROOT,"%02x",x&255));return v.toString();
    }
    RicePipe(String invitation)throws Exception{
        need(invitation!=null&&invitation.matches("[01][a-f0-9]{182}"));
        offer=invitation;source=offer.startsWith("1")?"DSH_COSYVOICE":"FIXTURE_ONLY";
        byte[] server=new byte[91];
        for(int i=0;i<91;i++)server[i]=(byte)Integer.parseInt(offer.substring(1+i*2,3+i*2),16);
        KeyPairGenerator gen=KeyPairGenerator.getInstance("EC");
        gen.initialize(new ECGenParameterSpec("secp256r1"));KeyPair kp=gen.generateKeyPair();
        publicReply=hex(kp.getPublic().getEncoded());need(publicReply.length()==182);
        ECPublicKey peer=(ECPublicKey)KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(server));
        need(peer.getParams().getOrder().equals(((ECPublicKey)kp.getPublic()).getParams().getOrder()));
        KeyAgreement shared=KeyAgreement.getInstance("ECDH");shared.init(kp.getPrivate());shared.doPhase(peer,true);
        aad=MessageDigest.getInstance("SHA-256").digest(utf("Rice181:"+offer+":"+publicReply));
        byte[] key=shared.generateSecret(),prk=mac(aad,key);
        Arrays.fill(key,(byte)0);tx=mac(prk,utf("android\001"));rx=mac(prk,utf("desktop\001"));
        Arrays.fill(prk,(byte)0);
    }
    synchronized boolean claim(){if(claimed||!alive())return false;claimed=true;return true;}
    synchronized boolean alive(){return !dead&&(requests>0||System.nanoTime()<until);}
    boolean valid(){return claimed&&alive();}
    private synchronized byte[] crypt(boolean encrypt,long number,byte[] data)throws Exception{
        need(valid());Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        byte[] nonce=ByteBuffer.allocate(12).putInt(181).putLong(number).array();
        cipher.init(encrypt?Cipher.ENCRYPT_MODE:Cipher.DECRYPT_MODE,
            new SecretKeySpec(encrypt?tx:rx,"AES"),new GCMParameterSpec(128,nonce));
        cipher.updateAAD(aad);return cipher.doFinal(data);
    }
    private static String line(InputStream in)throws IOException{
        StringBuilder b=new StringBuilder();
        while(b.length()<=512){
            int c=in.read();if(c==13){need(in.read()==10);return b.toString();}
            need(c>=32&&c<=126);b.append((char)c);
        }
        throw new IOException();
    }
    String exchange(String request)throws IOException{
        long seq;boolean work=!request.equals("{\"path\":\"keep\",\"body\":null}");
        Socket s=new Socket(Proxy.NO_PROXY);
        synchronized(this){
            need(valid()&&sent<65536&&sockets.size()<6);
            sockets.add(s);seq=sent++;if(work)requests++;
        }
        try{
            byte[] clear=utf(request);need(clear.length>0&&clear.length<=8192);
            byte[] cipher=crypt(true,seq,clear);Arrays.fill(clear,(byte)0);
            s.connect(new InetSocketAddress(InetAddress.getByAddress(new byte[]{127,0,0,1}),PORT),2500);
            s.setSoTimeout(request.contains("/take/step")?171000:12000);
            DataOutputStream out=new DataOutputStream(s.getOutputStream());
            out.writeBytes("POST /v1/frame HTTP/1.1\r\nHost: 127.0.0.1:0\r\nConnection: close\r\nContent-Type: application/octet-stream\r\nContent-Length: "+(8+cipher.length)+"\r\n\r\n");
            out.writeLong(seq);out.write(cipher);out.flush();
            DataInputStream in=new DataInputStream(new BufferedInputStream(s.getInputStream()));
            need("HTTP/1.1 200 OK".equals(line(in)));
            int length=-1;
            for(int i=0;;i++){
                need(i<15);String h=line(in).toLowerCase(Locale.ROOT);
                if(h.length()==0)break;
                if(h.startsWith("content-length:")){need(length<0);length=Integer.parseInt(h.substring(15).trim());}
                need(!h.startsWith("transfer-encoding:")&&!h.startsWith("content-encoding:"));
            }
            need(length>16&&length<=7700020);
            byte[] buf=new byte[length];in.readFully(buf);
            byte[] result=crypt(false,seq,buf);
            try{
                String reply=new String(result,StandardCharsets.UTF_8);
                int split=reply.indexOf(10);need(split>0&&split<9);
                long ttl=Long.parseLong(reply.substring(0,split));need(ttl>=0&&ttl<=1801000);
                if(work)until=System.nanoTime()+ttl*1000000L;
                return reply.substring(split+1);
            }
            finally{Arrays.fill(result,(byte)0);}
        }catch(Exception bad){throw new IOException();}
        finally{
            synchronized(this){sockets.remove(s);if(work)requests--;}
            try{s.close();}catch(IOException ignored){}
        }
    }
    public synchronized void close(){
        if(dead)return;
        dead=true;
        for(Socket s:sockets)try{s.close();}catch(IOException ignored){}
        sockets.clear();Arrays.fill(tx,(byte)0);Arrays.fill(rx,(byte)0);
    }
}