import {present,clearWall} from './mail.js'
import {play,position,silence} from './sound.js'
import {foley} from './foley.js'
import {swallow,firstRest,secondRest,disclosure,outro} from './meal.js'
export function studio(meal,token){
const host=meal.root,el=id=>host.querySelector('#'+id),fx=foley()
const port=window.DinnerPort
const RiceNative=port?Object.fromEntries(['pick','ready','close','send','localReplay','hasPipe','source','position','play','stop'].map(name=>[name,(...args)=>port[name](token,...args)])):null
if(RiceNative)window.RiceNative=RiceNative
const cue=(name)=>fx.play(name)
meal.emit=cue
let episode=0,options=[],displayed=[]
function consult(){
 if(!options.length||!live||!window.RiceNative?.pick)return {}
 const items=options.filter(x=>!seen.has(x.bowlId)).map(({platform,account,index})=>({platform,account,index}))
 const pick=RiceNative.pick(JSON.stringify({items}))
 return pick<0?{}:{pick}
}
function inbox(box){
 episode=present(box,originLabel());displayed=box.items
 options=live&&box.items.every(x=>x.account&&x.platform)?box.items:[]
 el('mail').hidden=box.empty
 el('tray').querySelector('small').textContent='第 '+episode+' 集 · '+originLabel()
 el('serve').textContent=episode===1?'端上三碗饭':'看完纸条，开吃'
}
const check=x=>{if(!x)throw Error()}
const uuid=()=>crypto.randomUUID()
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(x)
const wait=ms=>new Promise(ok=>setTimeout(ok,ms))
let archived=null,played=0,playback=[],reviewId=null,live=false
function originLabel(){return archived?'本机演示 · 合成音':live?'真声 · 独立试拍':'虚构 · 模拟音'}
async function hash(bytes){
 return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,'0')).join('')
}
async function audioFor(r){
 if(archived){
        const bytes=r.pcm
  let s=''
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(s)
 }
 const data=await wire('/take/audio/'+r.audioId,null)
 if(data?.ok===false)throw Object.assign(Error(),{denied:true,code:data.code})
 if(hello){
  const a=r.provenance
  check((live?a.simulation===false&&a.engine==='external/text'&&a.provider==='external_tts':
   a.simulation===true&&a.engine==='SIM_PROCESS'&&a.provider==='SIM_TONE')&&
   ['ttsMs','pcmMs','envelopeMs','modelMs','pipelineMs'].every(k=>Number.isFinite(r.timingsMs[k])&&r.timingsMs[k]>=0))
  check(await hash(new TextEncoder().encode(r.line))===a.textSHA256&&
   await hash(Uint8Array.from(atob(data),s=>s.charCodeAt(0)))===a.wavSHA256)
 }
 return data
}

let wire=null,hello=null,closed=false,serial=0,mode,tid,step=0,digest,commitId,seen,pages=[],index=0,env
let pending=new Map(),chunks=new Map()
window.riceChunk=(key,chunk,last)=>{
 if(!pending.has(key)||closed)return
 const full=(chunks.get(key)||'')+chunk
 if(last){chunks.delete(key);window.riceResponse(key,full)}
 else chunks.set(key,full)
}
window.riceResponse=(key,data)=>{const resolve=pending.get(key);if(resolve)resolve(data)}
function bridge(path,body){
 const key=uuid()
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{chunks.delete(key);pending.delete(key);reject(Error())},path==='/take/step'?176000:15000)
  pending.set(key,r=>{clearTimeout(timer);pending.delete(key);try{resolve(JSON.parse(r))}catch{reject(Error())}})
  RiceNative.send(key,JSON.stringify({path,body}))
 })
}
function valid(k){return !closed&&k===serial}

async function until(deadline,k){
 while(meal.now()<deadline){await wait(27);check(valid(k)&&meal.live)}
 check(valid(k)&&meal.live)
}
function stop(){
 meal.effects=[];meal.end=null;meal.discloseAt=null
 serial++;playback=[];reviewId=null;env=null;silence();fx.stop()
 chunks.clear();for(const cancel of pending.values())cancel('null')
 el('ask').close();blank()
}
function state(v){
 mode=v;el('bar').hidden=['run','idle','replay'].includes(v)
 el('state').textContent=({idle:'试拍',run:'试拍中',ready:'待杀青',review:'核对中',preview:'仅预演',replay:'只读回放',busy:'处理中',unknown:'未决',done:'已杀青',error:'已停拍'})[v]
 el('go').disabled=!['idle','unknown','ready','done'].includes(v)
 el('go').textContent=v==='ready'?'杀青入账':v==='unknown'?'查回执':v==='done'?'查回执':'开吃'
 el('ng').disabled=!['ready','run','review','preview','replay'].includes(v)
}
function show(i){
 index=i;el('line').textContent=pages[i]
 el('page').textContent=pages.length>1?(i+1)+'/'+pages.length:''
}

