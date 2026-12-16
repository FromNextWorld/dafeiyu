package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.view.ViewGroup;
import java.util.function.Consumer;

/** Own a fresh renderer inside the foreground activity. No floating service is required. */
final class OfflineSeat {
    static PetScene create(Context host, ViewGroup slot, int mode,
                           Consumer<PetScene> ready, Runnable error) {
        PetScene actor = new PetScene(host);
        slot.addView(actor, new ViewGroup.LayoutParams(-1,-1));
        actor.setOnRendererStateChanged(() -> actor.post(() -> {
            if (actor.getParent()!=slot) return;
            if (!actor.hasRequiredArt()) { error.run(); return; }
            actor.setOnRendererStateChanged(null);
            actor.visit(mode);
            if (mode==PetSeat.HOME) {
                actor.requestLayout();
            }
            actor.postOnAnimation(() -> {
                if (actor.getParent()==slot && actor.hasRequiredArt()) ready.accept(actor);
            });
        }));
        return actor;
    }
    static void release(PetScene actor) {
        if (actor.getParent() instanceof ViewGroup) ((ViewGroup)actor.getParent()).removeView(actor);
        actor.destroy();
    }
}
