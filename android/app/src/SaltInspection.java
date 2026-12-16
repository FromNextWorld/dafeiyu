package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.app.KeyguardManager;
import android.os.UserManager;
import java.io.File;

final class SaltInspection {
    static SaltPreflight read(Context context,boolean approved){
        if(!approved)return SaltPreflight.unknown();
        try{
            UserManager users=context.getSystemService(UserManager.class);
            KeyguardManager screen=context.getSystemService(KeyguardManager.class);
            if(users==null||!users.isUserUnlocked()||context.isDeviceProtectedStorage()||
                screen==null||screen.isDeviceLocked()||screen.isKeyguardLocked())return SaltPreflight.unknown();
            return SaltPreflight.inspect(new File(context.getApplicationInfo().dataDir),true,true);
        }catch(RuntimeException e){return SaltPreflight.unknown();}
    }
}
