package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.channels.*;
import java.nio.file.*;
import javax.crypto.SecretKey;
import java.util.Map;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** Existing records only. No mkdir, create, initialization, clock, save or repair. */
final class Existing316 implements Closeable {
    private final FileChannel channel;
    private final FileLock held;
    final File folder;
    final SecretKey key;
    Existing316(File dir,SecretKey key)throws IOException{
        require(dir!=null&&key!=null&&dir.isAbsolute()&&dir.getCanonicalFile().equals(dir)
            &&Files.isDirectory(dir.toPath(),LinkOption.NOFOLLOW_LINKS)&&PhoneMind.active.compareAndSet(false,true));
        folder=dir;this.key=key;
        FileChannel opened=null;
        try{
            opened=FileChannel.open(regular("writer.lock").toPath(),StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS);
            channel=opened;held=opened.tryLock();require(held!=null);
            intact();
        }catch(IOException|RuntimeException bad){
            try{if(opened!=null)opened.close();}finally{PhoneMind.active.set(false);}
            throw new IOException("existing ledger denied");
        }
    }
    File regular(String path)throws IOException{
        File f=new File(folder,path);
        require(Files.isRegularFile(f.toPath(),LinkOption.NOFOLLOW_LINKS));return f;
    }
    void intact()throws IOException{
        require(channel.isOpen()&&held.isValid());
        for(String name:new String[]{"writer.lock","initialized","ledger.gcm","run.gcm"})regular(name);
        for(String name:new String[]{"ledger.gcm.new","run.gcm.new","run.fault","night.gcm.new","resolution.pin.new"})
            require(Files.notExists(new File(folder,name).toPath(),LinkOption.NOFOLLOW_LINKS));
    }
    Map<String,Object> ledger()throws IOException{
        Map<String,Object> s=parse(PhoneMind.crypt(0x584C3101,false,key,PhoneMind.read(regular("ledger.gcm"))));PhoneMind.validate(s);return s;
    }
    public void close()throws IOException{
        try{channel.close();require(!held.isValid()&&!channel.isOpen());}finally{PhoneMind.active.set(false);}
    }
}
