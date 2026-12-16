package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.crypto.*;
import javax.crypto.spec.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Only called under the one DmCore monitor. Separate from the pet preferences and all ledgers.
 * Atomic encrypted per-message files are the journal. The index is rebuilt, never independently committed.
 */
final class DmStore {
    private final File root;
    private final SecretKey key;
    final String session;
    private final Map<String,Integer> ids=new HashMap<>();
    interface Sync {void flush(File dir)throws Exception;}
    private final Sync sync;
    private boolean broken;
    DmStore(File dir,SecretKey device,Sync durable)throws Exception{
        root=dir;key=device;sync=durable;
        require(dir.isDirectory()||dir.mkdirs());
        File[] files=dir.listFiles();require(files!=null);
        if(files.length==0)write("session",map("id",UUID.randomUUID().toString(),"schema",1));
        Map<String,Object> header=read("session");require(num(header,"schema")==1);
        session=str(header,"id");
        int count=0;
        for(File f:files){
            String n=f.getName();
            if(n.matches("[1-9][0-9]*[.]dm"))count++;
            else require(n.endsWith(".new")||n.equals("session")||n.equals("binding")||n.equals("pending"));
        }
        for(int i=1;i<=count;i++){
            Map<String,Object> m=read(i+".dm");
            require(num(m,"seq")==i&&ids.put(str(m,"clientMessageId"),i)==null);
        }
    }
    private File file(String name){return new File(root,name);}
    private byte[] aad(String name){
        return ("dm363/v1/"+(name.equals("session")?"":session+"/")+name).getBytes(StandardCharsets.UTF_8);
    }
    private void write(String name,Map<String,Object> data)throws Exception{
        require(!broken);broken=true;
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE,key);
        require(c.getIV().length==12);
        c.updateAAD(aad(name));
        byte[] box=c.doFinal(bytes(data));
        File tmp=file(name+".new");
        try(FileOutputStream f=new FileOutputStream(tmp)){
            f.write(c.getIV());f.write(box);f.getFD().sync();
        }
        Files.move(tmp.toPath(),file(name).toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        sync.flush(root);
        broken=false;
    }
    private Map<String,Object> read(String name)throws Exception{
        require(!broken);
        File f=file(name);require(f.length()>28&&f.length()<600000);
        byte[] box=Files.readAllBytes(f.toPath());
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,box,0,12));
        c.updateAAD(aad(name));
        return parse(c.doFinal(box,12,box.length-12));
    }
    byte[] binding()throws Exception{
        if(!file("binding").exists())return null;
        byte[] b=Base64.getDecoder().decode(str(read("binding"),"secret"));require(b.length==32);return b;
    }
    void bind(byte[] secret)throws Exception{
        require(!file("binding").exists()&&secret.length==32);
        write("binding",map("secret",Base64.getEncoder().encodeToString(secret)));
    }
    void remove(String name)throws Exception{
        require(name.equals("binding")||name.equals("pending"));
        Files.deleteIfExists(file(name).toPath());
        sync.flush(root);
    }
    void mark(String id,long seq)throws Exception{write("pending",map("id",id,"replyTo",seq));}
    Map<String,Object> interrupted()throws Exception{return file("pending").exists()?read("pending"):null;}
    int size(){return ids.size();}
    Map<String,Object> get(int seq)throws Exception{
        require(seq>0&&seq<=size());return read(seq+".dm");
    }
    Map<String,Object> find(String id)throws Exception{return ids.containsKey(id)?get(ids.get(id)):null;}
    Map<String,Object> append(String id,String from,String text,Object image,String source,long replyTo)throws Exception{
        int seq=size()+1;
        Map<String,Object> m=map("seq",seq,"clientMessageId",id,"from",from,"text",text,
            "at",System.currentTimeMillis(),"source",source);
        if(image!=null)m.put("image",image);
        if(replyTo>0)m.put("replyTo",replyTo);
        require(!ids.containsKey(id)&&!file(seq+".dm").exists());
        write(seq+".dm",m);ids.put(id,seq);
        return m;
    }
}
