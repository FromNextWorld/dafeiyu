package org.fromnextworld.dafeiyu.offline;

import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;
import java.util.List;

// One user-initiated, in-memory measurement. No UI strings, work IDs, target
// coordinates, device metadata, pointer samples, media or input actions.
final class Probe157 {
    private boolean local;
    boolean promptShown;
    private boolean nativeOnly;
    boolean videoShape(){
        return local && active && "xhs".equals(app) && confirmed==1 && nativeOnly &&
                samples>=3 && strictFrames==samples && selectedSteps>=2;
    }
    private String summary;
    private int oneColumn,selectedPair,selectedSteps,selectedBest,uniqueItems;
    private boolean previousSelected;
    void beginLocal(String pkg){begin(pkg);local=true;}
    void eraseLocal(){summary=null;}
    String localReport(){return summary==null?"本机暂无结果。":summary;}
    private static String rootName(int n){
        return new String[]{"未检查","无根","刷新失败","包未知","前台不同","窗口不同","匹配","不可用"}[n];
    }
    private static String count(int n){return n>1?"2+":String.valueOf(n);}
    private String shortResult(String why){
        String reason="已停止";
        switch(why){
            case "unbound":reason="未进入指定窗口";break;
            case "prompt":reason="确认按钮不可用";break;
            case "input":reason="触碰或取消";break;
            case "expired":reason=confirmed==0?"确认超时":"已到时限";break;
            case "ime":reason="键盘或边界不明";break;
            case "window":reason="根窗、焦点或遮挡检查未过";break;
            case "structure":reason="结构未知或已变化";break;
            case "boundary":reason="窗口或页面已变化";break;
            case "slow":reason="取样超时";break;
        }
        String title=("xhs".equals(app)?"小红书":"视频号")+" · "+reason+
            (confirmed==1?" · 已确认":promptShown?" · 未确认":" · 未挂载确认条")+"\n入口根 "+rootName(entryRoot)+"，复核根 "+rootName(frameRoot)+
            "\n焦点/活动/窗安全/键盘清 "+focus+"/"+front+"/"+safe+"/"+ime+
            "\n有效帧 "+samples+"，触碰/滚动/结束/变化 "+start+"/"+scroll+"/"+end+"/"+content;
        if(samples==0)return title+"\n没有有效样本。0 也可能表示未检查。";
        return title+"\n视频候选/进度条/数值/分页容器 "+count(videoMax)+"/"+count(bars)+"/"+count(ranges)+"/"+count(pagerMax)+
            "\n同容器/单列多行/单选项/选中项同源 "+branch+"/"+oneColumn+"/"+uniqueItems+"/"+selectedPair+
            "\n联合帧/递增次数/最长连续 "+strictFrames+"/"+upSteps+"/"+best+
            "\n向下翻页/下滚/前进/横向 "+downPage+"/"+downScroll+"/"+forward+"/"+horizontal+
            "\n有下翻无横向连续递增 "+verticalStreak+"，逐帧单列且同选项 "+selectedBest+
            "\n1 表示曾见，0 含未知。只看结构，未核实公开、在播、作品身份或真实翻页。";
    }

