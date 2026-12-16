package org.fromnextworld.dafeiyu.offline;

// Main thread only. Historical receipt for one user launch, never an authorization.
// No activity, node, window, URL, account, clip or raw input retained.
final class XhsVisit {
    static final XhsVisit last=new XhsVisit();
    private boolean open,probe,front,detail,video,sawMismatch;
    private long since,left=-1,lastEvent=-1;
    private boolean rootOnly;
    private String status="只打开应用，不会开始自检或陪看。";
    boolean begin(long now,boolean diagnose,boolean observed){
        if(waiting(now))return false;
        open=observed;since=now;probe=diagnose;left=lastEvent=-1;rootOnly=false;
        front=detail=video=sawMismatch=false;
        status=observed?"已发出打开请求，尚未核实前台。":"已发出请求，日常服务未运行或已暂停，无法核实前台。";
        return true;
    }
    void departed(long now){if(waiting(now) && left<0)left=now;}
    boolean waiting(long now){
        if(open && (now<since || now-since>=30000))finish("观察已结束");
        return open;
    }
    String message(long now){waiting(now);return status;}
    void rejected(String reason){open=false;status=reason;}
    void probeEnded(){if(open && probe)finish("本次自检已结束");}
    void finish(String why){
        if(!open)return;
        open=false;
        if(!front)status=why+(sawMismatch?"，窗口与前台根未匹配。":rootOnly?"，只见活动根，未核实小红书前台。":"，未核实小红书进入前台。");
        else if(!detail)status="曾到小红书前台，未核实详情页。"+why+"。";
        else if(!video)status="曾到小红书详情页，未核实视频页或在播。"+why+"。";
    }
    // Returns a transient, generic notification for the ordinary open route only.
    String event(long now,long eventAt,boolean matchingRoot,boolean exactDetail){
        if(!waiting(now) || left<0 || eventAt<=since || eventAt<left || eventAt<=lastEvent ||
                eventAt>now || now-eventAt>700)return null;
        lastEvent=eventAt;
        if(!matchingRoot){sawMismatch=true;if(front)finish("窗口已变化");return null;}
        if(detail && !exactDetail){finish("页面已变化");return null;}
        boolean first=!front, changed=exactDetail&&!detail;
        front=true;
        if(exactDetail)detail=true;
        if(!video)status=detail?"已到小红书详情页，可能恢复原页面，未核实视频页或在播。":"小红书已到前台，未核实详情页。";
        return !probe && (changed || first)?status:null;
    }
    void activeRoot(long now,boolean target){
        if(!waiting(now) || left<0)return;
        if(!target){if(front || rootOnly)finish("已离开或前台不明");return;}
        if(!front){rootOnly=true;status="仅见小红书活动根，可能恢复原页面，未核实前台和详情页。";}
    }
    void intervening(long now,long at){
        if(waiting(now) && left>=0 && at>=left && at>since && at>lastEvent &&
                at<=now && now-at<=700)finish("已切换到其他窗口");
    }
    void nativeVideo(long now){
        if(waiting(now)&&probe&&detail&&front){
            video=true;
            status="自检曾核见视频页结构和进度递增，公开性及唯一在播未证实。";
        }
    }
}
