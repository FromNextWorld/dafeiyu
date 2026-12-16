package org.fromnextworld.dafeiyu.offline;

import android.net.*;
import android.os.*;
import java.io.*;
import java.security.PublicKey;
import java.util.concurrent.Executor;

/** PetService is the only owner. Nothing auto-starts on service bind or reboot. */
final class SaltOwner {
    // Offline delivery has no deployment authority. Never accept an anchor from the peer.
    private static PublicKey trustAnchor(){return null;}
    static boolean configured(){return trustAnchor()!=null;}
    final SaltRuntime runtime;
    private final SaltVault vault;
    private final PetService host;
    private final Handler main;
    private final ConnectivityManager cm;
    private volatile long consent;
    private boolean registered,connected;
    private Network network;
    private volatile boolean revokeFailed;
    private final ConnectivityManager.NetworkCallback changes=new ConnectivityManager.NetworkCallback(){
        public void onAvailable(Network n){if(registered){network=n;lost();}}
        public void onCapabilitiesChanged(Network n,NetworkCapabilities caps){
            if(!registered||!n.equals(network))return;
            if(caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)&&
               caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)){
                connected=true;host.sampleSalt();
            }else lost();
        }
        public void onLost(Network n){if(n.equals(network)){network=null;lost();}}
    };
    private void lost(){connected=false;host.dropSalt();}
    private final Runnable poll=new Runnable(){
        public void run(){
            if(!registered)return;
            host.sampleSalt();main.postDelayed(this,1000);
        }
    };
    SaltOwner(PetService service,Handler ui,SaltRuntime.Factory open,Runnable silence){
        host=service;main=ui;
        cm=host.getSystemService(ConnectivityManager.class);
        vault=new SaltVault(host);
        runtime=new SaltRuntime(SaltRuntime.IO,ui::post,SystemClock::elapsedRealtime,vault,open,silence);
    }
    boolean online(){return registered&&connected;}
    String status(){
        if(revokeFailed)return "已停用，私有配置移除待复核";
        if(!configured())return "离线候选 · 无部署授权";
        if(runtime.fault())return "已停用 · 请复核配置和旧账";
        if(runtime.active())return runtime.current()==null?"已授权 · 暂停":"已授权 · 最小状态";
        return runtime.busy()?"核验中":"未授权";
    }
    void grant(boolean first,boolean sole,boolean confirmedEmpty){
        final PublicKey anchor=trustAnchor();
        if(anchor==null||!sole||first||runtime.busy()||cm==null||revokeFailed)return;
        stop(false);
        try{
            cm.registerDefaultNetworkCallback(changes,main);registered=true;main.post(poll);
        }catch(RuntimeException e){stop(false);return;}
        long stamp=++consent,at=SystemClock.elapsedRealtime();
        runtime.authorize(sole,true,false,false,()->{
            SaltAdmission.unresolved(SaltInspection.read(host,true)).requireResume(false);
            vault.inject(false,anchor,()->stamp==consent&&SystemClock.elapsedRealtime()-at<=30000);
        });
    }
    void interruptGrant(){if(runtime.busy()&&!runtime.active())stop(false);}
    void stop(boolean revoke){
        ++consent;runtime.stop();vault.abort();
        main.removeCallbacks(poll);
        if(registered){
            registered=false;
            try{cm.unregisterNetworkCallback(changes);}catch(RuntimeException ignored){}
        }
        connected=false;network=null;
        if(revoke)SaltRuntime.IO.execute(()->{
            try{vault.revoke();revokeFailed=false;}catch(IOException e){revokeFailed=true;}
        });
    }
}
