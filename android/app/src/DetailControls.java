package org.fromnextworld.dafeiyu.offline;

import android.graphics.Rect;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Read only native controls in the exclusive bottom strip of the current public player. */
final class DetailControls {
    private static final Pattern CLOCK=Pattern.compile("([0-9]{1,2}:[0-5][0-9](?::[0-5][0-9])?) *[/／] *([0-9]{1,2}:[0-5][0-9](?::[0-5][0-9])?)");
    String status="no-native-progress";
    DetailProgress.Reading reading;
    private DetailProgress.Reading clock, range;
    private int playButtons, resumeButtons, remaining=100;
    private Rect actionBox, clockBox, rangeBox;
    private boolean conflict;
    private int textRoles, rangeRoles;
    String roles() {
        return "|row-text="+textRoles+"|row-range="+rangeRoles+"|clock="+(clock==null?0:1)
                +"|playback-range="+(range==null?0:1)+"|pause-action="+playButtons+"|resume-action="+resumeButtons;
    }

    static DetailControls read(AccessibilityNodeInfo controls, Rect player, int windowId) {
        DetailControls out=new DetailControls();
        out.walk(controls,player,windowId,0);
        if (out.conflict || out.playButtons>1 || out.resumeButtons>1 || out.playButtons+out.resumeButtons>1)
            out.status="conflicting-controls";
        else if (out.resumeButtons==1) out.status="paused";
        else if (out.playButtons!=1) out.status="no-playback-action";
        else if (out.clockBox!=null && !sameRow(out.actionBox,out.clockBox)
                || out.rangeBox!=null && !sameRow(out.actionBox,out.rangeBox)) out.status="control-row-conflict";
        else if (out.clock!=null && out.range!=null && Math.abs(out.clock.position/out.clock.total-
                out.range.position/out.range.total)>.025) out.status="clock-range-conflict";
        else {
            out.reading=out.clock!=null ? out.clock : out.range;
            if (out.reading!=null) out.status="sample";
        }
        return out;
    }

    private static boolean sameRow(Rect a, Rect b) {
        return a!=null && Math.abs(a.centerY()-b.centerY())<=Math.max(a.height(),b.height());
    }
    private static long seconds(String stamp) {
        long seconds=0;
        for (String unit:stamp.split(":")) seconds=seconds*60+Integer.parseInt(unit);
        return seconds;
    }

    private static DetailProgress.Reading clock(String s) {
        Matcher m=CLOCK.matcher(s);
        if (!m.matches()) return null;
        long at=seconds(m.group(1)), total=seconds(m.group(2));
        return total>0 && at<=total ? new DetailProgress.Reading("clock",at,total) : null;
    }

    private void walk(AccessibilityNodeInfo n, Rect player, int windowId, int depth) {
        if (conflict || !n.isVisibleToUser()) return;
        if (--remaining<0 || depth>16 || n.getWindowId()!=windowId || !BiliPlayer.PKG.equals(String.valueOf(n.getPackageName()))
                || n.isEditable() || n.isPassword()) { conflict=true; return; }
        String id=String.valueOf(n.getViewIdResourceName()).toLowerCase(java.util.Locale.ROOT);
        if (id.matches(".*(?:/|_)(?:ad|ads|advert|sponsor|popup|dialog|sheet)(?:_|$).*")) {
            // Text and range values from these subtrees must never become a clock.
            conflict=true; return;
        }
        if(id.matches(".*(?:/|_)(?:danmaku|recommend|share|comment|reply|chat)(?:_|$).*")) return;
        Rect b=new Rect(); n.getBoundsInScreen(b);
        if (!b.intersect(player)) return;
        int count=n.getChildCount();
        if (count==0 && b.top>=player.top+player.height()*.76f && b.height()<=player.height()*.17f && n.isEnabled()) {
            String kind=String.valueOf(n.getClassName());
            if ((kind.equals("android.widget.ImageButton") || kind.equals("android.widget.Button")
                    || kind.equals("android.widget.ImageView")) && n.isClickable() && b.centerX()<player.left+player.width()*.25f) {
                String desc=String.valueOf(n.getContentDescription());
                if (desc.equals("暂停") || desc.equals("暂停播放")) { playButtons++; actionBox=b; }
                if (desc.equals("播放") || desc.equals("继续播放")) resumeButtons++;
            } else if (kind.equals("android.widget.SeekBar") && b.width()>2*b.height()) {
                rangeRoles++;
                // A brightness/volume range is never a playback witness.
                String desc=String.valueOf(n.getContentDescription());
                if (desc.equals("播放进度") || desc.equals("视频播放进度")) {
                    AccessibilityNodeInfo.RangeInfo info=n.getRangeInfo();
                    if (info!=null) {
                        if(info.getMin()!=0 || !Float.isFinite(info.getMax()) || !Float.isFinite(info.getCurrent())
                                || info.getMax()<=0 || info.getCurrent()<0 || info.getCurrent()>info.getMax()) {
                            conflict=true;return;
                        }
                        rangeBox=b;
                        if (range!=null) { conflict=true;return; }
                        range=new DetailProgress.Reading("range",info.getCurrent()-info.getMin(),info.getMax()-info.getMin());
                    }
                }
            } else if (kind.equals("android.widget.TextView") && !n.isClickable() && b.centerX()>player.left+player.width()*.5f) {
                textRoles++;
                DetailProgress.Reading a=clock(String.valueOf(n.getText()));
                DetailProgress.Reading d=clock(String.valueOf(n.getContentDescription()));
                if (a!=null && d!=null && (a.position!=d.position || a.total!=d.total)) { conflict=true;return; }
                if (a==null) a=d;
                if (a!=null) { if (clock!=null) conflict=true; else { clock=a;clockBox=b; } }
            }
        }
        for(int i=0;i<count && !conflict;i++) {
            AccessibilityNodeInfo child=n.getChild(i);
            if(child==null){conflict=true;return;}
            try { walk(child,player,windowId,depth+1); } finally { child.recycle(); }
        }
    }
}
