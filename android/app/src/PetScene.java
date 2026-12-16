package org.fromnextworld.dafeiyu.offline;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PointF;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.text.TextUtils;
import android.view.Gravity;
import android.webkit.WebView;
import android.widget.FrameLayout;
import java.util.Map;
import java.util.function.Consumer;

final class PetScene extends FrameLayout {
    enum Stage {
        SCRATCH("scratch"), GIGGLE("giggle"), PEEK("peek"), SLEEP("sleep"), WAKE("wake"), STRETCH("wake"), IDLE("idle"), WATCH("watch"),
        SHOCK("shock"), EXISTENTIAL("existential"), GREET("greet"), EAT_RICE("eat_rice"), WALK("walk"), TAP("tap"), SWIPE("push"), PUSH("push"), DRAG("drag");

        final String key;
        Stage(String key) { this.key = key; }
    }

    enum Mood { HAPPY, CURIOUS, DISLIKE, SLEEPY, SURPRISED, CALM }

    String currentPose() { return stage.key; }

    RectF viewportAt(Stage pose, boolean right, float phase, float x, float y) {
        float left = x - viewport * coordinate(pose, right, phase, 2);
        float top = y - viewport * coordinate(pose, right, phase, 3);
        return new RectF(left, top, left + viewport, top + viewport);
    }

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint textPaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private final Path accent = new Path();
    private final float density;
    private final Live2DRenderer renderer;
    private final Runnable nextFrame = this::renderFrame;
    private Stage stage = Stage.SLEEP;
    private Mood mood = Mood.CURIOUS;
    private Mood previewMood;
    private long stageBegan = SystemClock.uptimeMillis();
    private String thought = "";
    private StaticLayout thoughtLayout;
    private int thoughtMaxWidth;
    private boolean interactionThought;
    private boolean logBubbleDraw;
    private String drawnText = "";
    private final RectF drawnBubble = new RectF();
    boolean drewText(String expected) { return expected.equals(drawnText); }
    private boolean preview;
    private boolean positioned;
    private boolean facingRight = true;
    private float footX;
    private float footY;
    private float hop;
    private float walkCycle;
    private float gesturePhase;
    private boolean firstSpeechFrame;
    private float mouth = -1;

    void lockFirstSpeechFrame(boolean lock) {
        firstSpeechFrame = lock;
        scheduleFrame();
    }

    void whenSpeechFrameCommitted(Consumer<Boolean> callback) {
        whenPosePresented(ready -> {
            if (!ready || !isAttachedToWindow()) { callback.accept(false); return; }
            boolean[] pending = { true };
            Runnable committed = () -> {
                if (!pending[0]) return;
                pending[0] = false;
                callback.accept(hasRequiredArt() && isAttachedToWindow());
            };
            if (android.os.Build.VERSION.SDK_INT >= 29 && isHardwareAccelerated()) {
                getViewTreeObserver().registerFrameCommitCallback(() -> post(committed));
                invalidate();
            } else {
                postOnAnimation(() -> postOnAnimation(committed));
            }
            postDelayed(() -> {
                if (pending[0]) { pending[0] = false; callback.accept(false); }
            }, 1200);
        });
    }
    private boolean master124 = true;
    void prepareMaster124(java.util.function.Consumer<Boolean> callback) { renderer.prepareMaster124(callback); }
    void setMaster124(boolean enable) {
        master124 = enable;
        if (!enable) resetRice();
        scheduleFrame();
    }

    void resetRice() {
        if (!rendererFailed && !destroyed) {
            renderer.evaluateJavascript("window.dafeiyuMaster124 && (window.dafeiyuMaster124.reset(), true)", null);
        }
    }

    private float rice = -1;

