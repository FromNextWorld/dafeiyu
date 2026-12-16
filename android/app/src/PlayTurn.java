package org.fromnextworld.dafeiyu.offline;

// One-shot permission bound to one visible clip, never persisted or sent to the PC.
final class PlayTurn {
    static final long IDLE=15000, TTL=45000, WITNESS=120000;
    private long outside=-1, confirmed=-1;
    private String pkg="", clip="";
    private int window=-1;

    void touch(long now,boolean external) {
        cancel();
        if(external)outside=now;
    }
    void detached(){ outside=-1; cancel(); }
    void cancel(){confirmed=-1;pkg="";clip="";window=-1;}
    boolean witnessed(long now){return outside>=0 && now>=outside && now-outside<WITNESS;}
    boolean idle(long now){return witnessed(now) && now-outside>=3000;}
    boolean pending(){return confirmed>=0;}
    boolean confirm(long now,String app,int win,String id){
        cancel();
        if(!witnessed(now) || !DailySurface.video(app) || win<0 || id==null || id.isEmpty())return false;
        pkg=app;window=win;clip=id;confirmed=now;
        return true;
    }
    boolean consume(long now,String app,int win,String id,boolean safe,long lease){
        if(!pending())return false;
        if(!safe || !witnessed(now) || now<confirmed || now-confirmed>TTL ||
           !pkg.equals(app) || window!=win || !clip.equals(id)) { cancel(); return false; }
        if(now-confirmed<IDLE || lease<1500)return false;
        cancel();
        return true;
    }
}
