package org.fromnextworld.dafeiyu.offline;

import android.content.*;
import android.graphics.*;
import android.net.Uri;
import java.util.*;
import java.io.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

final class DmImages {
    private static BitmapFactory.Options info(byte[] data){
        BitmapFactory.Options b=new BitmapFactory.Options();b.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(data,0,data.length,b);return b;
    }
    static boolean valid(String mime,byte[] data){
        try{
            BitmapFactory.Options b=info(data);
            if(!mime.equals(b.outMimeType)||b.outWidth<1||b.outHeight<1||b.outWidth>1280||b.outHeight>1280)return false;
            Bitmap test=BitmapFactory.decodeByteArray(data,0,data.length);
            if(test==null)return false;
            test.recycle();return true;
        }catch(Exception bad){return false;}
    }
    static Bitmap thumb(Map<String,Object> p,int limit)throws Exception{
        byte[] b=DmWire.raw(str(p,"data"));BitmapFactory.Options o=info(b);
        o.inJustDecodeBounds=false;o.inSampleSize=1;
        while(Math.max(o.outWidth,o.outHeight)>limit*o.inSampleSize)o.inSampleSize*=2;
        return BitmapFactory.decodeByteArray(b,0,b.length,o);
    }
    static Map<String,Object> input(ContentResolver resolver,Uri uri)throws Exception{
        require(uri!=null&&"content".equals(uri.getScheme()));
        byte[] original;
        try(InputStream in=resolver.openInputStream(uri);ByteArrayOutputStream buf=new ByteArrayOutputStream()){
            byte[] part=new byte[32768];int n;
            while((n=in.read(part))>0){require(buf.size()+n<=16*1024*1024);buf.write(part,0,n);}
            original=buf.toByteArray();
        }
        BitmapFactory.Options b=info(original);
        require("image/jpeg".equals(b.outMimeType)||"image/png".equals(b.outMimeType));
        require(b.outWidth>0&&b.outHeight>0&&b.outWidth<=16000&&b.outHeight<=16000);
        b.inSampleSize=1;b.inJustDecodeBounds=false;
        while(Math.max(b.outWidth,b.outHeight)>1280*b.inSampleSize)b.inSampleSize*=2;
        Bitmap image=BitmapFactory.decodeByteArray(original,0,original.length,b);require(image!=null);
        try{
            // Re-encode pixels. Never forward the provider URI, original file or EXIF.
            try{
                android.media.ExifInterface exif=new android.media.ExifInterface(new ByteArrayInputStream(original));
                int orientation=exif.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION,1);
                if(orientation>=2&&orientation<=8){
                    Matrix m=new Matrix();
                    if(orientation==2||orientation==4||orientation==5||orientation==7)m.setScale(-1,1);
                    m.postRotate(new float[]{0,0,0,180,180,-90,90,90,-90}[orientation]);
                    Bitmap rotated=Bitmap.createBitmap(image,0,0,image.getWidth(),image.getHeight(),m,true);
                    if(rotated!=image){image.recycle();image=rotated;}
                }
            }catch(IOException ignored){}
            for(int step=0;step<6;step++){
                boolean alpha=image.hasAlpha();
                ByteArrayOutputStream encoded=new ByteArrayOutputStream();
                require(image.compress(alpha?Bitmap.CompressFormat.PNG:Bitmap.CompressFormat.JPEG,85,encoded));
                if(encoded.size()<=262144)return map("mime",alpha?"image/png":"image/jpeg","data",DmWire.b64(encoded.toByteArray()));
                Bitmap small=Bitmap.createScaledBitmap(image,Math.max(1,image.getWidth()*3/4),Math.max(1,image.getHeight()*3/4),true);
                require(small!=image);image.recycle();image=small;
            }
            throw new IOException();
        }finally{image.recycle();}
    }
}