    boolean active;
    private String app="", result;
    private long issued;
    private int entered,root,same,focus,front,safe,ime,structure,samples,bars,ranges,moved,start,scroll,end,content;
    private float prior=Float.NaN;
    // report157 and report165 consume the same single measurement, never two copies.
    private String extra;
    private int entryRoot,frameRoot,confirmed,strictFrames,upSteps,run,best;
    private int mask,verticalStreak;
    private int videoMax,pagerMax,branch,downPage,downScroll,forward,horizontal;
    private float lo,hi;
    // 0 untested, 1 no root, 2 refresh failure, 3 package absent, 4 other
    // package, 5 window differs, 6 matches, 7 runtime error.
    void rootCode(boolean first,int why){if(first)entryRoot=why;else frameRoot=why;}
    boolean matchedEntry(){return entryRoot==6;}
    void pressed(){confirmed=1;}
    private static int bit(boolean x){return x?1:0;}
    void begin(String pkg){
        nativeOnly=true;
        local=false;summary=null;oneColumn=selectedPair=selectedSteps=selectedBest=uniqueItems=0;previousSelected=false;promptShown=false;
        extra=result=null;
        entryRoot=frameRoot=confirmed=strictFrames=upSteps=run=best=0;
        mask=verticalStreak=videoMax=pagerMax=branch=downPage=downScroll=forward=horizontal=0;
        lo=hi=Float.NaN;
        issued=0; active=true; app=PublicPlayback.WX.equals(pkg)?"wx":"xhs";
        entered=root=same=focus=front=safe=ime=structure=samples=bars=ranges=moved=start=scroll=end=content=0;
        prior=Float.NaN;
    }
    void entry(int target,boolean hasRoot){entered=1;root=bit(hasRoot);same=0;}
    void window(List<AccessibilityWindowInfo> list,int id,boolean ok){
        focus=front=0;safe=bit(ok);
        if(list==null || list.size()>16)return;
        for(AccessibilityWindowInfo w:list)if(w!=null && w.getId()==id &&
                w.getType()==AccessibilityWindowInfo.TYPE_APPLICATION){
            focus=bit(w.isFocused());front=bit(w.isActive());
        }
    }
    void checkRoot(boolean present,boolean match){root=bit(present);same=bit(match);}
    void ime(boolean clear){ime=bit(clear);}
    void signal(boolean touch,boolean scrolled,boolean finished,boolean changed){
        if(touch)start=1;if(scrolled)scroll=1;if(finished)end=1;if(changed)content=1;
    }
    static final class Counters {
        int bars,ranges;
        float value=Float.NaN,lo,hi;
        int video,pagers,seekAncestor,videoAncestor,actions;
        boolean local,column,nativePlayer;
        int selected,videoItem,seekItem;
        final int[] item=new int[23];
        final int[] path=new int[23];
        // Structure only, limited to the existing validated traversal. A framework
        // action advertises a capability, not a permission, swipe or page change.
        void inspect(AccessibilityNodeInfo n,String cls,int depth,android.graphics.Rect b,int w,int h){
            path[depth]=depth==0?0:path[depth-1];
            boolean centre=b.contains(w/2,h/2);
            if(centre && b.width()>=w*.85 && b.height()>=h*.70 && n.isEnabled()){
                int mask=0;
                java.util.List<AccessibilityNodeInfo.AccessibilityAction> list=n.getActionList();
                if(list!=null && list.size()<=64){
                    for(AccessibilityNodeInfo.AccessibilityAction a:list){
                        if(a==null)continue;
                        int k=a.getId();
                        if(k==AccessibilityNodeInfo.AccessibilityAction.ACTION_PAGE_DOWN.getId())mask|=1;
                        if(k==AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_DOWN.getId())mask|=2;
                        if(k==AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD.getId())mask|=4;
                        if(k==AccessibilityNodeInfo.AccessibilityAction.ACTION_PAGE_LEFT.getId() ||
                           k==AccessibilityNodeInfo.AccessibilityAction.ACTION_PAGE_RIGHT.getId() ||
                           k==AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_LEFT.getId() ||
                           k==AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_RIGHT.getId())mask|=8;
                    }
                }
                if((mask&7)!=0 && (n.isScrollable()||(mask&1)!=0)){
                    path[depth]=++pagers;actions=mask;
                }
            }
            if(local && path[depth]>0){
                boolean container=depth==0 || path[depth]!=path[depth-1];
                item[depth]=container?0:item[depth-1];
                if(container){
                    AccessibilityNodeInfo.CollectionInfo info=n.getCollectionInfo();
                    column=info!=null && info.getColumnCount()==1 && info.getRowCount()>1;
                }else{
                    AccessibilityNodeInfo.CollectionItemInfo row=n.getCollectionItemInfo();
                    if(row!=null)item[depth]=row.isSelected()?++selected:0;
                }
            }
            if(centre && b.width()>=w*.60 && b.height()>=h*.30 &&
               (cls.equals("android.widget.VideoView")||cls.equals("android.view.SurfaceView")||
                cls.equals("android.view.TextureView"))){
                video++;videoAncestor=path[depth];videoItem=item[depth];
                if(local && cls.equals("android.widget.VideoView") && n.isEnabled())nativePlayer=true;
            }
            int count=bars;add(n,cls);
            if(bars!=count){seekAncestor=path[depth];seekItem=item[depth];}
        }
        void add(AccessibilityNodeInfo node,String cls){
            if(!("VideoSeekBar".equals(cls) || cls.endsWith(".VideoSeekBar") ||
                 "android.widget.SeekBar".equals(cls)))return;
            bars++;
            AccessibilityNodeInfo.RangeInfo range=node.getRangeInfo();
            if(range==null)return;
            float min=range.getMin(),max=range.getMax(),v=range.getCurrent();
            if(!Float.isFinite(min)||!Float.isFinite(max)||!Float.isFinite(v)||max<=min||v<min||v>max)return;
            ranges++;lo=min;hi=max;
            value=(v-min)/(max-min);
        }
    }
    void observed(Counters frame){
        structure=1;samples=Math.min(99,samples+1);
        bars=Math.max(bars,Math.min(2,frame.bars));
        ranges=Math.max(ranges,Math.min(2,frame.ranges));
        videoMax=Math.max(videoMax,Math.min(2,frame.video));
        pagerMax=Math.max(pagerMax,Math.min(2,frame.pagers));
        if(frame.pagers==1){
            downPage|=frame.actions&1;downScroll|=(frame.actions>>1)&1;
            forward|=(frame.actions>>2)&1;horizontal|=(frame.actions>>3)&1;
        }
        boolean related=frame.pagers==1 && frame.video==1 && frame.bars==1 &&
              frame.videoAncestor==1 && frame.seekAncestor==1;
        if(related)branch=1;
        if(local){
            nativeOnly &= frame.nativePlayer;
            if(frame.pagers==1 && frame.column)oneColumn=1;
            if(frame.pagers==1 && frame.selected==1)uniqueItems=1;
            boolean pair=related && frame.selected==1 && frame.videoItem==1 && frame.seekItem==1;
            if(pair)selectedPair=1;
            boolean joint=pair && frame.column && (frame.actions&9)==1 && frame.ranges==1 && Float.isFinite(frame.value);
            if(joint && previousSelected && mask==frame.actions && lo==frame.lo && hi==frame.hi && frame.value>prior)
                selectedBest=Math.max(selectedBest,++selectedSteps);
            else selectedSteps=0;
            previousSelected=joint;
        }
        if(related && frame.ranges==1 && Float.isFinite(frame.value)){
            strictFrames=Math.min(99,strictFrames+1);
            if(mask==frame.actions && lo==frame.lo && hi==frame.hi && frame.value>prior){
                upSteps=Math.min(99,upSteps+1);run=Math.min(99,run+1);best=Math.max(best,run);
                if((mask&9)==1)verticalStreak=Math.max(verticalStreak,run);
            }else run=0;
            mask=frame.actions;lo=frame.lo;hi=frame.hi;
        }else {lo=hi=Float.NaN;run=0;}
        if(frame.bars!=1 || frame.ranges!=1 || !Float.isFinite(frame.value)){
            prior=Float.NaN;return;
        }
        if(frame.value>prior)moved=1;
        prior=frame.value;
    }
    void finish(String reason,long now){
        if(!active)return;
        active=false;prior=Float.NaN;issued=now;
        if(local){
            summary=shortResult(reason);
            local=false;result=extra=null;lo=hi=Float.NaN;return;
        }
        StringBuilder s=new StringBuilder("v157 ").append(app).append(' ').append(reason);
        for(int v:new int[]{entered,root,same,focus,front,safe,ime,structure,samples,bars,ranges,moved,start,scroll,end,content})
            s.append(' ').append(v);
        result=s.toString();
        StringBuilder details=new StringBuilder();
        for(int v:new int[]{entryRoot,frameRoot,confirmed,videoMax,pagerMax,branch,downPage,
                    downScroll,forward,horizontal,strictFrames,upSteps,best,verticalStreak})details.append(' ').append(v);
        extra=details.toString();
        lo=hi=Float.NaN;
    }
    String consume(long now){return consume(now,false);}
    String consume(long now,boolean extended){
        if(local)return "none";
        if(active)return "busy";
        String r=extended && result!=null ? "v165"+result.substring(4)+extra : result;
        extra=result=null;
        return r==null || now<issued || now-issued>=60000?"none":r;
    }
    void discard(){local=false;summary=null;active=false;result=extra=null;prior=lo=hi=Float.NaN;}
}
