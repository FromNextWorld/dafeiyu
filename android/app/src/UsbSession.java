package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.security.*;
import java.security.spec.*;
import java.util.Arrays;
import javax.crypto.*;
import javax.crypto.spec.SecretKeySpec;

// Session-only P-256, transcript-bound HKDF and two independent key-confirmation tags.
// No password, persistent key, address parameter or host identifier is part of this exchange.
final class UsbSession {
    static final String NAME="org.fromnextworld.dafeiyu.offline.life163";
    private static final byte[] DOMAIN="pet-life-163/v1".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    final byte[] key;
    private static byte[] mac(byte[] key,byte[]... parts)throws Exception{
        Mac h=Mac.getInstance("HmacSHA256");
        h.init(new SecretKeySpec(key,"HmacSHA256"));
        for(byte[] part:parts)h.update(part);
        return h.doFinal();
    }
    UsbSession(InputStream stream,OutputStream out)throws Exception{
        DataInputStream in=new DataInputStream(stream);
        KeyPairGenerator gen=KeyPairGenerator.getInstance("EC");
        gen.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair ephemeral=gen.generateKeyPair();
        byte[] pub=ephemeral.getPublic().getEncoded();
        if(pub.length!=91)throw new IOException();
        byte[] challenge=new byte[32],peer=new byte[91],nonce=new byte[32],proof=new byte[32];
        new SecureRandom().nextBytes(challenge);
        out.write(pub);out.write(challenge);out.flush();
        in.readFully(peer);in.readFully(nonce);in.readFully(proof);
        if(!Arrays.equals(Arrays.copyOf(pub,27),Arrays.copyOf(peer,27))||Arrays.equals(peer,pub))throw new IOException();
        KeyAgreement ec=KeyAgreement.getInstance("ECDH");
        ec.init(ephemeral.getPrivate());
        ec.doPhase(KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(peer)),true);
        byte[] secret=ec.generateSecret();
        MessageDigest digest=MessageDigest.getInstance("SHA-256");
        for(byte[] part:new byte[][]{DOMAIN,pub,challenge,peer,nonce})digest.update(part);
        byte[] transcript=digest.digest();
        byte[] prk=mac(transcript,secret);Arrays.fill(secret,(byte)0);
        try{
            if(!MessageDigest.isEqual(proof,mac(prk,new byte[]{1},transcript,new byte[]{1})))throw new IOException();
            out.write(mac(prk,new byte[]{2},transcript,new byte[]{1}));out.flush();
            key=Arrays.copyOf(mac(prk,new byte[]{3},transcript,new byte[]{1}),16);
        }finally{Arrays.fill(prk,(byte)0);}
    }
}
