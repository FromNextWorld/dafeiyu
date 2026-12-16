'use strict'
// Imported by the original Electron owner only. No listener, process, desktop capture,
// config change, fallback, credential lookup, account selector or memory writer.
const {randomUUID,createHash}=require('node:crypto')
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
const valid=(x)=>{if(!x)throw Error('MEAL_NOT_AVAILABLE')}
const source='DSH_COSYVOICE'
const ownsGrant=s=>s.g?.owner===s.life&&s.g?.contents===s.w&&s.g?.takeId===s.takeId
const checks=g=>g?.draftOnly===true && g.noDailyWrites===true && g.sameMind===true && g.approved===true &&
 g.source===source && g.current?.()===true && g.episode===1 && g.signal && !g.signal.aborted &&
 typeof g.send==='function' && typeof g.ng==='function'
module.exports=function owner305({getLife,getContents,available}){
 let seat=null
 function enabled(){
  const life=getLife()
  return !seat && available() && !!life && typeof life.openMealDraft305==='function' &&
    life.mealDraftAuthorized?.(1,source)===true
 }
 async function close(s=seat){
  if(!s||seat!==s||s.closing)return
  s.closing=true
  try{
   try{
    if(s.stop){
     clearTimeout(s.timer)
     s.g?.signal?.removeEventListener('abort',s.stop)
     s.w.removeListener('destroyed',s.stop)
     s.w.removeListener('did-start-navigation',s.stop)
     if(!s.w.isDestroyed())s.w.send('meal305:stop')
    }
   }finally{if(ownsGrant(s))await s.g.ng?.()}
  }finally{if(seat===s)seat=null}
 }
 function live(s){
  valid(s&&seat===s&&!s.closing&&s.w===getContents()&&!s.w.isDestroyed()&&available()&&
   s.life===getLife()&&s.life.mealDraftAuthorized?.(1,source)===true&&ownsGrant(s)&&checks(s.g))
 }
 async function open(){
  valid(enabled())
  const s=seat={life:getLife(),w:getContents(),phase:'start',n:1,takeId:randomUUID()}
  try{
   // The existing owner must independently hold the grant. This patch cannot issue it.
   s.g=await s.life.openMealDraft305({contents:s.w,source,episode:1,draftOnly:true,takeId:s.takeId})
   if(seat!==s||s.closing){if(ownsGrant(s))await s.g.ng?.();return}
   live(s)
   s.stop=()=>{void close(s).catch(()=>{})}
   s.g.signal.addEventListener('abort',s.stop,{once:true})
   s.w.once('destroyed',s.stop);s.w.once('did-start-navigation',s.stop)
   s.w.send('meal305:offer')
   s.timer=setTimeout(s.stop,15*60*1000)
  }catch(e){await close(s);throw e}
 }
 async function invoke(kind,playedMs){
  const s=seat
  if(kind==='NG')return close(s)
  try{
   live(s);valid(!s.busy&&s.phase===kind)
   s.busy=true
   const send=async(path,body=null)=>{
    live(s)
    const reply=await s.g.send(path,body)
    live(s);return reply
   }
   const step=async(i,extras={})=>{
    const req={runId:s.hello.runId,epoch:s.hello.epoch,takeId:s.takeId,requestId:randomUUID(),step:i,...extras}
    const res=await send(i?'/take/step':'/take/start',req)
    valid(res.ok===true&&res.source===source&&['runId','epoch','takeId','requestId','step'].every(k=>res[k]===req[k]))
    return res
   }
   if(kind==='start'){
    valid(await send('bind')===source)
    s.hello=await send('hello')
    valid(!s.hello.statusOnly&&s.hello.source===source)
    const box=await send('/take/mailbox')
    valid(box.episode===1&&box.empty&&box.items.length===0)
    const r=await step(0,{episode:1,candidates:[],directorTrial:true})
    valid(r.state==='DRAFT'&&r.flow==='spoken-before-choice.v3')
    s.phase='speak';return true
   }
   if(kind==='speak'){
    const r=await step(s.n),a=r.provenance
    valid(r.action===(s.n===1?'OPENING':'RESPOND')&&r.afterBowl===(s.bowl??null)&&r.bowlId===undefined&&r.filling===undefined&&r.state===(s.n===5?'READY':'DRAFT')&&
     Number.isInteger(r.durationMs)&&r.durationMs>=100&&r.durationMs<=30000&&
     Array.isArray(r.mouthEnvelope)&&Math.abs(r.durationMs*.03-r.mouthEnvelope.length)<=1&&
     r.mouthEnvelope.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&
     ['HAPPY','CURIOUS','DISLIKE','SURPRISED','CALM','SLEEPY'].includes(r.mood)&&
     a.simulation===false&&typeof s.g?.verifyVoice==='function'&&s.g.verifyVoice(a.voiceSHA256)===true&&
     a.proof?.matched===true&&a.proof?.toolEvents===0&&a.proof?.reason==='completed'&&a.proof?.exit===0&&a.engine==='external/text'&&a.provider==='external_tts'&&
     /^[0-9a-f]{48}$/.test(r.audioId)&&r.fps===30&&typeof r.line==='string'&&hash(r.line)===a.textSHA256)
    const data=await send('/take/audio/'+r.audioId)
    valid(typeof data==='string'&&data.length<=7700000&&hash(Buffer.from(data,'base64'))===a.wavSHA256)
    s.min=r.durationMs;s.at=performance.now()
    s.ack={step:s.n,audioId:r.audioId,textSHA256:a.textSHA256,wavSHA256:a.wavSHA256}
    s.phase='played'
    return {line:r.line,mood:r.mood,data,durationMs:r.durationMs,mouthEnvelope:r.mouthEnvelope}
   }
   if(kind==='played'){
    valid(Number.isInteger(playedMs)&&playedMs>=s.min&&playedMs<=120000&&performance.now()-s.at>=s.min)
    if(s.n===5){s.phase='end';return true}
    const r=await step(s.n,{phase:'choose',played:{...s.ack,completed:true,playedMs}})
    valid(r.action==='CHOOSE'&&r.state==='DRAFT'&&r.advice===undefined&&r.remaining===undefined&&[1,2,3].includes(r.bowlId)&&r.bowlId!==s.bowl&&!r.filling&&!r.line)
    s.phase='dig';s.bowl=r.bowlId;s.started=performance.now()
    return r.bowlId
   }
   valid(kind==='dig'&&performance.now()-s.started>=3330)
   const r=await step(s.n+1,{bowlId:s.bowl,dug:true})
   valid(r.action==='REVEAL'&&r.bowlId===s.bowl&&r.state==='DRAFT'&&(s.n===1?!r.remaining:!!r.remaining))
   s.n+=2;s.phase='speak'
   return {bowlId:r.bowlId,filling:r.filling,remaining:r.remaining}
  }catch(e){await close(s);throw e}
  finally{if(s)s.busy=false}
 }
 return {enabled,open,invoke,close}
}
