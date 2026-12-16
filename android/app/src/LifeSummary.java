package org.fromnextworld.dafeiyu.offline;

import android.content.SharedPreferences;

// Display only. Loading the level must not enter TidePanel, learn a rule or acquire a lease.
final class LifeSummary {
    static String read(SharedPreferences prefs,long wall){
        String game;
        try{
            int seed=prefs.getInt("tideSeed",41);
            String rule=prefs.getString("tideRule","");
            boolean enabled=prefs.getBoolean("tideEnabled",true);
            int verified=new TideGame(seed).verify(rule);
            String trace=verified!=0?"撞礁步数 "+rule.split(":")[2].replaceAll("(?<=.)(?=.)","、"):
                rule.isEmpty()?"无已存记录":"记录未通过校验";
            game="第 "+seed+" 关"+(prefs.contains("tideSeed")?"":"（默认）")+" · "+trace+
                "\n避障"+(enabled?"开":"关")+(prefs.contains("tideEnabled")?"":"（默认）")+
                (verified==0?" · 无有效规则":" · 已验证本关规则");
        }catch(RuntimeException bad){game="本关记录无法核对";}
        PlayClock snapshot=new PlayClock(new PlayClock.Store(){
            public String read(){return prefs.getString("leases",null);}
            public boolean write(String value){throw new AssertionError();}
        });
        long used=snapshot.used(wall)/1000;
        return game+"\n"+(snapshot.invalid()?"额度记录异常，已按用尽保护":
            "今日已用 "+used/60+" 分 "+used%60+" 秒 / 120 分");
    }
}
