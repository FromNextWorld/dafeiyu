const TAU=2*Math.PI,ink='#444769',wood='#8f503a'
const path=(c,d,f,s,w=3)=>{
 const p=new Path2D(d)
 if(f){c.fillStyle=f;c.fill(p)}
 if(s){c.strokeStyle=s;c.lineWidth=w;c.stroke(p)}
}
function dot(c,x,y,a,b,color,stroke,width=2,r=0){
 c.beginPath();c.ellipse(x,y,a,b,r,0,TAU)
 if(color){c.fillStyle=color;c.fill()}
 if(stroke){c.strokeStyle=stroke;c.lineWidth=width;c.stroke()}
}
const rect=(c,x,y,w,h,f)=>{c.fillStyle=f;c.fillRect(x,y,w,h)}
function grad(c,y,h,...colors){
 const g=c.createLinearGradient(0,y,0,y+h)
 colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v))
 return g
}
function rng(seed){return ()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)}
export function spots(base,scale){return [[131,base+scale*.46],[360,base+scale*.532],[589,base+scale*.46]]}
export function kitchen(c,h,spots){
 const horizon=h*.42,rand=rng(91)
 rect(c,0,0,720,h,grad(c,0,h*.68,'#ffebc0','#fffbdd','#efd39e'))
 c.save()
 c.beginPath();c.roundRect(14,28,692,h*.67,168);c.clip()
 rect(c,0,0,720,h,grad(c,0,h*.46,'#86d3df','#bfeef0','#fff2cc'))
 const halo=c.createRadialGradient(535,174,21,535,174,204);halo.addColorStop(0,'#fff5bfd9');halo.addColorStop(1,'#fffbe000')
 rect(c,0,0,720,h,halo);dot(c,535,174,58,58,'#fff3ad','#fffada',6)
 for(const [x,y,s] of [[50,241,.72],[678,334,1],[225,131,.52]]){
  c.save();c.translate(x,y);c.scale(s,s);path(c,'M-155 0 C-151 -27 -121 -27 -85 -23 Q-70 -53 -42 -40 C-24 -100 58 -97 69 -31 Q114 -51 124 -14 Q174 -14 159 1Z','#fffdebde');c.restore()
 }
 c.save();c.translate(0,horizon)
 path(c,'M0 -87 Q52 -108 133 -47 Q182 -33 282 7 H0 M720 -67 Q647 -86 527 6 H720','#98c7ba')
 path(c,'M0 -40 Q72 -72 197 12 H0 M720 -91 Q665 -64 662 -37 Q613 -48 562 6 H720','#66acaa')
 rect(c,0,0,720,h*.36,grad(c,0,h*.25,'#83d6d5','#45baba','#468e9a'))
 for(let i=0;i<142;i++){
  const x=rand()*740,y=rand()*204
  dot(c,x,y,rand()*24,1+rand()*2,i%3?'#ffffff70':'#198caa54')
 }
 c.translate(76,42)
 path(c,'M-28 2 H32 L21 12 H-20Z','#b9573b','#ac5248',1.5)
 path(c,'M0 -43 L-25 -4 H0 M5 -32 L22 -4 H5','#fffef2','#fff6e4',3)
 c.restore()
 for (const x of [115,599]){
  rect(c,x,30,15,h*.66,'#c7845360');rect(c,x-7,30,13,h*.66,'#fff1ca')
 }
 for(const [x,y] of [[99,155],[147,185],[619,243]]){
  c.save();c.translate(x,y);path(c,'M-16 -3 Q-4 -3 0 5 Q3 -8 18 -11',null,'#578e99',3);c.restore()
 }
 c.restore()
 c.beginPath();c.roundRect(14,28,692,h*.67,168);c.strokeStyle='#e9a973';c.lineWidth=13;c.stroke()
 c.strokeStyle='#fff2c8';c.lineWidth=6;c.stroke()
 rect(c,0,h*.56,720,36,'#e59e67');rect(c,0,h*.56,720,14,'#ffdda0')
 for(const side of [-1,1]){
  c.save();c.translate(side<0?0:720,h*.60);c.scale(-side,1)
  for(let i=0;i<13;i++){
   const angle=rand()*1.6-.37
   c.save();c.rotate(angle)
   const len=55+rand()*100
   dot(c,0,-len*.52,12+rand()*12,len*.5,i%2?'#8bae65':'#528869','#54866a',2)
   path(c,'M0 -4 L0 -'+(len*.84),null,'#d4e59888',2)
   c.restore()
  }
  c.restore()
 }
 const image=c.getImageData(0,0,c.canvas.width,c.canvas.height),data=image.data
 for(let i=0;i<data.length;i+=4){
  const n=(rand()-.5)*11
  data[i]+=n;data[i+1]+=n;data[i+2]+=n
 }
 c.putImageData(image,0,0)
}
function cloth(c,h,y,pull){
 rect(c,0,y,720,h-y,grad(c,y,h-y,'#ecae72','#ffda92','#f7bd83'))
 rect(c,0,y-6,720,6,'#ae6944');rect(c,0,y,720,7,'#ffe1ad')
 const seed=rng(6)
 for(let i=0;i<76;i++)rect(c,seed()*720,y+seed()*(h-y),20+seed()*90,seed()*2.5,'#b777482d')
 c.save();c.translate(0,y+26+pull);c.scale(1,Math.min(.88,(h*.832-y-26)/283))
 const mat=new Path2D('M-48 3 Q280 -11 746 1 L798 268 Q393 305 -62 273Z')
 c.fillStyle='#b0573d65';c.translate(0,10);c.fill(mat);c.translate(0,-10)
 c.fillStyle='#fff0cb';c.fill(mat);c.clip(mat)
 for(let i=-2;i<=18;i++)path(c,'M'+i*44+' 0 l'+(i-8)*11+' 293',null,'#df715d3e',22)
 for(let i=0;i<=10;i++)rect(c,-30,31*i,820,15,'#df715d41')
 c.setLineDash([9,10]);path(c,'M-13 18 Q313 0 741 16 M-14 262 Q402 288 740 253',null,'#c95c56aa',3)
 c.restore()
}
function mound(c,hole){
 c.save()
 const d='M-93 0 Q-100 -16 -88 -26 Q-88 -42 -71 -44 Q-67 -58 -53 -54 Q-46 -67 -32 -62 Q-29 -67 -24 -67 '+
 'C-10 '+(-74+38*hole)+' -3 '+(-70+44*hole)+' 23 '+(-68+30*hole)+' Q35 -66 45 -58 Q61 -60 65 -49 Q80 -47 83 -34 Q95 -23 94 -6 Q90 26 -6 24 Q-86 22 -93 0'
 path(c,d,grad(c,-60,84,'#fffffa','#fffcef','#e1e0dc'),'#77647a',3.1)
 c.clip(new Path2D(d))
 const rand=rng(31)
 for(let i=0;i<64;i++){
  const x=rand()*191-94,y=-68+rand()*84
  dot(c,x,y,4+rand()*4,2.45,i%3?'#fffffb':'#fff4d3',i%2?'#dfcba889':'#bbc7ce75',1.5,rand()*2-1)
 }
 if(hole){
  c.globalAlpha=hole*.95
  path(c,'M-45 -66 Q-33 -23 3 -22 Q29 -20 41 -62 L19 -65 L-9 -75Z',grad(c,-58,44,'#967254','#ddc7a3','#f4e3ba'))
  path(c,'M-44 -54 Q-29 -19 -7 -22 Q10 -15 26 -33',null,'#c5ac8a',2.3)
 }
 c.restore()
}
function steam(c,t){
 for(let i=0;i<3;i++){
  c.save()
  const p=(t*.43+i*.33)%1
  c.translate((i-1)*35+8*Math.sin(t*3+i),-61-p*64);c.globalAlpha=.65*Math.sin(Math.PI*p)
  path(c,'M0 0 C-23 -24 23 -34 3 -57',null,'#fff9eb',5)
  c.restore()
 }
}
function porcelain(c,i){
 path(c,'M-43 71 L-41 87 Q0 100 41 87 L44 70Z','#d0e7e9',ink,4.2)
 path(c,'M-105 -2 Q-97 76 -20 82 Q87 90 105 -2 Q0 46 -105 -2Z',grad(c,-2,87,'#fffdf2','#fff8e7','#c7e4ed'),ink,4.1)
 path(c,'M-99 14 C-61 37 63 34 99 14',null,'#407da9',5)
 path(c,'M-93 23 C-40 43 44 42 93 23',null,'#80b6c6',2)
 for(let s of [-1,1]){
  c.save();c.scale(s,1)
  path(c,'M35 59 Q52 39 76 42 Q63 65 35 59','#5595af')
  path(c,'M43 56 Q58 47 68 45',null,'#fff6dc',2)
  dot(c,38,44,3,3,'#e7a750')
  c.restore()
 }
 dot(c,0,55,26,26,'#275f88','#faf6dd',3)
 c.fillStyle='#fffbea';c.textAlign='center';c.font='bold 39px Georgia,serif'
 c.fillText(i,0,68)
}
const ease=(a,b,x)=>{const p=Math.min(1,Math.max(0,(x-a)/(b-a)));return p*p*(3-2*p)}
const foodOutline='#8c4729'
function chicken(c){
 c.save();c.translate(-5,-24);c.rotate(.085);c.scale(.94,.94)
 path(c,'M19 -26 Q41 -41 47 -54 C38 -71 48 -82 60 -80 Q73 -80 74 -68 C94 -71 94 -45 82 -43 Q73 -39 66 -43 L39 -10Z',grad(c,-81,62,'#fffceb','#f9e6b4','#dfad79'),foodOutline,3.9)
 path(c,'M49 -54 Q56 -58 65 -47 M68 -68 Q64 -63 69 -61',null,'#d2a273',2.8)
 const d='M39 -44 Q60 -36 51 -15 C45 7 23 30 -15 33 Q-47 39 -65 17 C-82 -5 -74 -41 -52 -52 Q-28 -67 -3 -55 Q19 -42 39 -44Z'
 path(c,d,grad(c,-60,90,'#ffdd73','#ffa434','#e97f1e','#ad3c22'),foodOutline,4.5)
 c.save();c.clip(new Path2D(d))
 path(c,'M-71 -17 Q-44 18 -15 11 T46 -24 Q32 20 -2 24 T-64 16Z','#dc5e1c75')
 const rand=rng(712)
 for(let i=0;i<88;i++){
  let x=-71+rand()*132,y=-62+rand()*96
  const radius=rand()*2+.6
  dot(c,x,y,radius,radius*.7,i%3?'#a0341842':'#ffe7777a',null,1,-rand()*1.4)
 }
 path(c,'M-53 -21 Q-47 -39 -28 -39 M-20 -40 L-16 -39',null,'#fff4a3',6)
 path(c,'M-46 -8 Q-43 -16 -39 -17 M29 -34 Q38 -36 42 -30',null,'#ffde69',3.4)
 for(const [x,y,a] of [[-15,-19,.15],[-1,-23,-.7],[3,-9,-.45],[18,-17,-1.1],[-23,1,-1.2],[-30,-5,-.5],[-13,7,.3],[26,-26,.8]]){
  dot(c,x+1,y+2,4.2,1.9,'#bd5d23',null,1,a)
  dot(c,x,y,3.8,1.7,'#fff1bb',null,1,a)
 }
 c.restore();c.restore()
}
// A single freshly grated, naturally uneven wedge, with a short spatula smear.
// Tonal speckles stay locked to the food. There are no rings, coils or glitter.
function wasabi(c){
 c.save();c.translate(-3,-5);c.rotate(-.09)
 path(c,'M-72 4 Q-64 -4 -49 -6 L23 -13 Q51 -15 78 -8 L61 -5 L74 -1 Q44 2 40 7 Q2 19 -34 14 Q-65 12 -72 4Z','#b8c859','#879742',2.1)
 const d='M-63 1 Q-70 -9 -60 -17 Q-63 -29 -54 -30 Q-57 -40 -49 -44 Q-48 -50 -43 -48 Q-41 -59 -35 -57 Q-35 -62 -25 -61 Q-23 -70 -13 -67 Q-9 -75 -2 -70 Q8 -76 14 -69 Q21 -72 25 -66 Q35 -69 35 -62 Q47 -63 44 -54 Q57 -48 53 -42 Q62 -40 58 -33 Q66 -29 63 -23 Q69 -16 62 -12 Q66 -8 56 -4 Q43 7 20 9 Q-24 19 -63 1Z'
 path(c,d,grad(c,-72,85,'#e4f29a','#c2dc70','#a9c952','#829c3b'),'#667e38',3.6)
 c.save();c.clip(new Path2D(d))
 const rand=rng(832)
 for(let i=0;i<215;i++){
  const x=rand()*133-66,y=rand()*93-76,a=.42+rand()*.65
  const colors=['#fbffbcbb','#728e3f8c','#d9ea81d9','#fbffd889','#78a64790','#bed95aef']
  dot(c,x,y,rand()*3.3+.95,rand()*2.1+.64,colors[i%6],null,1,-a)
 }
 for(let i=0;i<8;i++){
  const x=-46+i*13,y=-22-21*Math.sin(i*.6)
  c.beginPath();c.moveTo(x,y);c.lineTo(x+8,y-12);c.strokeStyle=i%3?'#edf6a886':'#678e414c';c.lineWidth=i%3?3.7:3;c.stroke()
 }
 path(c,'M-51 -31 L-42 -45 L-39 -42 L-29 -55 M-25 -57 L-12 -62',null,'#f2ffc2',4.8)
 path(c,'M29 -5 L41 -14 M44 -20 L51 -26 M17 2 L30 -13',null,'#6b8b3b9c',3.4)
 c.restore()
 for(const [x,y,s] of [[-64,-8,6],[-68,4,3],[56,-16,5],[68,-12,3],[-41,6,5],[42,3,4]])dot(c,x,y,s,s*.78,'#c5de6c','#73923d',1.4,-.9)
 c.restore()
}
function grain(c,x,y,angle,light=0){
 dot(c,x,y,6.1,3.6,light?'#fffef6':'#faf3de',light?'#decaa7':'#cdb995',1.35,angle)
}
function openRice(c,row,hole,t){
 if(!row||t<=row.time){mound(c,hole);return}
 const age=t-row.time,k=ease(.02,row.rest ? .8 : .65,age)
 if(k<=0){mound(c,hole);return}
 // A horizontal cut opens in the existing notch. The food stays at full size
 // below it, occluded by two sliding banks of rice and the front lip.
 const aperture=93*k,low=8+19*k
 const bed=new Path2D('M-96 -8 Q-83 -47 -54 -47 Q3 -38 42 -49 Q80 -54 96 -4 Q63 32 -3 26 Q-85 28 -96 -8Z')
 c.save();c.clip(bed)
 rect(c,-100,-61,200,98,grad(c,-51,73,'#a78d6b','#ebdbb8','#fff9e2'))
 const rand=rng(73)
 for(let i=0;i<51;i++)grain(c,rand()*184-92,rand()*42-16,rand()*2,i%3)
 c.restore()
 c.save()
 const h=-32-ease(.0,.85,k)*99
 const window=new Path2D('M-'+aperture+' '+low+' L-'+(aperture+1)+' '+h+' L'+(aperture+5)+' '+h+' L'+aperture+' '+low+'Z')
 c.clip(window)
 dot(c,0,-1,76,17,'#7149244f')
 c.translate(0,8*(1-k))
 if(row.food==='wasabi')wasabi(c);else chicken(c)
 c.restore()
 for(const side of [-1,1]){
  c.save();c.scale(side,1)
  // Outer edges are stopped by the porcelain. The seam collapses outwards.
  const slot=aperture*.817
  const edge=new Path2D('M'+(slot-1)+' -126 H104 V21 H'+(slot-16)+' Q'+(slot-6)+' -6 '+(slot-9)+' -12 Q'+(slot-8)+' -23 '+(slot-2)+' -27 Q'+(slot+5)+' -38 '+(slot-3)+' -50Z')
  c.clip(edge)
  c.translate(-92*k,4*k)
  c.scale(1+.92*k,1-.48*k)
  mound(c,hole)
  c.restore()
 }
 // Several grains tumble down the two banks. Each finishes at a stable position.
 const rice=rng(43)
 for(let i=0;i<24;i++){
  const side=i%2?-1:1
  const q=rice(),v=rice(),p=ease(.03+v*.24,.66+q*.19,age)
  const x=side*((5+q*39)*(1-p)+(55+q*30)*p)
  const y=-32-v*12+(34+v*9)*p-12*Math.sin(p*Math.PI)
  if(k>.03)grain(c,x,y,side*(q*1.8-p*2),i%3)
 }
}
function riceLip(c,k){
 if(k<.01)return
 c.save();c.globalAlpha=k
 path(c,'M-89 13 Q-81 -2 -71 4 Q-66 -5 -55 4 Q-47 9 -35 6 Q-26 0 -17 10 Q-7 5 2 12 Q13 8 25 10 Q37 3 48 8 Q61 -1 71 5 Q81 0 89 12 Q20 34 -89 13','#fcf9e9','#d9c6a7',1.95)
 for(let i=0;i<17;i++)grain(c,i*9-72,11+5*Math.sin(i*.2)+3*Math.cos(i*1.2),Math.sin(i*2)*.68,1)
 c.restore()
}
function utensil(c,f){
 const [x,y]=f.hand,X=f.mx,Y=f.my,dx=X-x,dy=Y-y,dist=Math.max(1,Math.hypot(dx,dy))
 const a=Math.atan2(dy,dx)
 c.save();c.translate(x,y);c.rotate(a)
 // The center is behind the projected palm. Cuff, knuckles and handle share a hinge.
 for(const [w,col] of [[18,ink],[12,'#ffe1a3'],[5,'#cc6742']]){
  c.beginPath();c.moveTo(-33,0);c.lineTo(-14,0);c.moveTo(14,0);c.lineTo(Math.max(14,dist-16),0)
  c.lineWidth=w;c.strokeStyle=col;c.stroke()
 }
 dot(c,-30,0,5,5,'#f58950')
 c.restore()
 c.save();c.translate(X,Y);c.rotate(f.rot)
 const s=1-.22*f.atMouth
 c.scale(s,s)
 dot(c,0,-3,39,11,'#b2d5df',ink,3)
 if(f.load>.002){
  c.save()
  c.translate(0,-4);c.scale(Math.sqrt(f.load),f.load)
  path(c,'M-33 0 Q-37 -10 -24 -15 Q-26 -27 -10 -24 Q-1 -36 9 -28 Q23 -29 24 -20 Q36 -16 33 -4 Q28 7 -33 0','#fffbea','#ae9e89',2.4)
  for(let i=0;i<11;i++)dot(c,-21+i*17%43,-3-i*7%19,5,2.7,'#fff','#d8c8b3',1.1,i)
  c.restore()
 }
 path(c,'M-39 -3 Q-36 20 1 18 Q37 16 39 -3 Q-2 12 -39 -3',grad(c,0,15,'#fffbee','#a4d1e8'),ink,3)
 path(c,'M-27 7 Q-20 11 -3 12',null,'#6197b0',2)
 c.restore()
}
function text(c,raw,x,y,size,fill,outline,w=8,max=625){
 c.save();c.textAlign='center';c.textBaseline='middle'
 c.font='bold '+size+'px "Microsoft YaHei",sans-serif'
 if(w){c.lineWidth=w;c.strokeStyle=outline;c.strokeText(raw,x,y,max)}
 c.fillStyle=fill;c.fillText(raw,x,y,max);c.restore()
}
function plate(c){
 dot(c,5,80,103,19,'#89433e3d');dot(c,3,81,68,14,'#81413943')
 dot(c,0,-2,105,30,'#b5c8d0',ink,4)
}
// A generic invitation on the cleared table. No mock tally, visitor URL, winner or filled bowl.
function nextMeal(c,m,f,y){
 const z=f.ending,arrive=ease(.96,1.52,z)
 const depth=Math.min(168,m.h*.807-y-72),s=Math.min(.78,(depth-34)/143)
 c.save();c.translate(720*(1-arrive),y)
 const towel='M-22 9 Q240 -3 749 5 L786 265 Q370 278 -19 266Z'
 path(c,towel,'#4b8182','#315a68',3)
 c.save();c.clip(new Path2D(towel))
 for(let i=-1;i<9;i++)rect(c,100*i,0,50,296,'#c2f4d418')
 for(let i=0;i<8;i++)rect(c,-20,39*i,810,21,'#fffde617')
 c.setLineDash([13,9]);path(c,'M-7 19 Q250 6 749 19 M-4 249 Q370 268 740 246',null,'#dfeddc',2.7)
 c.restore()
 // Editorial directions only. The yellow bowl entry is at the upper right.
 path(c,'M69 1 H651 Q669 1 669 20 V48 Q669 66 651 66 H69 Q51 66 51 48 V20 Q51 1 69 1Z','#fff5df','#453e49',3.3)
 path(c,'M80 33 L105 12 L129 33 H122 V53 H88 V33 Z','#ed925e','#67432c',3)
 rect(c,101,36,9,17,'#fff9ea')
 text(c,'我的小屋',211,34,32,'#265659',null,0,148)
 path(c,'M300 43 L341 21 M324 19 L342 20 L340 38',null,'#295556',4)
 path(c,'M391 7 H629 Q658 7 658 33 Q658 59 629 59 H391 Q363 59 363 33 Q363 7 391 7Z','#ffdc62','#7d5326',2.5)
 for(const [x,y] of [[398,29],[405,24],[415,23],[425,29]])dot(c,x,y,9,8,'#fffdf3')
 path(c,'M389 30 L435 30 Q432 48 416 48 L407 48 Q392 46 389 30 Z','#f6fcff','#694331',2.7)
 path(c,'M394 37 Q410 40 431 37 M403 50 H421',null,'#5a808e',3)
 text(c,'三碗白饭',541,34,33,'#563715',null,0,183)
 for(const [i,x] of [150,360,570].entries()){
   c.save();c.translate(x,depth+5);c.scale(s,s)
   plate(c);mound(c,0);porcelain(c,String(i+1))
   c.restore()
 }
 c.restore()
}
export function paint(c,m,f){
 c.clearRect(0,0,721,m.h+1)
 const {t,u,b,ending}=f
 const bowls=m.bowls,top=bowls[0][1]-78
 const pull=(m.h-top+64)*ease(.03,.9,ending)
 f.tray=ending<.9?'meal':ending<.96?'clear':'invitation'
 f.guideVisible=ending>=.96&&m.episode===1&&!m.line&&!m.hearing
 cloth(c,m.h,top,pull)
 if(ending<.9)bowls.forEach(([x,y],i)=>{
  c.save();c.translate(x,y+pull)
  plate(c)
  const row=m.results.find(x=>x.bowl===i+1)||(m.remainder?.bowl===i+1?m.remainder:null)
  const hole=b===i+1?f.removed:row&&!row.rest?1:0
  openRice(c,row,hole,t)
  if(!row||t<=row.time+.8){
   c.globalAlpha=(1-ease(.01,.52,ending))*(row?1-ease(.03,.8,t-row.time):1)
   steam(c,t+i*.6)
  }
  c.restore()
 })
 utensil(c,f)
 if(ending<.9)bowls.forEach(([x,y],i)=>{
  c.save();c.translate(x,y+pull)
  if(i+1===b)riceLip(c,Math.max(ease(.3,.78,f.dip),.81*f.brush*(1-f.spread)))
  porcelain(c,String(i+1))
  c.restore()
 })
 if(f.guideVisible)nextMeal(c,m,f,top)
}
export function caption(c,m,f){
 const {t,ending}=f,elapsed=t-m.start
 const ep=m.episode===1,last=m.results.at(-1),age=last?t-last.time:-1
 f.copy='';f.copyY=m.h*.874;f.guide=''
 if(m.simulation&&m.episode){
  c.save();c.translate(53,Math.max(64,m.h*.082))
  path(c,'M-4 -16 Q-4 -21 2 -21 H107 Q113 -21 113 -15 V14 Q113 21 106 21 H3 Q-4 21 -4 14Z','#fff7e3e6','#a8765d',2)
  text(c,'动作模拟',54,0,23,'#775044',null,0);c.restore()
 }
 // Real subtitles and mail keep this band to themselves throughout a line.
 if(m.line||m.hearing||m.episode<1)return
 let copy='',size=38
 if(ep&&ending>=0&&f.guideVisible){
  f.guide='我的小屋 → 右上角黄色碗标「三碗白饭」'
  if(ending>=12.21){copy='回这条视频评论，告诉我哪碗别碰！';size=35}
  else if(ending>=9.85)copy='你们看得到，我看不到'
  else if(ending>=7.15)copy='投票截止后，再点同一处看结果'
  else if(ending>=4.35){copy='匿名投票选芥末藏哪碗，老大照结果放';size=34}
  else if(ending>=1.21){copy='下一顿，进我的小屋，点右上角的三碗白饭';size=32}
 }else if(ending<0&&ep&&m.results.length===2&&m.discloseAt!==null&&t>=m.discloseAt){
  copy='仅首局固定，第一口鸡腿、第二口芥末';size=34
 }else if(last&&age>=.39&&age<1.56){
  copy='①②③'[last.bowl-1]+'号碗　'+(last.food==='wasabi'?'芥末':'鸡腿')
 }else if(!last&&ep&&!m.opened){
  if(elapsed<2.55)copy='希希每顿一碗饭吃不够，想吃两碗'
  else if(elapsed<5.25){copy='老大做了《三碗白饭》，三碗挑两碗';size=36}
  else if(elapsed<7.90)copy='两碗各藏一只鸡腿，另一碗藏芥末'
 }
 f.copy=copy
 if(copy)text(c,copy,360,f.copyY,size,ending>=.96?'#204b53':'#593630','#fff9e5',10)
}
