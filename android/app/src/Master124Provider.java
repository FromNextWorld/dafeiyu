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

/** Explicit, shell-UID-only control channel. No component, URI or gesture arguments. */
public final class Master124Provider extends ContentProvider {
    @Override public boolean onCreate() { return true; }

    @Override public Bundle call(String method, String argument, Bundle extras) {
        if (Binder.getCallingUid() != 2000) throw new SecurityException("ADB shell required");
        boolean pinned = "arm131".equals(method) && argument != null
                && argument.matches("[0-9a-f]{64}[.][0-9a-f]{64}")
                && !argument.substring(0,64).equals(argument.substring(65));
        boolean proof = "proof143".equals(method) && (argument == null || argument.length() <= 195
                && argument.matches("[0-9a-f]{64}[.][23][.][0-9]{1,13}[.][0-9]{1,12}~[0-9a-f]{64}[.][23][.][0-9]{1,13}[.][0-9]{1,12}"));
        if ((argument != null && !pinned && !proof) || (extras != null && !extras.isEmpty())
                || !("arm".equals(method) || "arm131".equals(method) || proof || "daily_roles144".equals(method) || "daily_diag144".equals(method) || "daily143".equals(method) || "public131".equals(method) || "bounds131".equals(method) || "mode".equals(method) || "begin".equals(method) || "status".equals(method)
                || "disarm".equals(method))) throw new IllegalArgumentException("Invalid command");
        FutureTask<String> command = new FutureTask<>(() -> {
            PetService service = PetService.connected();
            return service == null ? "accessibility-service-disconnected" : service.masterCommand(method, argument);
        });
        new Handler(Looper.getMainLooper()).post(command);
        Bundle result = new Bundle();
        try {
            result.putString("status", command.get(4, TimeUnit.SECONDS));
        } catch (Exception unavailable) {
            command.cancel(false);
            result.putString("status", "query-status");
        }
        return result;
    }
    @Override public Cursor query(Uri u, String[] p, String s, String[] a, String sort) { throw new UnsupportedOperationException(); }
    @Override public Uri insert(Uri u, ContentValues v) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri u, String s, String[] a) { throw new UnsupportedOperationException(); }
    @Override public String getType(Uri u) { return null; }
}
