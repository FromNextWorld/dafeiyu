package org.fromnextworld.dafeiyu.offline;

/** Exclusive main-thread loan. A superseded Activity can never release a later owner's view. */
final class SeatLease<T> {
    interface Port<T> {
        void attach(T actor);
        void detach(T actor);
        void lost();
    }
    private final T actor;
    private Port<T> port;
    SeatLease(T actor){if(actor==null)throw new IllegalArgumentException();this.actor=actor;}
    boolean held(){return port!=null;}
    boolean is(Port<T> p){return p!=null&&p==port;}
    T acquire(Port<T> p){
        if(held()||p==null)return null;
        port=p;
        try{p.attach(actor);return is(p)?actor:null;}
        catch(RuntimeException failure){release(p);return null;}
    }
    void release(Port<T> p){
        if(!is(p))return;
        try{p.detach(actor);}finally{port=null;}
    }
    void revoke(){
        Port<T> p=port;
        if(p==null)return;
        try{release(p);}finally{p.lost();}
    }
}