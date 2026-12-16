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
public final class ShootProvider extends ContentProvider {
    @Override public boolean onCreate() { return true; }

    @Override public Bundle call(String method, String argument, Bundle extras) {
        if (Binder.getCallingUid() != 2000) throw new SecurityException("ADB shell required");
        boolean legacy = "arm".equals(method) || "shoot".equals(method)
                || "status".equals(method) || "disarm".equals(method);
        boolean peek = "peek_v2".equals(method) || "inspect_v2".equals(method);
        boolean biliPeek = "peek_bili".equals(method) || "inspect_bili".equals(method) || "rehearse_bili".equals(method)
                || "status_bili".equals(method) || "disarm_bili".equals(method);
        boolean prepare = "prepare_v2".equals(method) || "prepare_bili".equals(method);
        boolean identified = "arm_v2".equals(method) || "shoot_v2".equals(method)
                || "arm_bili".equals(method) || "shoot_bili".equals(method);
        boolean guard = "media_guard_bili".equals(method);
        boolean media = "media_state_bili".equals(method);
        boolean combined=("peek_bili".equals(method) || "rehearse_bili".equals(method)) && argument!=null;
        if (extras != null && !extras.isEmpty() || !(legacy || peek || biliPeek || prepare || identified || guard || media)
                || guard && argument != null && !argument.matches("[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")
                || (media || combined) && (argument == null || argument.length()>(media?235:195))
                || ((legacy || peek || biliPeek && !combined) && argument != null)
                || (prepare && (argument == null || argument.length() > 4096))
                || (identified && (argument == null || !argument.matches("[0-9a-f]{64}"))))
            throw new IllegalArgumentException("Invalid command");
        if (media || combined) {
            PetService service = PetService.connected();
            Bundle observation = new Bundle();
            observation.putString("status",service==null ? "accessibility-service-disconnected" : service.mediaState(argument));
            if (media || !"observed".equals(observation.getString("status"))) return observation;
        }
        FutureTask<String> command = new FutureTask<>(() -> {
            PetService service = PetService.connected();
            if (service == null) return "accessibility-service-disconnected";
            return legacy ? service.shootCommand(method) : service.shootV2Command(method, argument);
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
