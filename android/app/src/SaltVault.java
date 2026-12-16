package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.net.LocalSocket;
import android.net.LocalSocketAddress;
import android.os.SystemClock;
import android.security.keystore.*;
import android.util.AtomicFile;
import java.io.*;
import java.security.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import javax.crypto.*;
import javax.crypto.spec.SecretKeySpec;
import static org.fromnextworld.dafeiyu.offline.SaltEnvelope.*;

/** All methods called on SaltRuntime.IO. Restart always requires a new authorization.
 *  Never derive a recovery key from the device or write cleartext to disk. */
final class SaltVault implements SaltRuntime.Vault {
    private static final String STORE="AndroidKeyStore",DEVICE="salt317.ledger",WRAP="salt317.seal",ID="salt317.binding";
    private final File root;
    private final Context app;
    private final AtomicFile file;
    private volatile LocalSocket pending;
    SaltVault(Context ctx){
        app=ctx.getApplicationContext();root=new File(app.getApplicationInfo().dataDir,"no_backup");
        file=new AtomicFile(new File(root,"salt317.gcm"));
    }
    File ledger(){return new File(root,"mind317");}
    private KeyStore keys()throws Exception{
        KeyStore ks=KeyStore.getInstance(STORE);ks.load(null);return ks;
    }
    private static SecretKey aes(String alias)throws Exception{
        KeyGenerator gen=KeyGenerator.getInstance("AES",STORE);
        gen.init(new KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setRandomizedEncryptionRequired(true).build());
        return gen.generateKey();
    }
    private SecretKey require(String alias)throws IOException{
        try{
            Key k=keys().getKey(alias,null);
            if(k instanceof SecretKey&&k.getEncoded()==null)return (SecretKey)k;
        }catch(Exception ignored){}
        throw new IOException();
    }
    public SecretKey device()throws IOException{return require(DEVICE);}
    private KeyPair binding(KeyStore ks,boolean first)throws Exception{
        if(!ks.containsAlias(ID)){
            throw new IOException();
        }
        return new KeyPair(ks.getCertificate(ID).getPublicKey(),(PrivateKey)ks.getKey(ID,null));
    }
    void abort(){
        LocalSocket s=pending;if(s!=null)try{s.close();}catch(IOException ignored){}
    }
    private boolean allowed(BooleanSupplier localConsent){
        return localConsent.getAsBoolean()&&UsbBoundary.read(app)==0;
    }
    void inject(boolean first,PublicKey signer,BooleanSupplier consent)throws IOException{
        byte[] raw=null;
        try{
            if(first||signer==null||!allowed(consent))throw new IOException();
            SaltAdmission.unresolved(SaltInspection.read(app,true)).requireResume(false);
            KeyStore ks=keys();
            device();
            SaltEnvelope request=new SaltEnvelope(signer,binding(ks,first),first,SystemClock.elapsedRealtime());
            try(LocalSocket s=new LocalSocket()){
                pending=s;
                if(!allowed(consent))throw new IOException();
                s.connect(new LocalSocketAddress("dafeiyu.offline.control",LocalSocketAddress.Namespace.ABSTRACT));
                s.setSoTimeout(5000);
                if(!UsbFrames.allowed(s.getPeerCredentials().getUid())||!allowed(consent))throw new IOException();
                DataOutputStream output=new DataOutputStream(s.getOutputStream());
                byte[] challenge=request.request();
                output.writeShort(challenge.length);output.write(challenge);output.flush();
                byte[] packet=part(new DataInputStream(s.getInputStream()),4096);
                raw=request.accept(packet,SystemClock.elapsedRealtime(),allowed(consent));
            }finally{pending=null;}
            if(!allowed(consent))throw new IOException();
            SaltAdmission.unresolved(SaltInspection.read(app,true)).requireResume(false);
            // A fresh wrap key on every signed deployment invalidates all previous config ciphertext.
            if(ks.containsAlias(WRAP))ks.deleteEntry(WRAP);
            byte[] sealed=encrypt(aes(WRAP),raw,AAD);
            FileOutputStream out=file.startWrite();
            try{
                out.write(sealed);out.getFD().sync();
                if(!allowed(consent))throw new IOException();
                file.finishWrite(out);
            }catch(Exception e){file.failWrite(out);throw e;}
            byte[] check=read();
            try{if(!MessageDigest.isEqual(check,raw))throw new IOException();}
            finally{wipe(check);}
        }catch(Exception e){throw new IOException();}
        finally{wipe(raw);}
    }
    private byte[] read()throws IOException{
        byte[] raw=null;
        try{
            long n=file.getBaseFile().length();if(n<76||n>1084)throw new IOException();
            raw=decrypt(require(WRAP),file.readFully(),AAD);validate(raw);return raw;
        }catch(Exception ignored){wipe(raw);throw new IOException();}
    }
    public char[] take()throws IOException{
        byte[] b=read();
        try{
            char[] result=new char[b.length-32];
            for(int i=0;i<result.length;i++)result[i]=(char)b[32+i];
            return result;
        }finally{wipe(b);}
    }
    public SecretKey recovery()throws IOException{
        byte[] b=read();
        try{return new SecretKeySpec(b,0,32,"AES");}
        finally{wipe(b);}
    }
    void revoke()throws IOException{
        try{keys().deleteEntry(WRAP);file.delete();
            if(keys().containsAlias(WRAP)||file.getBaseFile().exists())throw new IOException();
        }catch(Exception e){throw new IOException();}
    }
}
