package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.file.*;
import java.nio.file.attribute.BasicFileAttributes;

/** Existence only. Never use getNoBackupFilesDir() in the inspection path: it can mkdir. */
final class SaltPreflight {
    enum State { PRESENT, ABSENT, UNKNOWN }
    static final State Y=State.PRESENT,N=State.ABSENT,U=State.UNKNOWN;
    final State marker,ledger,pending,folder,residue;
    private SaltPreflight(State mark,State db,State stage,State dir,State temporary){
        marker=mark;ledger=db;pending=stage;folder=dir;residue=temporary;
    }
    static SaltPreflight unknown(){return new SaltPreflight(U,U,U,U,U);}
    private static State stat(Path p,boolean directory){
        try{
            BasicFileAttributes a=Files.readAttributes(p,BasicFileAttributes.class,LinkOption.NOFOLLOW_LINKS);
            if(a.isSymbolicLink()||!(directory?a.isDirectory():a.isRegularFile()))return U;
            return Y;
        }catch(NoSuchFileException absent){return N;}
        catch(IOException|RuntimeException denied){return U;}
    }
    static SaltPreflight inspect(File data,boolean unlocked,boolean authorized){
        if(!authorized||!unlocked||data==null||!data.isAbsolute())return unknown();
        try{
            Path app=data.toPath();
            if(stat(app,true)!=Y)return unknown();
            Path base=app.resolve("no_backup"),dir=base.resolve("mind317");
            State parent=stat(base,true);
            if(parent==U)return unknown();
            State folder=parent==N?N:stat(dir,true);
            if(folder==N)return new SaltPreflight(N,N,N,N,N);
            if(folder!=Y)return unknown();
            State mark=stat(dir.resolve("initialized"),false),db=stat(dir.resolve("ledger.gcm"),false);
            State stage=stat(dir.resolve("night.gcm"),false);
            State t1=stat(dir.resolve("ledger.gcm.new"),false),t2=stat(dir.resolve("night.gcm.new"),false);
            State tmp=t1==U||t2==U?U:t1==Y||t2==Y?Y:N;
            return new SaltPreflight(mark,db,stage,Y,tmp);
        }catch(RuntimeException denied){return unknown();}
    }
    // Local absence is never sufficient for firstInstall. Authorization and exclusion are separate.
    boolean compatible(boolean first){
        return !first&&folder==Y&&marker==Y&&ledger==Y&&pending!=U&&residue==N;
    }
    private String label(State s){return s==Y?"有":s==N?"无":"未知";}
    String redacted(){
        return "本机建账标记 "+label(marker)+"\n本机旧库 "+label(ledger)+"\n本机夜间暂存 "+label(pending)
            +"\n未完成写入 "+label(residue)+"\n历史备份与其他写端 未知\n仅查存在性，不能据此确认首次建账。";
    }
}
