// Installed ONLY in the existing renderer by its owner. Uses its pose, lens,
// expression setter, physics and RAF. No WebGL allocation or recording here.
import {Meal,swallow,firstRest,secondRest,disclosure,outro} from '../../android/app/assets/rice320/meal.js'
import {play,position,silence} from '../../android/app/assets/rice320/sound.js'
const check=v=>{if(!v)throw Error('MEAL_STOP')}
const nap=()=>new Promise(resolve=>setTimeout(resolve,19))
export function bindNative305({canvas,canvasWrap,rigKernel,bridge,canUse,canRestore,getExpression,express}){
 let live=null
 const valid=s=>!!s&&s===live&&canUse()&&canvas===rigKernel.engine.canvas&&
   canvas.isConnected&&canvas.parentElement===canvasWrap&&canvasWrap.clientWidth>0&&canvasWrap.clientHeight>0
 const revoke=()=>{void bridge.dinner305('NG').catch(()=>{})}
 function stop(s=live,notify=true){
  if(!s||live!==s)return
  live=null
  try{
   silence();s.sub?.remove();s.m?.dispose()
   Object.assign(rigKernel.engine,s.lens)
   if(s.face&&getExpression()===s.face&&canRestore())express(s.before)
  }finally{if(notify)revoke()}
 }
 function draw(pose,phys,opts){
  const s=live
  if(!s?.m)return false
  try{
   check(valid(s))
   s.m.frame(s.m.now(),{pose,phys,opts})
   return true
  }catch{stop(s);return false}
 }
 async function offer(){
  if(live||!canUse()||canvas!==rigKernel.engine.canvas||canvas.parentElement!==canvasWrap)return revoke()
  const {panX,panY,zoom}=rigKernel.engine
  const s=live={lens:{panX,panY,zoom},before:getExpression()}
  const act=async(kind,n)=>{
   check(valid(s));const reply=await bridge.dinner305(kind,n);check(valid(s));return reply
  }
  try{
   check(valid(s)&&await act('start')===true)
   const m=s.m=new Meal(rigKernel,null,canvasWrap,null,canvasWrap)
   for(const layer of m.layers)Object.assign(layer.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:2})
   const sub=s.sub=document.createElement('div')
   Object.assign(sub.style,{position:'absolute',left:'5%',width:'90%',bottom:'4%',textAlign:'center',pointerEvents:'none',
       fontSize:Math.max(12,Math.floor(canvasWrap.clientWidth*.043))+'px',lineHeight:'1.25',fontWeight:'bold',
       color:'#493126',textShadow:'0 0 3px white,0 1px 2px white,0 -1px 2px white',zIndex:3})
   canvasWrap.append(sub)
   m.origin=performance.now()
   m.begin(1)
   let env=null
   m.voice=()=>env?(env[Math.floor(position()*.03)]??0):null
   const drawn=async t=>{
    while(m.last<t){check(valid(s)&&m.now()<t+1.45);await nap()}
    check(valid(s))
   }
   for(let i=0;i<3;i++){
    const r=await act('speak')
    const length=await play(r.data,r.durationMs,()=>valid(s),true)
    check(valid(s))
    s.face=r.mood.toLowerCase()
    express(s.face)
    m.line=r.line;env=r.mouthEnvelope
    if(i)m.hasReply=true
    else m.opened=true
    const chars=Array.from(m.line)
    const perPage=2*Math.max(6,Math.floor(sub.clientWidth/parseFloat(sub.style.fontSize))-1)
    const pages=Math.ceil(chars.length/perPage)
    const at=performance.now()
    let ms
    do{
     ms=position()
     check(valid(s)&&ms>=0&&performance.now()-at<length+2500)
     const from=perPage*Math.min(pages-1,Math.floor(pages*ms/length))
     sub.textContent=chars.slice(from,from+perPage).join('')
     if(ms<length)await nap()
    }while(ms<length)
    silence();env=null
    await drawn(m.now()+.24)
    sub.textContent='';m.line=''
    const picked=await act('played',Math.ceil(ms))
    if(i===2){check(picked===true);break}
    const t=m.now()
    m.choose(picked,t)
    await drawn(t+swallow)
    const fact=await act('dig')
    const shown=m.now()
    m.reveal(fact,shown)
    await drawn(shown+(i===0?firstRest:secondRest))
   }
   m.discloseAt=m.now()
   await drawn(m.discloseAt+disclosure)
   check(m.finish(m.now()))
   await drawn(m.end+outro)
  }finally{stop(s)}
 }
 bridge.onDinner305(()=>{void offer().catch(()=>{})})
 bridge.onDinnerStop305(()=>stop(live,false))
 const leave=()=>stop()
 canvas.addEventListener('webglcontextlost',leave)
 window.addEventListener('pagehide',leave)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)leave()})
 return {draw,stop:leave,active:()=>!!live}
}