    void setSpeechFrame(float openness, float eaten) {
        mouth = openness;
        rice = eaten;
        scheduleFrame();
    }
    private boolean drawTrace;
    private boolean tapTrace;
    private float traceX0;
    private float traceY0;
    private float traceX1;
    private float traceY1;
    private float tracePhase;
    private int viewport;
    private Map<String, float[][][]> contacts;
    private Runnable stateChanged;
    private Consumer<Boolean> poseWaiter;
    private long presentationId;
    private boolean presentationPending;
    private boolean framePosted;
    private boolean evaluating;
    private boolean destroyed;
    private boolean rendererFailed;
    private int visit,incarnation;
    Live2DRenderer diningView(){
        if(visit!=PetSeat.TABLE||!hasRequiredArt())throw new IllegalStateException();
        return renderer;
    }
    private boolean hosted(){return visit==PetSeat.HOME||visit==PetSeat.TABLE;}
    Runnable visit(int mode){
        if(visit!=0||!hasRequiredArt()||renderer.getParent()!=this)throw new IllegalStateException();
        final Stage old=stage;
        final Mood oldMood=mood;
        final float x=footX,y=footY,phase=gesturePhase,walk=walkCycle,oldHop=hop;
        final long began=stageBegan;
        final boolean placed=positioned,right=facingRight;
        visit=mode;incarnation++;renderedPose="";evaluating=false;
        renderer.setTranslationX(0);renderer.setTranslationY(0);
        renderer.setAlpha(mode==PetSeat.TABLE?0f:1f);
        if(mode==PetSeat.TOOLS){
            preview=true;positioned=false;hop=0;stage=Stage.WATCH;
        }
        requestLayout();
        return ()->{
            incarnation++;visit=0;preview=false;previewMood=null;
            drawTrace=false;stage=old;mood=oldMood;stageBegan=began;
            footX=x;footY=y;facingRight=right;positioned=placed;hop=oldHop;
            walkCycle=walk;gesturePhase=phase;renderedPose="";evaluating=false;
            if(hasRequiredArt()){
                renderer.setAlpha(0f);
                renderer.setTranslationX(0);renderer.setTranslationY(0);
                requestLayout();
            }
        };
    }
    private String renderedPose = "";

    PetScene(Context context) {
        super(context);
        density = getResources().getDisplayMetrics().density;
        viewport = Math.round(dp(146));
        textPaint.setColor(0xff354362);
        textPaint.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        float fontScale = Math.min(1.28f, getResources().getConfiguration().fontScale);
        textPaint.setTextSize(dp(13) * fontScale);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);

