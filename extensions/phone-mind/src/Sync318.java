package org.fromnextworld.dafeiyu.offline;

import android.system.ErrnoException;
import android.system.Os;
import android.system.OsConstants;
import java.io.*;

final class Sync318 {
    static void directory(File dir)throws IOException{
        try{
            FileDescriptor fd=Os.open(dir.getAbsolutePath(),OsConstants.O_RDONLY,0);
            try{Os.fsync(fd);}finally{Os.close(fd);}
        }catch(ErrnoException e){throw new IOException("directory sync");}
    }
}
