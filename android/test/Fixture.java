package org.fromnextworld.dafeiyu.offline;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import javax.crypto.spec.SecretKeySpec;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

// This class and consent stub are only in the JVM test target. No adb, ports, devices or model APIs.
public final class Fixture {
    static long skip;
    static long now(){return System.nanoTime()/1000000+skip;}
    static byte[] material(String fixture)throws Exception{
        return DmWire.sha(("local-unit-test-"+fixture).getBytes("UTF-8"));
    }
    static boolean image(String mime,byte[] data){
        try{
            javax.imageio.ImageIO.setUseCache(false);
            try(javax.imageio.stream.ImageInputStream io=javax.imageio.ImageIO.createImageInputStream(new ByteArrayInputStream(data))){
                javax.imageio.ImageReader rd=javax.imageio.ImageIO.getImageReaders(io).next();
                try{
                    rd.setInput(io);
                    return ("image/"+rd.getFormatName().toLowerCase(Locale.ROOT)).equals(mime)&&
                        rd.getWidth(0)<=1280&&rd.getHeight(0)<=1280&&rd.read(0)!=null;
                }finally{rd.dispose();}
            }
        }catch(Exception e){return false;}
    }
}
