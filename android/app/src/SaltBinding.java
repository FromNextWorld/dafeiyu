package org.fromnextworld.dafeiyu.offline;
import java.io.*;
/** #316 v1.0, only production entry point. */
final class SaltBinding {
    static PhoneSession open(File dir,PhonePort port,boolean first,SaltAdmission evidence)throws IOException{
        if(evidence==null)throw new IOException();
        return evidence.afterCheck(first,()->FishbowlPhone.open(dir,port,false));
    }
}
