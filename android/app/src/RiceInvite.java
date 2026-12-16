package org.fromnextworld.dafeiyu.offline;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;

/** One local invitation. It cannot start playback, launch a page or submit a take. */
public final class RiceInvite extends ContentProvider {
    private static RicePipe pending;
    private static final Handler timer=new Handler(Looper.getMainLooper());
    public boolean onCreate(){return true;}
    private static synchronized void expire(RicePipe p){
        if(pending==p&&!p.alive()){pending=null;p.close();}
    }
    static synchronized boolean offered(){return pending!=null&&pending.alive();}
    static synchronized RicePipe take(){
        if(pending==null||!pending.claim())return null;
        return pending;
    }
    public Bundle call(String method,String publicKey,Bundle extras){
        if(Binder.getCallingUid()!=2000||(extras!=null&&!extras.isEmpty()))throw new SecurityException();
        long caller=Binder.clearCallingIdentity();
        try{return handle(method,publicKey);}
        finally{Binder.restoreCallingIdentity(caller);}
    }
    private Bundle handle(String method,String publicKey){
        Bundle b=new Bundle();
        synchronized(RiceInvite.class){
            if("end181".equals(method)){
                if(pending!=null&&pending.offer.equals(publicKey)){pending.close();pending=null;}
                return b;
            }
            if(!"offer181".equals(method)||UsbBoundary.read(getContext())!=0||
                (pending!=null&&pending.alive()))return b;
            try{
                if(pending!=null)pending.close();
                RicePipe p=new RicePipe(publicKey);pending=p;
                timer.postDelayed(()->expire(p),1800100);
                b.putString("public181",p.publicReply);
            }catch(Exception denied){pending=null;}
            return b;
        }
    }
    public Cursor query(Uri u,String[] p,String s,String[] a,String sort){throw new UnsupportedOperationException();}
    public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
    public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
    public String getType(Uri u){return null;}
}