package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.content.SharedPreferences;
import java.time.LocalDateTime;
import java.util.*;
import static org.fromnextworld.dafeiyu.offline.BowlJson.*;

/** One private key in the daily app. Reads, decisions, receipts and nightly work use the same ledger. */
final class BookStore {
    private static final String KEY="privateNotebook336";
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("pet",Context.MODE_PRIVATE);}
    static Notebook load(Context c)throws Exception{return new Notebook(prefs(c).getString(KEY,""),LocalDateTime.now());}
    static void persist(Context c,Notebook n)throws Exception{require(prefs(c).edit().putString(KEY,n.save()).commit());}
    static synchronized void idle(Context c){
        try{if(!prefs(c).contains(KEY))return;Notebook n=load(c);if(n.review())persist(c,n);}catch(Exception ignored){}
    }
    static synchronized String home(Context c,String request){
        try{
            require(request.length()<8000);
            Notebook n=load(c);
            boolean changed=n.review();
            Map<String,Object> a=Notebook.read(request);
            String selected=n.edit(a);
            if(changed||!"view".equals(a.get("op")))persist(c,n);
            Map<String,Object> v=n.view();v.put("selected",selected);return json(v);
        }catch(Exception e){return "{}";}
    }
    static synchronized String receipt(Context c,String source,String req,String res){
        if(!Notebook.LIVE.equals(source)||!req.contains("/take/commit")&&!req.contains("/take/status"))return res;
        try{
            Map<String,Object> r=Notebook.read(res);
            if(!r.containsKey("memory"))return res;
            try{
                Notebook n=load(c);
                if(n.accept(source,Notebook.read(req),r))persist(c,n);
                r.put("bookSaved",true);
            }catch(Exception e){r.put("bookSaved",false);}
            r.remove("memory");return json(r);
        }catch(Exception e){return res;}
    }
    static synchronized int pick(Context c,String request){
        try{
            require(request.length()<10000);
            List<?> list=(List<?>)Notebook.read(request).get("items");require(list.size()<=20);
            // The trial may consult prior nights but cannot write during an NG.
            Notebook n=load(c);n.review();
            return n.pick(list);
        }catch(Exception e){return -1;}
    }
}