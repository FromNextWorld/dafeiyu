package org.fromnextworld.dafeiyu.offline;

import android.app.*;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.widget.*;

// Player actions here never control other apps. Only the pet's automated play uses a lease.
final class TidePanel {
    final TextView scene;
    final SharedPreferences store;
    final Button[] lanes=new Button[3];
    final TideGame level;
    TideGame game;

    TidePanel(Activity activity) {
        store=activity.getSharedPreferences("pet",0);
        int seed=store.getInt("tideSeed",41);
        level=new TideGame(seed);
        game=new TideGame(seed);
        LinearLayout box=new LinearLayout(activity);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(36,12,36,12);
        scene=new TextView(activity);
        scene.setTextSize(16);scene.setTypeface(Typeface.MONOSPACE);
        box.addView(scene);
        LinearLayout buttons=new LinearLayout(activity);
        for(int i=0;i<3;i++) {
            int lane=i;
            Button key=lanes[i]=new Button(activity);
            key.setText(new String[]{"左","中","右"}[i]);
            key.setOnClickListener(v->{game.move(lane);paint();});
            buttons.addView(key,new LinearLayout.LayoutParams(0,-2,1));
        }
        box.addView(buttons);
        CheckBox use=new CheckBox(activity);
        use.setText("允许本鱼根据撞礁记录写避障规则");
        use.setChecked(store.getBoolean("tideEnabled",true));
        use.setOnCheckedChangeListener((v,checked)->{
            store.edit().putBoolean("tideEnabled",checked).apply();
            paint();
        });
        box.addView(use);
        paint();
        new AlertDialog.Builder(activity).setTitle("潮汐跳格 · 第 "+seed+" 关").setView(box)
            .setPositiveButton("关闭",null)
            .setNeutralButton("新关卡",(dialog,id)->{
                store.edit().putInt("tideSeed",seed+1).remove("tideRule").apply();
                new TidePanel(activity);
            }).create().show();
        // Replay after a loss or a win by touching the board.
        scene.setOnClickListener(v->{game=new TideGame(seed);paint();});
    }

    void paint(){
        String rule=store.getString("tideRule","");
        int mask=level.verify(rule);
        boolean enabled=store.getBoolean("tideEnabled",true);
        String result=mask==0?"还没学会这关。":("撞礁步数 "+rule.split(":")[2].replaceAll("(?<=.)(?=.)","、")+" · "+(enabled?"已启用":"已停用")
                +"\n同关复盘    原来第 "+level.replay(0).turn+" 步撞礁，改后 "+(level.replay(mask).won()?"通关":"失败"));
        scene.setText("从上往下，避开 ◆，每步最多移一格。\n"+game.board()+
                (game.won()?"过关！":game.lost?"撞到礁石啦！":"当前位置    "+new String[]{"左","中","右"}[game.lane])+
                "    点棋盘重来\n"+result);
        for(int i=0;i<3;i++)lanes[i].setEnabled(!game.done() && Math.abs(i-game.lane)<=1);
    }
}
