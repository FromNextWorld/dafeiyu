package org.fromnextworld.dafeiyu.offline;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Binder;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
public final class CapturePoseProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }
    @Override public Bundle call(String method, String argument, Bundle extras) {
        if (Binder.getCallingUid() != 2000) throw new SecurityException("ADB shell required");
        if (argument != null || (extras != null && !extras.isEmpty()) ||
            !("report165".equals(method) || "report157".equals(method) || "plain".equals(method) || "question".equals(method) || "status".equals(method) || "end".equals(method)))
            throw new IllegalArgumentException("invalid command");
        FutureTask<String> task = new FutureTask<>(() -> {
            PetService service = PetService.connected();
            if(service==null)return "service-disconnected";
            if("report165".equals(method)){
                if(UsbBoundary.read(service)!=0)return "usb-unverified";
                return service.readExtendedProbe();
            }
            return "report157".equals(method)?service.readProbe():service.captureCommand(method);
        });
        new Handler(Looper.getMainLooper()).post(task);
        Bundle result = new Bundle();
        try { result.putString("status", task.get(4, TimeUnit.SECONDS)); }
        catch (Exception e) { task.cancel(false); result.putString("status", "command-timeout"); }
        return result;
    }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String sort) { throw new UnsupportedOperationException(); }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public String getType(Uri u) { return null; }
}