function blank(){
 pages=[];meal.line='';meal.hearing=false;el('heard').textContent=el('line').textContent=el('page').textContent=''
}
function note(text){
 meal.line=text
 const line=el('line'),chars=Array.from(text)
 pages=[]
 for(let a=0;a<chars.length;){
  let b=a,last=0
  while(b<chars.length){
   line.textContent=chars.slice(a,b+1).join('')
   if(line.scrollHeight>line.clientHeight+1||line.scrollWidth>line.clientWidth+1)break
   if('。！？；，、…'.includes(chars[b]))last=b+1
   b++
  }
  check(b>a)
  if(b<chars.length&&last>a+(b-a)*.35)b=last
  pages.push(chars.slice(a,b).join(''));a=b
 }
 show(0)
}
el('line').onclick=()=>{if(!env&&pages.length>1)show((index+1)%pages.length)}

function clear(){
 stop();played=0;tid=null;step=0;seen=new Map();digest=commitId=null
 meal.begin(0,meal.now());el('legend').textContent=''
 el('stage').hidden=true;el('tray').hidden=false;el('serve').disabled=false
 state('idle')
}
async function call(op,n,extra={},k=serial){
 const {runId,epoch,source}=hello
 const base={runId,epoch,step:n,takeId:tid,requestId:uuid()}
 const r=await wire('/take/'+op,{...base,...extra})
 if(valid(k)&&r?.ok===false)throw Object.assign(Error(),{denied:true,code:r.code,phase:r.phase,elapsed:r.elapsedMs,reason:r.reason})
 check(valid(k)&&r.ok===true&&r.source===source&&Object.keys(base).every(x=>base[x]===r[x]))
 return r
}
async function speak(r,k){
 check(typeof r.line==='string'&&r.line.length>0&&r.line.length<=4096&&id(r.audioId)&&r.fps===30)
 check(Number.isInteger(r.durationMs)&&r.durationMs>0&&r.durationMs<=30000&&Array.isArray(r.mouthEnvelope)&&
 Math.abs(r.durationMs*.03-r.mouthEnvelope.length)<=1&&r.mouthEnvelope.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
 const data=await audioFor(r)
 check(valid(k))
 const total=await play(data,r.durationMs,()=>valid(k),!!hello)
 check(valid(k))
 // Only display original text, mood and mouth after verified playback begins.
 if(r.mood)meal.mood=r.mood
 if(r.action==='RESPOND')meal.hasReply=true
 if(r.action==='OPENING')meal.opened=true
 note(r.line)
 env=r.mouthEnvelope
 const t=performance.now()
 let elapsed=0
 while(true){
  check(valid(k)&&performance.now()-t<r.durationMs+2500)
  const ms=position();check(ms>=0)
  const i=Math.min(pages.length-1,Math.floor(ms*pages.length/r.durationMs))
  if(i!==index)show(i)
  if(ms>=total){elapsed=Math.ceil(ms);break}
  await wait(24)
 }
 silence();env=null
 const n=meal.frames
 while(meal.frames===n){check(valid(k)&&performance.now()-t<total+3000);await wait(24)}
 check(valid(k))
 if(wire){
  check(elapsed>=r.durationMs&&r.step===played*2+1)
  playback.push({step:r.step,audioId:r.audioId,textSHA256:r.provenance.textSHA256,
   wavSHA256:r.provenance.wavSHA256,playedMs:elapsed,completed:true})
 }
 played++
}

// One message or one choice per request. No result is supplied by the client.
// The old read-only archive remains on its own path and has no live entry points.
function heard(r){
 if(r.advice){
  const comment=displayed.find(x=>x.index===r.advice)
  check(episode>1&&comment&&(comment.direction==='avoid'?r.bowlId!==comment.bowlId:r.bowlId===comment.bowlId))
  meal.hearing=true
  el('heard').textContent=comment.nickname+'　'+comment.commentQuote
 }
}
async function line(r,k){
 await speak(r,k)
 await wait(240);check(valid(k));blank()
}
async function take(){
 const k=serial;tid=uuid();step=0;state('run')
 try{
  await fx.init();check(valid(k))
  meal.begin(episode,meal.now(),!!wire&&!live)
  meal.voice=()=>{const ms=position();return env&&ms>=0?(env[Math.floor(ms*.03)]??0):null}
  if(wire){
   const r=await call('start',0,{directorTrial:true,episode,candidates:[]})
   check(r.flow==='spoken-before-choice.v3'&&r.state==='DRAFT'&&JSON.stringify(r.bowls)==='[{"bowlId":1},{"bowlId":2},{"bowlId":3}]'&&r.filling===undefined)
  }
  check(!!wire!==!!archived)
  for(const n of [1,3]){
   const speech=wire?await call('step',n):archived[(n-1)/2]
   check(valid(k))
   if(wire)check(speech.action===(n===1?'OPENING':'RESPOND')&&speech.state==='DRAFT'&&
     speech.afterBowl===(meal.results.at(-1)?.bowl??null)&&speech.bowlId===undefined&&speech.filling===undefined)
   step=n
   await line(speech,k)
   // Only now may a pick and a new model choice be requested.
   const r=wire?await call('step',n,{phase:'choose',played:playback.at(-1),...consult()}):speech
   check(valid(k))
   const bowl=r.bowlId
   check([1,2,3].includes(bowl)&&!seen.has(bowl)&&(archived||(r.action==='CHOOSE'&&r.state==='DRAFT'&&
     r.filling===undefined&&r.remaining===undefined&&r.line===undefined&&r.audioId===undefined)))
   if(wire)heard(r)
   const start=meal.now()
   meal.choose(bowl,start)
   while(meal.last<start+swallow){await wait(19);check(valid(k)&&meal.live&&meal.now()-start<swallow+1.5)}
   check(valid(k));blank()
   const a=wire?await call('step',n+1,{bowlId:bowl,dug:true}):savedResult(n,bowl)
   check(valid(k)&&a.action==='REVEAL'&&a.bowlId===bowl&&a.state==='DRAFT')
   const at=meal.now()
   meal.reveal(a,at);seen.set(bowl,a.filling);step=n+1
   if(step===4&&wire)check(a.outcome===([...seen.values()].includes('wasabi')?'lose_wasabi':'win_double_chicken'))
   // The clock alone cannot prove a reveal was drawn.
   await until(at+(step===4?secondRest:firstRest),k)
   while(meal.last<at+.81){await wait(24);check(valid(k)&&meal.live&&meal.now()<at+5)}
  }
  const r=wire?await call('step',5):archived[2]
  check(valid(k)&&(archived||(r.action==='RESPOND'&&r.state==='READY'&&r.afterBowl===meal.results[1].bowl&&
    r.bowlId===undefined&&r.filling===undefined&&/^[a-f0-9]{64}$/.test(r.draftDigest))))
  step=5;digest=r?.draftDigest
  await line(r,k)
  check(played===3)
  if(wire&&episode===1){
   meal.discloseAt=meal.now()
   await until(meal.discloseAt+disclosure,k)
   check(meal.finish(meal.now()))
   await until(meal.end+outro,k)
  }
  state(wire?'ready':'replay')
  if(archived)el('bar').hidden=false
 }catch(e){if(k===serial)fail(e)}
}
// The read-only old recording is gated separately. Never infer a new trial result from it.
function savedResult(n,bowl){
 check(archived&&!wire&&archived[(n-1)/2].bowlId===bowl)
 return {action:'REVEAL',state:'DRAFT',bowlId:bowl,filling:archived[(n-1)/2].result,
  remaining:n===3?{bowlId:6-archived[0].bowlId-bowl,filling:'chicken_leg'}:undefined}
}
function fail(e){
 stop();played=0;digest=null;seen?.clear()
 if(['STALE_MAILBOX','WITHDRAWN','MAILBOX_REQUIRED'].includes(e?.code)&&!commitId){refreshBox().catch(shutdown);return}
 el('mail').hidden=el('tray').hidden=true;el('stage').hidden=false
 state('error')
 const reason=({ACTION_SPEECH_CONFLICT:'说的碗号和选择不一致。',ACTION_INVALID:'这次选择无效。',MODEL_TIMEOUT:'台词生成超时。',VOICE_TIMEOUT:'语音超时。',PROVIDER_TIMEOUT:'服务超时。'})[e?.code]
 const part=({model:'台词',action:'选碗',voice:'语音',pcm:'音轨',envelope:'口型',bridge:'连接',pipeline:'生成'})[e?.phase]
 const detail=part&&Number.isFinite(e?.elapsed)?part+' '+(e.elapsed/1000).toFixed(1)+' 秒 · 已停':'没有自动重试'

 note(reason||'状态失效，请收起后重新授权。');el('legend').textContent=detail
 if(hello&&tid)call('revoke',step).catch(()=>{})
}
async function ng(){
 stop();const k=serial;state('busy')
 try{
  if(wire)check((await call('ng',step)).state==='NG')
  if(valid(k))await refreshBox()
 }catch{if(serial===k)fail()}
}
async function review(){
 const k=serial
 try{
  check(wire&&mode==='ready'&&!commitId&&played===3&&playback.length===3)
  if(!reviewId){
   state('review')
   const r=await call('status',5,{reviewDigest:digest,playback})
   check(valid(k)&&r.state==='READY'&&r.draftDigest===digest&&/^[a-f0-9]{48}$/.test(r.reviewId))
   reviewId=r.reviewId;state('ready')
  }
  el('notice').textContent=live&&hello.notebook?'确认后也记到手机小本本':'不写手机小本本'
  el('target').textContent=live?'真声 · 独立待合入账本':'虚构 · 仅写模拟库'
  el('digest').textContent=digest;el('ask').showModal()
 }catch(e){if(k===serial)fail(e)}
}
async function receipt(confirm){
 const k=serial
 if(confirm){check(mode==='ready'&&!commitId&&played===3&&playback.length===3&&reviewId&&wire);commitId=uuid()}
 else check((mode==='unknown'||mode==='done')&&commitId)
 state('busy')
 try{
  const r=await call(confirm?'commit':'status',5,confirm?{commitId,reviewId,draftDigest:digest,ownerConfirmed:true,confirmedDigest:digest}:{commitId})
  check(r.state==='COMMITTED'&&r.commitId===commitId&&r.draftDigest===digest)
  state('done');el('legend').textContent=live?(r.bookSaved?'小本本已记':hello.notebook?'未记 · 可查回执':'仅电脑账本'):'仅模拟库'
 }catch(e){if(serial===k){if(confirm&&e?.denied)return fail(e);state('unknown');el('legend').textContent='仅查单 · 不重发'}}
}

const hidden=()=>{if(document.hidden)shutdown()}
function dispose(){
 if(closed)return
 closed=true;clearWall();stop();fx.dispose()
 removeEventListener('pagehide',shutdown)
 document.removeEventListener('visibilitychange',hidden)
 meal.engine.canvas.removeEventListener('webglcontextlost',shutdown)
 delete window.riceStop;delete window.riceChunk;delete window.riceResponse
 if(window.RiceNative===RiceNative)delete window.RiceNative
}
function shutdown(){
 if(closed)return
 const finish=()=>RiceNative?RiceNative.close():window.seat305.leave()
 if(wire&&tid&&!commitId)wire('/take/revoke',{runId:hello.runId,epoch:hello.epoch,takeId:tid,requestId:uuid(),step}).catch(()=>{})
 dispose();finish()
}
window.riceStop=shutdown
addEventListener('pagehide',shutdown)
document.addEventListener('visibilitychange',hidden)
meal.engine.canvas.addEventListener('webglcontextlost',shutdown)
meal.fault=shutdown
el('leave').onclick=el('close').onclick=el('return').onclick=shutdown
async function refreshBox(){
 if(closed)return
 state('busy');clearWall()
 const box=wire?await wire('/take/mailbox',null):null
 if(closed)return
 clear()
 if(wire)inbox(box)
 else{
  el('mail').hidden=true;el('tray').querySelector('small').textContent=originLabel()
  el('serve').textContent='开始模拟试拍'
 }
}
el('serve').onclick=()=>{
 if(closed||mode!=='idle'||(!episode&&!archived)||el('serve').disabled)return
 clearWall();el('mail').hidden=el('tray').hidden=true;el('stage').hidden=false
 take()
}
el('fold').onclick=()=>{el('bar').hidden=true}
el('stage').onclick=e=>{if(e.target===el('stage'))el('bar').hidden=!el('bar').hidden}
el('ng').onclick=ng
el('go').onclick=()=>{
 if(mode==='idle')take()
 else if(mode==='ready')review()
 else if(mode==='unknown'||mode==='done')receipt(false)
}
el('no').onclick=()=>el('ask').close()
el('yes').onclick=()=>{
 if(!el('ask').open||mode!=='ready'||el('digest').textContent!==digest||!wire||!reviewId)return
 el('ask').close();receipt(true)
}
async function init(){
 if(window.RiceNative?.hasPipe())wire=bridge
 else if(!window.RiceNative&&window.riceWire)wire=window.riceWire
 if(!wire){
  check(!window.RiceNative||RiceNative.localReplay());archived=(await import('./record.js')).archived
 }else{
  hello=await wire('hello',null)
  if(window.RiceNative)check(RiceNative.source()===hello.source)
  live=hello.source==='DSH_COSYVOICE'
  check(id(hello.runId)&&Number.isSafeInteger(hello.epoch)&&!hello.statusOnly&&['DSH_COSYVOICE','FIXTURE_ONLY'].includes(hello.source)&&Number.isSafeInteger(hello.expiresAtMs))
 }

 if(closed)return
 await refreshBox()
 if(!closed)RiceNative?.ready()
}
meal.begin(0);meal.animate()
init().catch(shutdown)
return dispose
}
