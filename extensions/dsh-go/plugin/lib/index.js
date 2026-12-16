import {randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {exchange,hex,home} from './wire.js'
export const name='local-fish326a'
const provider='fish326a-offline',model='fixed-echo'
const question='今天海水是什么颜色？'
const answer='海水是蓝色的。'
const trace=()=>{}
const adapter={
 providerInfo:()=>({id:provider,name:'326A 离线回声'}),
 providerRetryPolicy(){},imageRequestPricing(){},
 async listModels(){return [{provider,id:model,name:'固定测试回复'}]},
 async resolveModel(p,m){if(p!==provider||m!==model)throw Error('fixture only');return {provider,id:model,name:'固定测试回复'}},
 async prepareCall(p,m){return {model:await this.resolveModel(p,m),stream:o=>this.stream(o)}},
 async *stream(options){
  const text=JSON.stringify(options.messages.filter(m=>m.role==='user'&&JSON.stringify(m).includes(question)).at(-1)??{})
  trace('adapter-context',options.purpose||'unset',options.messages.map(m=>[m.role,JSON.stringify(m).includes(question)]))
  trace('adapter',text.includes('慢测')?'slow':'normal')
  if(text.includes('慢测')){
   try{await wait(6000,null,{signal:options.signal})}catch(e){trace('adapter-aborted');throw e}
  }
  const reply=text.includes(question)?answer:'离线测试只接收固定问题。'
  yield {type:'block-start',index:0,blockType:'text'}
  yield {type:'text-delta',index:0,text:reply}
  yield {type:'block-end',index:0,block:{type:'text',text:reply}}
  yield {type:'usage',usage:{inputTokens:1,outputTokens:1}}
  yield {type:'finish',reason:{kind:'stop'}}
 }
}
export function apply(ctx){
 ctx.inject(['dshGo'],c=>{
  c.inject(['llm','agents'],r=>r.llm.registerAdapter([provider],adapter))
  let link,opening=false,disposed=false
  async function end(){
   const old=link;link=null
   if(!old)return
   clearInterval(old.timer)
   old.abort.abort()
   if(old.job)old.handle.agent.cancel({kind:'user'})
   await old.handle.dispose()
   trace('closed')
  }
  c.effect(()=>()=>{disposed=true;return end()})
  c.on('session/event',(session,e)=>{
   const s=link
   if(!s||s.handle.agent.id!==session.id||!s.job)return
   if(e.type==='user/message'){
    if(e.data.id!==s.job.mid)return
    s.job.admitted=true
    trace('user/message',session.id,!!s.job.admitted)
   }
   if(e.type==='assistant/message'&&s.job.admitted&&!s.job.cancelled){
    const text=e.data.message.content.filter(x=>x.type==='text').map(x=>x.text).join('')
    trace('assistant/message',session.id,text===answer)
    if(text===answer)s.job.reply='reply:'+Buffer.from(text,'utf8').toString('base64url')
   }
  })
  async function submit(s,id,slow,prompt){
   const agent=s.handle.agent
   if(s.job||agent.status!=='idle'||agent.model.current()?.provider!==provider||agent.model.current()?.model!==model)throw Error('unavailable')
   const job=s.job={id,mid:randomUUID(),cancelled:false}
   try{
    const input=Object.freeze({role:'user',id:job.mid,content:Object.freeze([Object.freeze({type:'text',text:(slow?'慢测 ':'')+prompt})]),source:Object.freeze({kind:'user'})})
    agent.followup(input)
    await agent.whenIdle()
    if(s!==link)return
    const tag=job.cancelled?'cancelled':job.reply||'failed'
    trace('settle',tag)
    await exchange(tag,s.alias,id,s.abort.signal)
   }finally{if(s.job===job)s.job=null}
  }
  async function poll(s){
   if(s!==link||s.polling)return
   if(Date.now()>s.until)return end()
   s.polling=true
   try{
    const result=await exchange('poll',s.alias,'-',s.abort.signal)
    if(s!==link)return
    const [head,body]=result.split(':')
    const [kind,id]=head.split('-')
    if(kind==='stop'&&!s.job){
     s.seen.add(id)
     await exchange('cancelled',s.alias,id,s.abort.signal)
     trace('cancel-before-send')
     return
    }
    if(kind==='stop'&&s.job?.id===id&&!s.job.cancelled){
     s.job.cancelled=true
     trace('cancel-request')
     s.handle.agent.cancel({kind:'user'})
    }
    if((kind==='question'||kind==='slow')&&!s.job&&!s.seen.has(id)){
     const prompt=Buffer.from(body,'base64url').toString('utf8')
     if(prompt!==question)return
     trace('query-decoded',prompt)
     s.seen.add(id)
     submit(s,id,kind==='slow',prompt).catch(e=>trace('submit-error',e.message.slice(0,140)))
    }
   }catch{if(s===link)trace('peer-unavailable')}
   finally{s.polling=false}
  }
  async function bind(scope,signal){
   if(opening)return {toast:'正在连接'}
   opening=true
   let handle
   try{
    await end()
    const alias=hex(8)
    if(await exchange('bind',alias,'-',signal)!=='ok')return {toast:'请让鱼端保持前台'}
    const cwd=join(home,'fish326a','empty')
    mkdirSync(cwd,{recursive:true})
    handle=await c.get('agents').create({sessionId:randomUUID(),meta:{cwd},agentOptions:{provider,model}})
    signal.throwIfAborted()
    if(disposed)throw Error('disposed')
    const s=link={alias,scope:scope.sessionId,abort:new AbortController(),handle,seen:new Set(),until:Date.now()+120000}
    s.timer=setInterval(()=>poll(s).catch(()=>{}),500);s.timer.unref?.()
    trace('bound',handle.agent.id)
    return {toast:'离线问答已连接，两分钟有效'}
   }catch(e){if(handle)await handle.dispose();trace('bind-error',e.message.slice(0,160));return {toast:'连接失败，请重新配对'}}
   finally{opening=false}
  }
  function action(mode){return scope=>{
   if(!scope.sessionId)return {toast:'请从空白对话打开'}
   if(mode==='draft')return {insert:question,toast:'仅填入草稿'}
   if(mode==='close'){if(link?.scope!==scope.sessionId)return {toast:'未绑定该面板'};return end().then(()=>({toast:'已结束'}))}
   return {pending:{label:'联动中',timeoutMs:9000},result:async signal=>{
    if(mode==='bind')return bind(scope,signal)
    const s=link
    if(!s||s.scope!==scope.sessionId)return {toast:'请先绑定此面板'}
    try{
     const result=await exchange(mode,s.alias,'-',AbortSignal.any([signal,s.abort.signal]))
     signal.throwIfAborted()
     if(s!==link||result!=='ok')return {toast:result==='paused'?'鱼端在后台，动作已丢弃':'未执行'}
     return {toast:'鱼端已伸手 · 签名通过'}
    }catch(e){if(signal.aborted)throw e;return {toast:'连接已失效，请重新配对'}}
   }}
  }}
  const items=[['bind','连接'],['tap','伸手'],['delay','延时伸手'],['draft','填草稿'],['close','结束']]
  c.dshGo.panel('fish',{view:{type:'stack',children:[
   {type:'text',text:'只用独立测试对话。点连接后，在鱼端发起固定问答。'},
   ...[items.slice(0,3),items.slice(3)].map(group=>({type:'actions',items:group.map(([action,label])=>({action,label}))}))
  ]},actions:Object.fromEntries(items.map(([mode])=>[mode,action(mode)]))})
  trace('panel-registered',c.dshGo.bridge)
 })
}
