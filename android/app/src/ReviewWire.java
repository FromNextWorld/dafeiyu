package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import java.util.Arrays;

// Only two Bilibili daily observations. No URLs, transport commands, account credentials or wake bits.
final class ReviewWire {
    static final int MAX=1700;
    static byte[] sha(byte[] a)throws Exception{return MessageDigest.getInstance("SHA-256").digest(a);}
    private static void ok(boolean b)throws IOException{if(!b)throw new IOException("review refused");}
    static byte[] random(){byte[] b=new byte[16];new SecureRandom().nextBytes(b);return b;}
    static byte[] key(byte[] seed,String harness)throws Exception{
        ok(seed.length==16 && harness.matches("[A-Za-z0-9_-]{8,128}"));
        Mac mac=Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(seed,"HmacSHA256"));
        return mac.doFinal(("pet-bili-review-v2/"+harness).getBytes(StandardCharsets.US_ASCII));
    }
    static String address(byte[] key)throws Exception{
        StringBuilder s=new StringBuilder("org.fromnextworld.dafeiyu.offline.bili2.");
        for(byte b:Arrays.copyOf(sha(key),16))s.append(Integer.toHexString(256+(b&255)).substring(1));
        return s.toString();
    }
    private final byte[] key,server,client;
    private final DataInputStream in;
    private final DataOutputStream out;
    private int next=1;
    ReviewWire(InputStream input,OutputStream output,byte[] key)throws Exception{
        this.key=key;in=new DataInputStream(input);out=new DataOutputStream(output);
        server=random();client=new byte[16];
        out.write(server);out.flush();in.readFully(client);
        ok(Arrays.equals(receive(0,17),new byte[]{1}));
        send(1,new byte[]{1});
    }
    private byte[] crypt(int seq,boolean tx,byte[] data)throws Exception{
        byte[] aad=ByteBuffer.allocate(37).putInt(0x42525632).put(server).put(client).put((byte)seq).array();
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(tx?Cipher.ENCRYPT_MODE:Cipher.DECRYPT_MODE,new SecretKeySpec(key,"AES"),
               new GCMParameterSpec(128,sha(aad),0,12));
        c.updateAAD(aad);
        return c.doFinal(data);
    }
    private void send(int seq,byte[] plain)throws Exception{
        byte[] b=crypt(seq,true,plain);ok(b.length<=MAX);
        out.writeShort(b.length);out.write(b);out.flush();
    }
    private byte[] receive(int seq,int max)throws Exception{
        int n=in.readUnsignedShort();ok(n>=17 && n<=max);
        byte[] b=new byte[n];in.readFully(b);return crypt(seq,false,b);
    }
    static void field(DataOutputStream stream,String v,int max)throws Exception{
        ok(v!=null && !v.isEmpty() && v.equals(v.trim()) && v.codePointCount(0,v.length())<=max &&
           !v.matches("(?s).*[\\p{C}\\p{Zl}\\p{Zp}].*") && StandardCharsets.UTF_8.newEncoder().canEncode(v));
        byte[] raw=v.getBytes(StandardCharsets.UTF_8);stream.writeShort(raw.length);stream.write(raw);
    }
    static final class Answer{
        final String text;final int mood,action,dwell;
        Answer(String t,int m,int a,int d){text=t;mood=m;action=a;dwell=d;}
    }
    Answer request(String mark,String title,String author,long watched)throws Exception {
        ok(next<=2 && watched>=1200 && watched<=3600000);
        int n=next++;
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        DataOutputStream body=new DataOutputStream(bytes);
        ok(mark!=null && mark.matches("[0-9a-f]{32}"));
        Mac mac=Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(key,"HmacSHA256"));
        body.write(Arrays.copyOf(mac.doFinal(("work/"+mark).getBytes(StandardCharsets.US_ASCII)),16));
        body.write(random());body.writeInt((int)watched);field(body,title,320);field(body,author,64);
        byte[] req=bytes.toByteArray();
        send(n*2,req);
        byte[] reply=receive(n*2+1,128);
        ok(reply.length>=37 && MessageDigest.isEqual(sha(req),Arrays.copyOf(reply,32)));
        ByteBuffer b=ByteBuffer.wrap(reply);
        b.position(32);
        int mood=b.get()&255,action=b.get()&255,dwell=b.getShort()&65535;
        ok(mood<4 && action<3 && dwell>=800 && dwell<=10000);
        String line=StandardCharsets.UTF_8.newDecoder().decode(b).toString();
        field(new DataOutputStream(new ByteArrayOutputStream()),line,18);
        return new Answer(line,mood,action,dwell);
    }
}