        renderer = new Live2DRenderer(context, new Live2DRenderer.Listener() {
            @Override
            public void ready(Map<String, float[][][]> points) {
                if (destroyed) return;
                contacts = points;
                scheduleFrame();
                notifyRendererState();
            }

            @Override
            public void failed() {
                rendererFailed = true;
                contacts = null;
                completePoseWaiter(false);
                removeView(renderer);
                renderer.dispose();
                notifyRendererState();
                invalidate();
            }
        });
        renderer.setAlpha(0f);
        addView(renderer, new LayoutParams(viewport, viewport, Gravity.TOP | Gravity.LEFT));
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        if (!destroyed && !rendererFailed) {
            renderer.onResume();
            renderer.setRenderingActive(visit!=PetSeat.TABLE);
            if(visit==PetSeat.HOME)renderer.evaluateJavascript("window.dafeiyuLive2D.setPose({state:'idle',phase:null,mood:'"+mood.name()+"',facing:1,eyeOpen:null,gazeX:null,gazeY:null,mouthOpen:null,immediate:true})",null);
            scheduleFrame();
        }
    }

    @Override
    protected void onDetachedFromWindow() {
        removeCallbacks(nextFrame);
        framePosted = false;
        completePoseWaiter(false);
        if (!destroyed && !rendererFailed) {
            renderer.setRenderingActive(false);
            renderer.onPause();
        }
        super.onDetachedFromWindow();
    }

    @Override
    protected void onMeasure(int widthSpec, int heightSpec) {
        if(rendererFailed||destroyed){super.onMeasure(widthSpec,heightSpec);return;}
        if(hosted()){
            LayoutParams child=(LayoutParams)renderer.getLayoutParams();
            child.width=child.height=LayoutParams.MATCH_PARENT;
            super.onMeasure(widthSpec,heightSpec);return;
        }
        float limit = dp(preview ? 225 : 146);
        if (preview && MeasureSpec.getSize(widthSpec) > 0 && MeasureSpec.getSize(heightSpec) > 0) {
            limit = Math.min(limit, Math.min(MeasureSpec.getSize(widthSpec) * .65f,
                    MeasureSpec.getSize(heightSpec) * .63f));
        }
        viewport = Math.max(1, Math.round(limit));
        LayoutParams child = (LayoutParams) renderer.getLayoutParams();
        child.width = viewport;
        child.height = viewport;
        super.onMeasure(widthSpec, heightSpec);
    }

    @Override
    protected void onLayout(boolean changed, int left, int top, int right, int bottom) {
        super.onLayout(changed, left, top, right, bottom);
        if (destroyed || rendererFailed) return;
        renderer.start();
        scheduleFrame();
    }

    boolean hasRequiredArt() {
        return contacts != null && !rendererFailed && !destroyed;
    }

    boolean rendererFailed() {
        return rendererFailed;
    }

    boolean hasCalibratedContact(Stage pose) {
        return hasRequiredArt() && contacts.containsKey(pose.key);
    }

    void setOnRendererStateChanged(Runnable changed) {
        stateChanged = changed;
        if (rendererFailed || hasRequiredArt()) notifyRendererState();
    }

    private void notifyRendererState() {
        if (stateChanged != null) stateChanged.run();
    }

    void destroy() {
        if (destroyed) return;
        destroyed = true;
        stateChanged = null;
        contacts = null;
        removeCallbacks(nextFrame);
        completePoseWaiter(false);
        removeView(renderer);
        renderer.dispose();
    }

    void useLargeIllustration() {
        preview = true;
        requestLayout();
    }

    void setPreviewMood(Mood expression) {
        if (previewMood == expression) return;
        previewMood = expression;
        scheduleFrame();
    }

    void setStage(Stage next) {
        if (stage == next) return;
        stage = next;
        stageBegan = SystemClock.uptimeMillis();
        gesturePhase = 0;
        walkCycle = 0;
        scheduleFrame();
        invalidate();
    }

    void setFoot(float x, float y, boolean right) {
        positioned = true;
        footX = x;
        footY = y;
        facingRight = right;
        scheduleFrame();
        invalidate();
    }

    void setCaptureQuestion(boolean show, boolean fifth, Consumer<Boolean> callback) {
        if (!hasRequiredArt()) { callback.accept(false); return; }
        renderer.evaluateJavascript("window.dafeiyuMaster124.captureQuestion(" + show + "," + fifth + ")",
                result -> callback.accept("true".equals(result)));
    }

    void setCaptureScale(float scale) {
        renderer.setScaleX(scale);
        renderer.setScaleY(scale);
    }

    boolean capturePlaced(float x,float y,float scale) {
        if (!hasRequiredArt() || !isAttachedToWindow() || stage!=Stage.TAP || facingRight ||
                mood!=Mood.CURIOUS || Math.abs(phase()-PetService.TAP_CONTACT)>.001f) return false;
        RectF box=viewportAt(stage,false,phase(),x,y);
        return renderer.getScaleX()==scale && renderer.getScaleY()==scale &&
            (scale==1 || (renderer.getWidth()==viewport && renderer.getHeight()==viewport &&
                Math.abs(renderer.getPivotX()-viewport*.5f)<.1f &&
                Math.abs(renderer.getPivotY()-viewport*.5f)<.1f)) &&
            Math.abs(renderer.getTranslationX()-box.left)<1 &&
            Math.abs(renderer.getTranslationY()-box.top)<1 && renderer.getAlpha()>.99f;
    }

    void setGestureProgress(float phase) {
        gesturePhase = clamp(phase);
        scheduleFrame();
    }

    void setWalkGait(float cycles, float effort) {
        walkCycle = cycles - (float) Math.floor(cycles);
        scheduleFrame();
    }

    private float phase() {
        return stage == Stage.WALK ? walkCycle : gesturePhase;
    }

    private boolean phaseLocked() {
        return stage == Stage.SCRATCH || stage == Stage.GIGGLE || stage == Stage.PEEK || stage == Stage.WALK || stage == Stage.TAP || stage == Stage.PUSH
                || stage == Stage.SWIPE || stage == Stage.WAKE || stage == Stage.STRETCH;
    }

    private void scheduleFrame() {
        if (hosted() || framePosted || evaluating || !hasRequiredArt() || !isAttachedToWindow()) return;
        framePosted = true;
        postOnAnimation(nextFrame);
    }

    private void renderFrame() {
        framePosted = false;
        if(hosted())return;
        final int mark=incarnation;
        if (!hasRequiredArt() || !isAttachedToWindow()) return;

        float samplePhase = phase();
        String command = poseCommand(samplePhase);
        float left = x() - viewport * coordinate(stage, facingRight, samplePhase, 2);
        float top = y() - viewport * coordinate(stage, facingRight, samplePhase, 3);
        if (renderedPose.equals(command)) {
            positionRenderer(left, top);
            requestPresentation();
            return;
        }
        evaluating = true;
        renderer.evaluateJavascript(command, result -> {
            if(mark!=incarnation||hosted())return;
            evaluating = false;
            if (!hasRequiredArt() || !isAttachedToWindow()) return;
            if (result == null || result.equals("null")) {
                completePoseWaiter(false);
                return;
            }
            renderedPose = command;
            positionRenderer(left, top);
            renderer.setAlpha(1f);
            if (!renderedPose.equals(poseCommand(phase()))
                    || Math.abs(x() - viewport * coordinate(stage, facingRight, phase(), 2) - left) > .1f
                    || Math.abs(y() - viewport * coordinate(stage, facingRight, phase(), 3) - top) > .1f) {
                scheduleFrame();
            } else {
                requestPresentation();
            }
        });
    }

    private void positionRenderer(float left, float top) {
        renderer.setTranslationX(left);
        renderer.setTranslationY(top);
        invalidate();
    }

    private String poseCommand(float samplePhase) {
        Mood selected = preview && previewMood != null ? previewMood : mood;
        String phaseArg = firstSpeechFrame ? "0" : phaseLocked() ? Float.toString(samplePhase) : "null";
        String bridge = master124 && (stage == Stage.PUSH || stage == Stage.EAT_RICE)
                ? "window.dafeiyuMaster124.pose" : "window.dafeiyuLive2D.setPose";
        return bridge + "({state:'" + stage.key
                + "',phase:" + phaseArg + ",facing:" + (facingRight ? 1 : -1)
                + ",mouthOpen:" + (mouth < 0 ? "null" : Float.toString(mouth))
                + ",eatProgress:" + (rice < 0 ? "null" : Float.toString(rice))
                + ",mood:'" + selected.name() + "'})";
    }

    void whenPosePresented(Consumer<Boolean> drawn) {
        completePoseWaiter(false);
        if (!hasRequiredArt() || !isAttachedToWindow()) {
            drawn.accept(false);
            return;
        }
        poseWaiter = drawn;
        long id = ++presentationId;
        postDelayed(() -> {
            if (presentationId == id) completePoseWaiter(false);
        }, 800);
        scheduleFrame();
    }

    private void requestPresentation() {
        if (poseWaiter == null || presentationPending) return;
        presentationPending = true;
        long id = presentationId;
        renderer.postVisualStateCallback(id, new WebView.VisualStateCallback() {
            @Override
            public void onComplete(long readyId) {
                if (presentationId != readyId) return;
                postOnAnimation(() -> {
                    if (presentationId == readyId) {
                        completePoseWaiter(hasRequiredArt() && isAttachedToWindow()
                                && renderedPose.equals(poseCommand(phase())));
                    }
                });
            }
        });
    }

    private void completePoseWaiter(boolean rendered) {
        Consumer<Boolean> callback = poseWaiter;
        poseWaiter = null;
        presentationPending = false;
        if (callback != null) {
            presentationId++;
            callback.accept(rendered);
        }
    }

    PointF contactOffset(Stage state, boolean right, float phase) {
        if (!hasCalibratedContact(state)) return new PointF();
        return new PointF(
                viewport * (coordinate(state, right, phase, 0) - coordinate(state, right, phase, 2)),
                viewport * (coordinate(state, right, phase, 1) - coordinate(state, right, phase, 3)));
    }

    private float coordinate(Stage state, boolean right, float phase, int index) {
        float[][] track = contacts.get(state.key)[right ? 0 : 1];
        float position = clamp(phase) * (track.length - 1);
        int first = (int) position;
        int second = Math.min(first + 1, track.length - 1);
        return lerp(track[first][index], track[second][index], position - first);
    }

    void setGestureTrace(float x0, float y0, float x1, float y1, float progress, boolean tap) {
        drawTrace = true;
        tapTrace = tap;
        traceX0 = x0;
        traceY0 = y0;
        traceX1 = x1;
        traceY1 = y1;
        tracePhase = clamp(progress);
        invalidate();
    }

    void clearGestureTrace() {
        drawTrace = false;
        invalidate();
    }

    void setThought(String message, Mood expression) {
        updateThought(message, expression, false);
    }

    void setInteractionThought(String message, Mood expression) {
        updateThought(message, expression, true);
    }

    java.util.function.Consumer<Runnable> saltGate;
    private long saltTicket;
    void clearSalt(){updateThought(null,Mood.CALM,false);}
    private void updateThought(String message, Mood expression, boolean interaction) {
        long ticket=++saltTicket;
        if(message==null||message.trim().isEmpty()){applyThought(null,expression,interaction);return;}
        applyThought(null,expression,false);
        if(saltGate!=null)saltGate.accept(()->{
            if(ticket==saltTicket)applyThought(message,expression,interaction);
        });
    }
    private void applyThought(String message, Mood expression, boolean interaction) {
        String next = message == null ? "" : message.trim();
        Mood nextMood = expression == null ? Mood.CURIOUS : expression;
        if (thought.equals(next) && mood == nextMood && interaction == interactionThought) return;
        if (!thought.equals(next) || interaction != interactionThought) thoughtLayout = null;
        drawnText = "";
        drawnBubble.setEmpty();
        interactionThought = interaction;
        logBubbleDraw = interaction && !next.isEmpty();
        thought = next;
        mood = nextMood;
        scheduleFrame();
        invalidate();
    }

    RectF getHitRect() {
        if (!hasRequiredArt()) return new RectF();
        RectF bounds = visibleBounds();
        bounds.inset(-dp(6), -dp(6));
        return bounds;
    }

    private float dp(float value) {
        return value * density;
    }

    private static float clamp(float fraction) {
        return Math.max(0, Math.min(1, fraction));
    }

    private static float lerp(float a, float b, float fraction) {
        return a + (b - a) * fraction;
    }

    private float x() {
        return positioned ? footX : getWidth() * .5f;
    }

    private float y() {
        return (positioned ? footY : getHeight() * .75f) - hop;
    }

    void setHop(float pixels) {
        if (hop == pixels) return;
        hop = pixels;
        scheduleFrame();
        invalidate();
    }

    private RectF visibleBounds() {
        float phase = phase();
        float left = x() - viewport * coordinate(stage, facingRight, phase, 2);
        float top = y() - viewport * coordinate(stage, facingRight, phase, 3);
        return new RectF(left + viewport * coordinate(stage, facingRight, phase, 4),
                top + viewport * coordinate(stage, facingRight, phase, 5),
                left + viewport * coordinate(stage, facingRight, phase, 6),
                top + viewport * coordinate(stage, facingRight, phase, 7));
    }

    @Override
    protected void dispatchDraw(Canvas canvas) {
        super.dispatchDraw(canvas);
        if(hosted())return;
        if (!hasRequiredArt()) return;
        RectF bounds = visibleBounds();
        if (drawTrace) drawMark(canvas);
        if (stage == Stage.SLEEP) {
            drawSleep(canvas, bounds, SystemClock.uptimeMillis() - stageBegan);
            if (isShown() && getWindowVisibility() == VISIBLE) postInvalidateDelayed(55);
        }
        if (!thought.isEmpty() && stage != Stage.TAP && stage != Stage.SWIPE && stage != Stage.PUSH) {
            drawThought(canvas, bounds);
        }
    }

    private void drawSleep(Canvas canvas, RectF bounds, long elapsed) {
        float side = bounds.centerX() < getWidth() * .52f ? 1 : -1;
        float x = side > 0 ? bounds.right : bounds.left;
        float y = bounds.top + dp(10);
        paint.setTypeface(Typeface.create("serif", Typeface.ITALIC));
        paint.setTextAlign(Paint.Align.CENTER);
        for (int i = 0; i < 3; i++) {
            float phase = (elapsed / 2050f + i / 3f) % 1;
            paint.setTextSize(dp(9 + 4 * phase));
            paint.setColor(((int) (198 * Math.sin(phase * Math.PI)) << 24) | 0x006477a9);
            canvas.drawText(i == 1 ? "Z" : "z", x + side * dp(2 + 14 * phase),
                    y - dp(23 * phase), paint);
        }
        paint.setTypeface(Typeface.DEFAULT);
    }

    private void drawThought(Canvas canvas, RectF pet) {
        int maxWidth = Math.max(1, (int) Math.min(dp(interactionThought ? 240 : 178), getWidth() - dp(38)));
        if (thoughtLayout == null || thoughtMaxWidth != maxWidth) {
            int natural = (int) Math.ceil(Layout.getDesiredWidth(thought, textPaint));
            int width = Math.max(1, Math.min(maxWidth, natural + 1));
            StaticLayout.Builder layout = StaticLayout.Builder.obtain(thought, 0, thought.length(), textPaint, width)
                    .setAlignment(Layout.Alignment.ALIGN_CENTER).setIncludePad(false);
            if (!interactionThought) layout.setEllipsize(TextUtils.TruncateAt.END).setMaxLines(2);
            thoughtLayout = layout.build();
            thoughtMaxWidth = maxWidth;
        }

        float width = thoughtLayout.getWidth() + dp(23);
        float height = thoughtLayout.getHeight() + dp(15);
        RectF box = thoughtBox(pet, width, height);
        float left = box.left, top = box.top;
        boolean above = pet.top - height - dp(15) >= dp(20);
        drawnBubble.set(inkBox(box, above));

        float tailX = Math.max(left + dp(16), Math.min(left + width - dp(16), pet.centerX()));
        float tailY = above ? top + height + dp(5) : top - dp(5);
        float direction = above ? 1 : -1;
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(0xeefcfaff);
        canvas.drawCircle(tailX + dp(3), tailY, dp(2.5f), paint);
        canvas.drawCircle(tailX + dp(6), tailY + direction * dp(5), dp(1.6f), paint);
        accent.reset();
        float right = left + width;
        float bottom = top + height;
        float r = dp(11);
        accent.moveTo(left + r, top + dp(1));
        accent.cubicTo(left + width * .4f, top - dp(1), right - r * 1.7f, top + dp(1), right - r, top);
        accent.quadTo(right, top + dp(1), right, top + r);
        accent.lineTo(right, bottom - r);
        accent.quadTo(right - dp(1), bottom, right - r, bottom - dp(.5f));
        accent.cubicTo(left + width * .58f, bottom + dp(1), left + r * 1.8f, bottom - dp(1), left + r, bottom);
        accent.quadTo(left, bottom, left, bottom - r);
        accent.lineTo(left, top + r);
        accent.quadTo(left, top + dp(1), left + r, top + dp(1));
        accent.close();
        canvas.save();
        canvas.translate(dp(.5f), dp(1.4f));
        paint.setColor(0x33253654);
        canvas.drawPath(accent, paint);
        canvas.restore();
        paint.setColor(0xfffcfaff);
        canvas.drawPath(accent, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(dp(.85f));
        paint.setColor(0xff8190ba);
        canvas.drawPath(accent, paint);
        paint.setStyle(Paint.Style.FILL);
        canvas.save();
        canvas.translate(left + dp(11.5f), top + dp(7.5f));
        thoughtLayout.draw(canvas);
        drawnText = thought;
        canvas.restore();
        if (logBubbleDraw) {
            logBubbleDraw = false;
            android.util.Log.i("DafeiyuPet", "PetTouch BUBBLE_DRAWN pose=" + stage + " mood=" + mood
                    + " lines=" + thoughtLayout.getLineCount());
        }
    }

    private RectF thoughtBox(RectF body, float w, float h) {
        float left = Math.max(dp(6), Math.min(getWidth() - w - dp(6), body.centerX() - w * .5f));
        float top = body.top - h - dp(15);
        if (top < dp(20)) top = Math.min(getHeight() - h - dp(10), body.bottom + dp(13));
        return new RectF(left, top, left + w, top + h);
    }

    private RectF inkBox(RectF box, boolean above) {
        return new RectF(box.left - dp(2), box.top - dp(above ? 2 : 12),
                box.right + dp(2), box.bottom + dp(above ? 12 : 3));
    }

    private static org.json.JSONArray pixels(RectF box, int[] origin) {
        return new org.json.JSONArray().put((int)Math.floor(box.left) + origin[0])
                .put((int)Math.floor(box.top) + origin[1]).put((int)Math.ceil(box.right) + origin[0])
                .put((int)Math.ceil(box.bottom) + origin[1]);
    }

    org.json.JSONObject watchGeometry(int[] origin) throws org.json.JSONException {
        RectF body = visibleBounds();
        float width = Math.min(dp(240), getWidth() - dp(38)) + dp(23);
        float height = dp(80);
        boolean above = body.top - height - dp(15) >= dp(20);
        RectF reserve = inkBox(thoughtBox(body, width, height), above);
        // A shorter line may still fit above when the largest preview goes below.
        if (!above) reserve.union(new RectF(reserve.left, dp(18), reserve.right, body.top));
        boolean drawn = !drawnText.isEmpty() && drawnText.equals(thought) && !drawnBubble.isEmpty();
        return new org.json.JSONObject().put("actor", pixels(body, origin)).put("bubbleReserve", pixels(reserve, origin))
                .put("bubble", drawn ? pixels(drawnBubble, origin) : org.json.JSONObject.NULL)
                .put("bubbleFits", drawn ? reserve.contains(drawnBubble) : org.json.JSONObject.NULL);
    }

    private void drawMark(Canvas canvas) {
        paint.setStrokeCap(Paint.Cap.ROUND);
        if (tapTrace) {
            paint.setStyle(Paint.Style.STROKE);
            float fade = 1 - tracePhase;
            paint.setColor(((int) (220 * fade) << 24) | 0x008ab4ef);
            paint.setStrokeWidth(dp(1.25f));
            canvas.drawCircle(traceX1, traceY1, dp(3 + tracePhase * 16), paint);
            if (tracePhase > .19f) {
                paint.setColor(((int) (165 * fade) << 24) | 0x00b6ceff);
                canvas.drawCircle(traceX1, traceY1, dp(tracePhase * 10), paint);
            }
            paint.setStyle(Paint.Style.FILL);
            return;
        }
        float tail = Math.max(0, tracePhase - .36f);
        float headX = lerp(traceX0, traceX1, tracePhase);
        float headY = lerp(traceY0, traceY1, tracePhase);
        float tailX = lerp(traceX0, traceX1, tail);
        float tailY = lerp(traceY0, traceY1, tail);
        float side = Math.signum(traceY0 - traceY1);
        accent.reset();
        accent.moveTo(tailX + side * dp(5), tailY);
        accent.quadTo((tailX + headX) * .5f + side * dp(5), (tailY + headY) * .5f, headX, headY);
        paint.setStyle(Paint.Style.STROKE);
        paint.setColor(0xa3f0f5ff);
        paint.setStrokeWidth(dp(3.6f));
        canvas.drawPath(accent, paint);
        paint.setColor(0xde88a9df);
        paint.setStrokeWidth(dp(1.4f));
        canvas.drawPath(accent, paint);
        paint.setColor(0x84b7c8ec);
        paint.setStrokeWidth(dp(.75f));
        canvas.drawLine(tailX + dp(2.4f), tailY + dp(2.3f), headX, headY, paint);
        paint.setStyle(Paint.Style.FILL);
    }
}
