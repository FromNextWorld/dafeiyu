package org.fromnextworld.dafeiyu.offline;

import android.view.ViewGroup;
import android.widget.FrameLayout;

/** Main-thread render host only. State, WindowManager and renderer ownership stay with the service. */
final class PetSeat implements SeatLease.Port<PetScene> {
    static final int HOME=1,TABLE=2,TOOLS=3;
    private final FrameLayout host;
    final int mode;
    private final Runnable interrupted;
    private Runnable restore;
    PetSeat(FrameLayout host,int mode,Runnable interrupted){
        this.host=host;this.mode=mode;this.interrupted=interrupted;
    }
    public void attach(PetScene actor){
        if(actor.getParent()!=null||actor.isAttachedToWindow()||!actor.hasRequiredArt())throw new IllegalStateException();
        restore=actor.visit(mode);
        host.addView(actor,new FrameLayout.LayoutParams(-1,-1));
    }
    public void detach(PetScene actor){
        try{if(actor.getParent()==host)host.removeView(actor);}
        finally{if(restore!=null){restore.run();restore=null;}}
    }
    public void lost(){interrupted.run();}
}