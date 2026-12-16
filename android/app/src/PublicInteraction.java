package org.fromnextworld.dafeiyu.offline;

import java.util.Objects;

// A proposal has no effects until a second tap. UI adapter must supply evidence
// from the same visible public player. Uncertain deliveries stay pending.
final class PublicInteraction {
    enum Choice { LIKE, COMMENT, SKIP }
    enum State { CONFIRM, SKIPPED, BLOCKED, ALREADY, UNKNOWN, VERIFIED }
    interface Screen {
        Snapshot read();
        boolean click(Choice c, Snapshot expected, String text);
    }
    interface Journal {
        boolean reserve(String key);
        void verify(String key);
    }
    static final class Snapshot {
        final String pkg,work,account,author,title;
        final boolean safe;
        final int liked; // -1 unknown, 0 explicit unliked, 1 liked
        final boolean composer;
        final String ownComment;
        Snapshot(String p,String id,String user,String creator,String caption,boolean visible,int like,boolean composerReady,String mine){
            pkg=p; work=id; account=user; author=creator; title=caption; safe=visible;
            liked=like; composer=composerReady; ownComment=mine;
        }
        boolean eligible(){
            return safe && DailySurface.video(pkg) && !work.isEmpty() && !account.isEmpty()
                && !author.isEmpty() && !title.isEmpty() && !author.replaceFirst("^@","").equalsIgnoreCase(account.replaceFirst("^@",""));
        }
        boolean same(Snapshot other){
            return other!=null && eligible() && other.eligible() && pkg.equals(other.pkg) &&
                work.equals(other.work) && account.equals(other.account) && author.equals(other.author)
                && title.equals(other.title);
        }
    }
    final Snapshot target;
    final Choice choice;
    final String draft;
    final long expires;
    State state;
    String key="";
    PublicInteraction(Snapshot snapshot,Choice selected,String text,long now){
        choice=selected;target=snapshot;draft=text.trim();expires=now+60000;
        state=choice==Choice.SKIP?State.SKIPPED:State.CONFIRM;
    }
    State confirm(Screen screen,Journal journal,long now){
        if(state!=State.CONFIRM)return state;
        Snapshot actual=screen.read();
        if(now>expires || !target.same(actual))return state=State.BLOCKED;
        if(choice==Choice.LIKE){
            if(actual.liked==1)return state=State.ALREADY;
            if(actual.liked!=0 || target.liked!=0)return state=State.BLOCKED;
        }else{
            if(draft.isEmpty() || draft.length()>70 || draft.contains("\n") || !actual.composer)return state=State.BLOCKED;
            if(!actual.ownComment.isEmpty())return state=State.ALREADY;
        }
        key=actual.pkg+"|"+actual.account+"|"+actual.work+"|"+choice.name();
        if(!journal.reserve(key))return state=State.ALREADY;
        state=State.UNKNOWN;
        screen.click(choice,actual,draft);
        return state;
    }
    State readBack(Screen screen,Journal journal){
        if(state!=State.UNKNOWN)return state;
        Snapshot after=screen.read();
        if(target.same(after) && (choice==Choice.LIKE ? after.liked==1 :
                Objects.equals(draft,after.ownComment))) {
            state=State.VERIFIED;
            journal.verify(key);
        }
        return state;
    }
}
