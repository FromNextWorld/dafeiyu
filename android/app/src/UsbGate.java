package org.fromnextworld.dafeiyu.offline;

final class UsbGate {
    static int read(int activity,boolean locked,long now,long at,long ownerUntil){
        if(locked)return 10;
        if(now<ownerUntil)return activity==1?10:8;
        if(now<at || now-at>=12000)return 9;
        return activity;
    }
    static boolean canWake(int activity,boolean locked,long now,long at,long ownerUntil,long received){
        return !locked && now>=ownerUntil && now>=received && now-received<1000 && read(activity,false,now,at,ownerUntil)==1;
    }
}
