package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.security.*;
import java.security.spec.MGF1ParameterSpec;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;

/** Local provisioning envelope. No HTTP, Intent, clipboard, sysprops, env or file import. */
final class SaltEnvelope {
    static final int DOMAIN=0x53333137;
    static final byte[] AAD={83,51,49,55,1};
    static final OAEPParameterSpec OAEP=new OAEPParameterSpec("SHA-256","MGF1",MGF1ParameterSpec.SHA1,PSource.PSpecified.DEFAULT);
    private final PublicKey trusted;
    private final KeyPair recipient;
    private final long started;
    private final byte[] challenge;
    private boolean consumed;
    SaltEnvelope(PublicKey trusted,KeyPair recipient,boolean first,long now)throws IOException{
        if(trusted==null||recipient==null||now<0)throw new IOException();
        this.trusted=trusted;this.recipient=recipient;this.started=now;
        byte[] nonce=new byte[32];new SecureRandom().nextBytes(nonce);
        ByteArrayOutputStream b=new ByteArrayOutputStream();
        DataOutputStream o=new DataOutputStream(b);
        o.writeInt(DOMAIN);o.writeBoolean(first);o.write(nonce);
        byte[] pk=recipient.getPublic().getEncoded();o.writeShort(pk.length);o.write(pk);
        challenge=b.toByteArray();
    }
    byte[] request(){return challenge.clone();}
    // Only one response attempt. Signature binds recipient SPKI, fresh nonce, first flag,
    // exclusive-writer attestation (1), wrapped key and sealed payload.
    synchronized byte[] accept(byte[] reply,long now,boolean authorized)throws IOException{
        if(consumed)throw new IOException();
        consumed=true;
        if(!authorized||now<started||now-started>30000||reply==null||reply.length>4096)throw new IOException();
        byte[] raw=null,clear=null;
        try{
            DataInputStream in=new DataInputStream(new ByteArrayInputStream(reply));
            byte[] body=part(in,4096),signature=part(in,512);
            if(in.available()!=0)throw new IOException();
            Signature verify=Signature.getInstance("SHA256withRSA");
            verify.initVerify(trusted);verify.update(challenge);verify.update(body);
            if(!verify.verify(signature))throw new IOException();
            in=new DataInputStream(new ByteArrayInputStream(body));
            if(in.readUnsignedByte()!=1)throw new IOException();
            byte[] wrapped=part(in,512),sealed=part(in,1200);
            if(in.available()!=0)throw new IOException();
            Cipher unwrap=Cipher.getInstance("RSA/ECB/OAEPWithSHA-256AndMGF1Padding");
            unwrap.init(Cipher.DECRYPT_MODE,recipient.getPrivate(),OAEP);
            raw=unwrap.doFinal(wrapped);
            if(raw.length!=32)throw new IOException();
            clear=decrypt(new SecretKeySpec(raw,"AES"),sealed,challenge);
            validate(clear);
            byte[] result=clear;clear=null;return result;
        }catch(Exception invalid){throw new IOException();}
        finally{wipe(raw);wipe(clear);}
    }
    static byte[] part(DataInputStream in,int max)throws IOException{
        int n=in.readUnsignedShort();if(n<1||n>max)throw new IOException();
        byte[] a=new byte[n];in.readFully(a);return a;
    }
    static void wipe(byte[] b){if(b!=null)Arrays.fill(b,(byte)0);}
    static void validate(byte[] p)throws IOException{
        if(p.length<48||p.length>1056)throw new IOException();
        int any=0;
        for(int i=0;i<32;i++)any|=p[i];
        if(any==0)throw new IOException();
        for(int i=32;i<p.length;i++)if(p[i]<33||p[i]>126)throw new IOException();
    }
    static byte[] encrypt(SecretKey key,byte[] p,byte[] aad)throws GeneralSecurityException{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key);c.updateAAD(aad);
        byte[] iv=c.getIV();if(iv.length!=12)throw new GeneralSecurityException();
        byte[] data=c.doFinal(p),out=Arrays.copyOf(iv,iv.length+data.length);
        System.arraycopy(data,0,out,iv.length,data.length);return out;
    }
    static byte[] decrypt(SecretKey key,byte[] sealed,byte[] aad)throws GeneralSecurityException{
        if(sealed.length<29)throw new GeneralSecurityException();
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,sealed,0,12));c.updateAAD(aad);
        return c.doFinal(sealed,12,sealed.length-12);
    }
}
