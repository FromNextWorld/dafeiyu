package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.security.*;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

// Single-byte payloads only. No remote parameters, JSON, URLs or serialized objects.
final class UsbFrames {
    static final String[] STATES={"idle","sleep","watch","play","design","rest","stretch","visit","owner","offline","sleepProtected"};
    interface State { int sample(boolean wake); void ack(int delivered); }
    static boolean allowed(int uid){ return uid==2000; }
    static int code(String name){
        for(int i=0;i<STATES.length;i++)if(STATES[i].equals(name))return i;
        return 9;
    }
    static String hex(byte[] x) {
        StringBuilder out=new StringBuilder();
        for(byte b:x)out.append(Integer.toHexString(256+(b&255)).substring(1));
        return out.toString();
    }
    private static byte[] crypt(byte[] key,byte dir,byte[] server,byte[] client,byte[] data)throws Exception{
        byte[] aad=new byte[33];
        aad[0]=dir;
        System.arraycopy(server,0,aad,1,16);
        System.arraycopy(client,0,aad,17,16);
        byte[] hash=MessageDigest.getInstance("SHA-256").digest(aad);
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(dir=='A'?Cipher.ENCRYPT_MODE:Cipher.DECRYPT_MODE,
            new SecretKeySpec(key,"AES"),new GCMParameterSpec(128,hash,0,12));
        cipher.updateAAD(aad);
        return cipher.doFinal(data);
    }
    static void serve(InputStream in,OutputStream out,byte[] key,State state,java.util.function.LongSupplier clock)throws Exception{
        DataInputStream input=new DataInputStream(in);
        SecureRandom random=new SecureRandom();
        byte[] s=new byte[16],c=new byte[16],frame=new byte[17];
        boolean first=true;
        for(;;){
            long start=clock.getAsLong();
            random.nextBytes(s);
            out.write(s);out.flush();
            input.readFully(c);input.readFully(frame);
            byte cmd=crypt(key,(byte)'P',s,c,frame)[0];
            long age=clock.getAsLong()-start;
            if(age<0 || age>8500 || (cmd!=0 && cmd!=1) || (first && cmd!=0))throw new IOException();
            int index=state.sample(cmd==1);
            if(index<0 || index>=STATES.length)throw new IOException();
            out.write(crypt(key,(byte)'A',s,c,new byte[]{(byte)index}));out.flush();
            // K authenticates this exact activity on this exact challenge, never a previous poll.
            input.readFully(frame);
            int delivered=crypt(key,(byte)'K',s,c,frame)[0];
            age=clock.getAsLong()-start;
            if(age<0||age>8500||delivered!=index)throw new IOException();
            state.ack(delivered);
            first=false;
        }
    }
}
