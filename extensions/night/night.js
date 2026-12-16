const $=s=>document.querySelector(s), stage=$('#stage'), world=$('#world'), pet=$('#pet'), fx=$('#fx'),ctx=fx.getContext('2d');
const bare=['#A','#B'].includes(location.hash);
let mode=bare?location.hash[1]:'C', alley=false,clock=0,w=0,h=0,drag=null,until=-1,party=-10,lastHit=-10,toastTill=0;
let tx=.5,ty=.5,px=.5,py=.5,cx=0,cy=0,panX=0,panY=0,eyeX=0,eyeY=0,hx=0,hy=0,vx=0,vy=0,burst=[],targetHistory=[];
let ac,muted=false,beat=0,beatAt=0;
const bell=(hz,length=.64,volume=.07,delay=0)=>{
 if(!ac||muted)return;
 const tone=ac.createOscillator(),env=ac.createGain(),a=ac.currentTime+delay;
 tone.frequency.value=hz;
 env.gain.setValueAtTime(0,a);env.gain.linearRampToValueAtTime(volume,a+.022);env.gain.exponentialRampToValueAtTime(.00001,a+length);
 tone.connect(env).connect(ac.destination);tone.start(a);tone.stop(a+length);
};
function startSound(){
 if(bare||muted||!window.AudioContext)return;
 if(!ac)ac=new AudioContext();
 if(ac.state==='suspended')ac.resume();
}
function music(){
 if(clock<beatAt||muted||!ac)return;
 let melody=[392,493.88,587.33,0,659.26,587.33,493.88,440,329.63,392,493.88,0,440,293.66,329.63,0];
 let f=melody[beat%16];
 if(f)bell(f,1.52,.028);
 if(!(beat%4))bell([196,164.815,130.81,146.83][beat/4%4],2.5,.042);
 beat++;beatAt=clock+.53
}
$('#music').onclick=()=>{muted=!muted;if(muted)ac?.suspend();else startSound();soundUI()};
function soundUI(){$('#mute').style.display=muted?'':'none';$('#waves').style.display=muted?'none':'';$('#music').setAttribute('aria-label',muted?'开启声音':'关闭声音')}
const lamps=[[.22,.27,.58],[.77,.36,.52],[.166,.535,.84]].map(([x,y,z],i)=>{
 const el=document.createElement('button');el.innerHTML='<img alt="" draggable="false">';el.firstChild.src=MASKS['whale.webp'];el.setAttribute('aria-label','点亮第'+(i+1)+'盏鲸鱼灯');
 $('#lamps').appendChild(el);
 el.onclick=()=>light(i);return {el,x,y,z,X:x,Y:y,lit:false,energy:0}
});
const count=()=>lamps.filter(a=>a.lit).length;
function aim(x,y){tx=clamp(x,0,1);ty=clamp(y,0,1);until=clock+1.9}
function light(i){
 if(!alley||mode!=='C')return;
 const a=lamps[i];aim(a.X,a.Y);
 if(a.lit){bell(659);return}
 a.lit=true;a.el.classList.add('lit');a.el.setAttribute('aria-pressed','true');
 let k=count();bell([523.25,659.26,784][k-1],1.2,.13);sprinkle(a.X,a.Y,21);lastHit=clock;
 if(k===3){
   party=clock;toast('三盏都亮啦！许个愿吧',2.55);
   [784,988,1175,1568].forEach((f,j)=>bell(f,1.25,.09,.19*j+.22));
   for(let j=0;j<4;j++)sprinkle(.18+j*.21,.32+Math.sin(j*4)*.14,27,.26*j);
 }
 ui()
}
function toast(msg,d=1.6){$('#toast').textContent=msg;toastTill=clock+d}
function sprinkle(x,y,n,delay=0){
 for(let j=0;j<n;j++){
 let angle=j*2.4,s=.08+.17*Math.random();
 burst.push({x,y,vx:s*Math.cos(angle),vy:s*Math.sin(angle)-.09,start:clock+delay,len:.65+Math.random()*.95})
 }}
