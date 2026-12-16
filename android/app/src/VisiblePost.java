package org.fromnextworld.dafeiyu.offline;

import android.os.Bundle;
import android.view.accessibility.AccessibilityNodeInfo;
import java.util.function.Supplier;

// Read native public player controls only. Never fall back to screen coordinates,
// arbitrary captions as UI instructions or a previously cached account.
final class VisiblePost implements PublicInteraction.Screen {
    final Supplier<AccessibilityNodeInfo> source;
    final String pkg;
    final VideoThoughts.Feed feed;
    final int window;
    VisiblePost(Supplier<AccessibilityNodeInfo> s,String p,VideoThoughts.Feed f,int id){
        source=s;pkg=p;feed=f;window=id;
    }
    private final class Page {
        int count,like=-1;
        boolean denied,title,author;
        String account="",id="",mine="";
        AccessibilityNodeInfo heart,editor,send;
        String one(String old,String value){
            if(!old.isEmpty() && !old.equals(value))denied=true;
            return value;
        }
        void walk(AccessibilityNodeInfo node,int depth){
            if(++count>600 || depth>34){denied=true;return;}
            if(denied || !node.isVisibleToUser())return;
            if(node.isPassword() || node.getWindowId()!=window ||
                !pkg.contentEquals(String.valueOf(node.getPackageName()))){denied=true;return;}
            String resource=node.getViewIdResourceName();
            String name=resource!=null && resource.startsWith(pkg+":id/") ? resource.substring(pkg.length()+4) : "";
            if(name.matches(".*(message_list|login|direct_message|chat_list|captcha|private_chat|verify|password).*")){
                denied=true;return;
            }
            String label=node.getContentDescription()==null?"":node.getContentDescription().toString().trim();
            String value=node.getText()==null?"":node.getText().toString().trim();
            if(label.matches("私信|消息中心|安全验证|登录|仅自己可见|私密作品") ||
                    value.matches("私信|消息中心|安全验证|登录|仅自己可见|私密作品")){
                denied=true;return;
            }
            if(name.matches("video_title|archive_title|desc|story_title|title|qat"))
                title|=feed.caption.equals(value) || feed.caption.equals(label);
            if(name.matches("up_name|author_name|nickname|user_name|author|story_author"))
                author|=feed.author.equals(value) || ("@"+feed.author).equals(value) || feed.author.equals(label);
            if(name.matches("video_id|bvid|aweme_id|archive_id") && value.matches("(BV[0-9A-Za-z]{10}|[0-9]{8,23})"))
                id=one(id,value);
            if(name.matches("current_account|current_user_name|my_nickname|login_account") &&
                    value.matches("[\\p{L}\\p{N}_.-]{1,40}"))account=one(account,value);
            if(name.matches("my_comment|own_comment_text"))mine=one(mine,value);
            if(name.matches("like|digg|like_button|story_like|iv_like") && node.isEnabled() && node.isClickable()){
                if(heart!=null){denied=true;return;}
                if(node.isSelected() || node.isChecked() || label.startsWith("已点赞"))like=1;
                else if(label.matches("未点赞([，, ]+.*)?"))like=0;
                heart=AccessibilityNodeInfo.obtain(node);
            }
            if(name.matches("comment_input|comment_edit|et_comment") && node.isEditable() && node.isEnabled()){
                if(editor!=null){denied=true;return;}
                editor=AccessibilityNodeInfo.obtain(node);
            }
            if(name.matches("comment_send|send_comment|btn_send") && node.isClickable() && node.isEnabled() &&
                    ("发送".equals(value) || "发布".equals(value) || "发送".equals(label))){
                if(send!=null){denied=true;return;}
                send=AccessibilityNodeInfo.obtain(node);
            }
            for(int i=0;!denied && i<node.getChildCount();i++){
                AccessibilityNodeInfo child=node.getChild(i);
                if(child!=null)try{walk(child,depth+1);}finally{child.recycle();}
            }
        }
        PublicInteraction.Snapshot snapshot(){
            return new PublicInteraction.Snapshot(pkg,id,account,feed.author,feed.caption,
                title && author && !denied && !feed.ad,like,editor!=null,mine);
        }
        void close(){
            if(heart!=null)heart.recycle();
            if(editor!=null)editor.recycle();
            if(send!=null)send.recycle();
        }
    }
    private Page page(){
        Page p=new Page();
        AccessibilityNodeInfo root=source.get();
        if(root==null){p.denied=true;return p;}
        try{p.walk(root,0);}finally{root.recycle();}
        return p;
    }
    public PublicInteraction.Snapshot read(){
        Page p=page();
        try{return p.snapshot();}finally{p.close();}
    }
    public boolean click(PublicInteraction.Choice choice,PublicInteraction.Snapshot expected,String draft){
        Page p=page();
        try{
            if(!expected.same(p.snapshot()))return false;
            if(choice==PublicInteraction.Choice.LIKE)
                return p.like==0 && p.heart!=null && p.heart.refresh() && !p.heart.isSelected() &&
                    !p.heart.isChecked() && String.valueOf(p.heart.getContentDescription()).startsWith("未点赞")
                    && p.heart.performAction(AccessibilityNodeInfo.ACTION_CLICK);
            if(choice!=PublicInteraction.Choice.COMMENT || p.editor==null || !p.mine.isEmpty())return false;
            CharSequence old=p.editor.getText();
            if(old!=null && old.length()!=0 && !p.editor.isShowingHintText())return false;
            Bundle args=new Bundle();
            args.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,draft);
            if(!p.editor.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT,args))return false;
        }finally{p.close();}
        // If the composer rebuilds asynchronously, leave the draft in place and
        // require manual review instead of retrying a possibly ambiguous submit.
        p=page();
        try{
            return expected.same(p.snapshot()) && p.mine.isEmpty() && p.editor!=null &&
                draft.equals(String.valueOf(p.editor.getText())) && p.send!=null && p.send.refresh() &&
                p.send.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        }finally{p.close();}
    }
}
