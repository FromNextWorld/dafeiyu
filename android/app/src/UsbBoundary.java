package org.fromnextworld.dafeiyu.offline;
import android.content.*;
import android.provider.Settings;
import android.os.Build;
final class UsbBoundary {
    static final String ACTION="android.hardware.usb.action.USB_STATE";
    // 0=definite cable + ADB, 1=not attached, 2=ambiguous, 3=wireless debugging on.
    static int read(Context ctx){
        try{
            Intent i=ctx.registerReceiver(null,new IntentFilter(ACTION));
            if(i==null)return 2;
            if(!i.getBooleanExtra("connected",false))return 1;
            if(!i.getBooleanExtra("configured",false)||!i.getBooleanExtra("adb",false))return 2;
            if(Build.VERSION.SDK_INT<30)return 2;
            int wifi=Settings.Global.getInt(ctx.getContentResolver(),"adb_wifi_enabled",-1);
            return wifi==0?0:wifi==1?3:2;
        }catch(RuntimeException unavailable){return 2;}
    }
}