function ui(){
 stage.className=(mode!=='C'?'solo ':'')+(bare?'bare':'');
 document.querySelectorAll('nav button').forEach(el=>el.setAttribute('aria-pressed',el.dataset.mode===mode));
 $('#title').textContent=mode==='C'?(alley?'石阶老街':'山城夜游'):'大肥鱼';
 $('header i').textContent=mode==='C'?(alley?'寻灯':'江岸'):(mode==='A'?'原版':'跟随');
 $('#hint').textContent=mode==='A'?'轻轻点我，打个招呼':mode==='B'?'拖动指尖，我的目光会跟着你':alley?(count()===3?'鲸鱼灯全亮了  3 / 3':'拖动暖光，点亮鲸鱼灯  '+count()+' / 3'):'左右拖动看江景，轻触让我看过去';
 $('#lamps').hidden=mode!=='C'||!alley;
 $('#back').hidden=!alley;
 $('#go').hidden=alley&&count()<3;
 $('#go').textContent=alley?'再点一次 ↻':'去石阶老街 ›';
 soundUI()
}
// Soft saturation reaches the edge with zero slope. Use one common focus.
function lookAt(x){
 const a=Math.min(1,Math.abs(x));
 return Math.sign(x)*a*(2-a)
}
function resetView(){
 drag=null;cx=cy=panX=panY=0;targetHistory=[];hx=hy=vx=vy=eyeX=eyeY=0;until=-1;party=lastHit=-10;burst=[];toastTill=0;
 tx=px=.5;ty=py=alley?.395:.5;
 ui()
}
$('#go').onclick=()=>{
 if(alley)for(const a of lamps){a.lit=false;a.energy=0;a.el.classList.remove('lit');a.el.setAttribute('aria-pressed','false')}
 alley=true;resetView();bell(523);bell(784,.8,.06,.14)
};
$('#back').onclick=()=>{alley=false;resetView();bell(392)};
document.querySelectorAll('nav button').forEach(el=>el.onclick=()=>{mode=el.dataset.mode;resetView();bell(493)});
function move(e){
 if(!drag||drag.id!==e.pointerId)return;
 const rect=stage.getBoundingClientRect(),x=(e.clientX-rect.x)/w,y=(e.clientY-rect.y)/h;
 aim(x,y);
 if(mode==='C'){
 cx=clamp(alley?(x-.5)*2:drag.cx+(x-drag.x)*2.65,-1,1);
 cy=clamp(alley?(y-.5)*2:drag.cy+(y-drag.y)*2,-1,1);
 }
}
stage.addEventListener('pointerdown',e=>{
 if(!e.isPrimary)return;
 startSound();
 if(e.target.closest('button')&&!e.target.closest('#lamps'))return;
 const rect=stage.getBoundingClientRect(),x=(e.clientX-rect.x)/w,y=(e.clientY-rect.y)/h;
 drag={id:e.pointerId,x,y,cx,cy,when:clock};
 if(!e.target.closest('button'))stage.setPointerCapture(e.pointerId);
 move(e)
});
stage.addEventListener('pointermove',move);
stage.addEventListener('pointerup',e=>{
 if(!drag||drag.id!==e.pointerId)return;
 move(e);
 if(!e.target.closest('button')&&Math.hypot(tx-drag.x,ty-drag.y)<.025&&clock-drag.when<.45){
 if(alley&&mode==='C'){
   const i=lamps.findIndex(a=>Math.hypot((a.X-tx)*w,(a.Y-ty)*h)<.12*w);
   if(i>=0){light(i);drag=null;return}
 }
 if(mode==='A'||(Math.abs(tx-.5)<.22&&ty>.43&&ty<.84)){lastHit=clock;bell(784);sprinkle(tx,ty,9)}
 }
 drag=null
});
stage.onpointercancel=()=>drag=null;
function resize(){
 w=stage.clientWidth;h=stage.clientHeight;
 const d=Math.min(1.65,devicePixelRatio,1280/h);
 for(let c of [world,fx]){c.width=Math.round(w*d);c.height=Math.round(h*d)}
 ctx.setTransform(d,0,0,d,0,0)
}
function particles(){
 if(bare)return;
 ctx.clearRect(0,0,w,h);
 function dot(x,y,r,v,star){
  ctx.globalAlpha=v;ctx.fillStyle='#ffe3a1';ctx.beginPath();
  if(star){for(let k=0;k<8;k++){let a=k*Math.PI*.25,rr=k%2?r*.3:r;ctx.lineTo(x+rr*Math.cos(a),y+rr*Math.sin(a))}}
  else ctx.arc(x,y,r,0,6.284);
  ctx.fill()
 }
 if(mode==='C')for(let i=0;i<32;i++){
 let l=.45+.4*Math.sin(i*2.54+clock*1.65);
 dot(w*((i*.618+.014*Math.sin(i+clock*.6)+1)%1),h*((i*.38-clock*.017+1000)%1),i%5===0?3.3:1.12,l,i%5===0)
 }
 burst=burst.filter(a=>clock-a.start<a.len);
 for(let a of burst){
 let u=clock-a.start;if(u<0)continue;
 dot(a.x*w+u*a.vx*h,(a.y+u*a.vy+.17*u*u)*h,5*(1-u/a.len)+1,1-u/a.len,true)
 }
 if((drag||until-clock>1.36)&&mode!=='A'){
 ctx.globalAlpha=drag?.95:clamp((until-clock-1.36)*2,0,1);ctx.strokeStyle='#fff0c5';ctx.lineWidth=1.4;
 ctx.beginPath();ctx.arc(tx*w,ty*h,12,0,6.29);ctx.stroke();dot(tx*w,ty*h,5,ctx.globalAlpha,true)
 }
 $('#toast').style.opacity=clamp((toastTill-clock)*4,0,1)
}
async function environment(){
 const g=world.getContext('webgl2',{alpha:false,antialias:false,preserveDrawingBuffer:true});
 const pg=createProgram(g,`#version 300 es
 out vec2 uv;
 void main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=vec2(v.x,1.-v.y);gl_Position=vec4(2.*v-1.,0,1);}`,shader);
 g.useProgram(pg);
 const loc=k=>g.getUniformLocation(pg,k);
 await Promise.all(['sky.jpg','bank.webp','boat.webp','deck.webp','branch.webp','street.jpg','depth.png','normals.png'].map(async(name,i)=>{
 const img=await loadImage(MASKS[name]);
 g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,g.createTexture());
 for(let k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,k,g.CLAMP_TO_EDGE);
 g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
 g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,img);
 g.uniform1i(loc(['sky','bank','boat','deck','branch','street','depthMap','normalMap'][i]),i)
 }));
 const [tm,rat,al,pan,spot,bulbs]=['t','ratio','alley','pan','spot','lamp[0]'].map(loc);
 return ()=>{
 g.viewport(0,0,world.width,world.height);g.uniform1f(tm,clock);g.uniform1f(rat,w/h);g.uniform1f(al,+alley);
 g.uniform2f(pan,panX,panY);g.uniform2f(spot,px,py);
 g.uniform3fv(bulbs,lamps.flatMap(a=>[a.X,a.Y,a.energy]));g.drawArrays(g.TRIANGLES,0,3)
 }
}
async function boot(){
 ui();resize();window.addEventListener('resize',resize);
 const engine=new Live2DEngine(pet,{dprCap:2});
 const layers=await loadManifestAndLayers(engine,'/',{fetchFn:async()=>({ok:true,json:()=>MANIFEST}),loadImageFn:url=>loadImage(MASKS[url.split('/').pop()])});
 const caps={parts:layers.loadedLayers.length,stencil:engine.gl.getParameter(engine.gl.STENCIL_BITS)};
 if(caps.parts!==27||caps.stencil<8)throw Error(JSON.stringify(caps));
 const rig=new Live2DRigKernel({engine,...layers}),physics=new PetPhysicsSystem(),blink=new NaturalBlinkController(7.5);
 const draw=bare?null:await environment();
 let live={},previous=0;
 function tick(time){
 engine.zoom=MANIFEST.camera.zoom*Math.min(1,pet.clientWidth/pet.clientHeight/.63);
 const hdt=previous?clamp((time-previous)/1000,.001,.064):1/60;
 previous=time;clock+=hdt;
 const ease=k=>1-Math.exp(-k*hdt);
 panX=lerp(panX,cx,ease(8));panY=lerp(panY,cy,ease(8));
 px=lerp(px,tx,ease(26));py=lerp(py,ty,ease(26));
 for(let a of lamps){
 a.X=a.x+(a.z-.43)*.028*panX;a.Y=a.y+(a.z-.43)*.017*panY;
 a.energy=lerp(a.energy,+a.lit,ease(8));
 if(mode==='C'&&alley){
 a.el.style.left=a.X*100+'%';a.el.style.top=a.Y*100+'%';
 a.el.firstChild.style.transform='rotate('+Math.sin(clock*1.67+a.x*5)*3+'deg)'
 }}
 if(mode==='C')draw();
 const following=mode!=='A'&&(drag!==null||clock<until||(alley&&mode==='C'));
 const faceY=(pet.offsetTop+.38*pet.offsetHeight)/h;
 const aimX=following?lookAt((tx-.5)*2):0,aimY=following?lookAt((faceY-ty)/(ty<faceY?faceY:1-faceY)):0;
 eyeX=lerp(eyeX,aimX,ease(42));eyeY=lerp(eyeY,aimY,ease(42));
 targetHistory.push([clock,aimX,aimY]);
 while(targetHistory.length>1&&targetHistory[1][0]<=clock-.088)targetHistory.shift();
 let [,xd,yd]=targetHistory[0];if(targetHistory[0][0]>clock-.072)xd=yd=0;
 for(let j=0,n=Math.ceil(hdt*120);j<n;j++){
 const dt=hdt/n;
 vx+=((xd-hx)*144-24*vx)*dt;vy+=((yd-hy)*144-24*vy)*dt;
 hx=clamp(hx+vx*dt,-1,1);hy=clamp(hy+vy*dt,-1,1)
 }
 const cheering=clock-party<2.55, happy=clock-lastHit<.95||cheering;
 const state=cheering?'stretch':happy?'tap':'idle',phase=cheering?(clock-party)/2.55:happy?(clock-lastHit)/.95:clock/5.2%1;
 const p=evaluateChoreography(state,phase,happy&&tx<.5?-1:1,happy?'happy':'curious',{simTime:clock});
 const tracking=mode!=='A';
 if(tracking){
 p.headX=hx*22; p.headY=hy*16;
 p.headZ=-hx*2.65+hy*hx*.55+.36*Math.sin(clock*1.18);
 p.eyeL=p.eyeR=(p.eyeL+p.eyeR)*.5;
 p.pupilScale=1;
 p.bodyX=hx*3;p.bodyZ=-hx*1.1;p.wind+=.09;
 p.gazeX=eyeX-.105*hx;p.gazeY=eyeY-.105*hy;
 p.earDrop+=Math.min(.5,Math.abs(vx)*.08+Math.abs(vy)*.06);
 }
 let open=blink.step(hdt,!happy);p.eyeL*=open;p.eyeR*=open;
 for(let k of ['leftLift','rightLift','leftBend','rightBend'])p[k]??=0;
 for(let [k,v] of Object.entries(p))live[k]=typeof v==='number'?lerp(live[k]??v,v,ease(k.startsWith('eye')||k.startsWith('gaze')?55:k.startsWith('head')?32:16)):v;
 live.follow=tracking;
 const phys=physics.step(hdt,{...live,simTime:clock,physicsStrength:1});
 rig.renderPose(live,phys,{simTime:clock,effWind:p.wind});
 particles();music();
 window.night={...caps,clock,mode,alley,px,py,cheering,open,count:count(),eyeX:live.gazeX,eyeY:live.gazeY,headX:live.headX,headY:live.headY,panX,panY,ear:phys.earLSpring,lamps:lamps.map(a=>[a.X,a.Y])};
 requestAnimationFrame(tick)
 }
 requestAnimationFrame(tick)
}
boot().catch(e=>{$('#hint').textContent='请用支持 WebGL2 的浏览器打开';console.error(e)});