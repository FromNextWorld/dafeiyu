import {folded} from './sleeve.js'
import {kitchen,paint,spots,caption} from './bowl.js'
const ease=(a,b,t)=>{const x=Math.max(0,Math.min(1,(t-a)/(b-a)));return x*x*(3-2*x)}
const mix=(a,b,k)=>a+(b-a)*k
const wave=(a,b,t)=>Math.sin(Math.PI*ease(a,b,t))
// These clocks belong to the actor. A result never exists on this side of the
// bridge until the selected spoonful has been swallowed and acknowledged.
export const swallow=3.33,firstRest=2.42,secondRest=2.55,disclosure=3.58,outro=15.48
export class Meal{
 constructor(rig,api,root,emit,localBox=null){
  this.localBox=localBox
  this.root=root;this.api=api;this.rig=rig;this.engine=rig.engine;this.emit=emit||(()=>{})
  this.layers=[0,1].map(()=>{const c=document.createElement('canvas');root.append(c);c.className='art305';return c})
  this.screen='tray';this.frames=0;this.resize();this.reset()
 }
 resize(){
  const w=this.localBox?.clientWidth||innerWidth,h=this.localBox?.clientHeight||innerHeight
  this.size=w+'x'+h
  const H=720*h/w
  this.h=H
  this.scale=Math.min(695,(H-162)/1.55)
  this.base=Math.min(H*.5-58,H*.806-100-this.scale*.532)
  this.bowls=spots(this.base,this.scale)
  const d=Math.min(1.5,Math.max(.75,w*devicePixelRatio/720))
  const [bg,fg]=this.layers.map(c=>{
    c.width=Math.round(720*d);c.height=Math.round(H*d)
    const ctx=c.getContext('2d');ctx.scale(c.width/720,c.height/H)
    ctx.lineJoin=ctx.lineCap='round'
    return ctx
  })
  if(!this.localBox)kitchen(bg,H,this.bowls)
  this.ctx=fg;this.engine.resize()
 }
 reset(){
  this.turns=[];this.results=[];this.line='';this.mood='CALM'
  this.episode=0;this.voice=null;this.last=-.04;this.end=null;this.remainder=null
  this.effects=[];this.simulation=false;this.hasReply=false;this.discloseAt=null;this.hearing=false;this.opened=false
 }
 begin(ep,t=0,simulation=false){
  this.reset();this.episode=ep;this.simulation=!!simulation
  this.start=t;this.screen='table'
  if(ep>0)this.effects.push(['serve',t])
 }
 choose(b,t){
  if(![1,2,3].includes(b)||this.turns.length!==this.results.length||this.turns.length>=2||this.turns.some(x=>x.bowl===b))throw Error('order')
  this.turns.push({bowl:b,time:t})
  for(const [offset,name] of [[.88,'clink'],[1.11,'scoop'],[2.04,'bite'],[2.52,'chew'],[3.03,'gulp']])this.effects.push([name,t+offset])
 }
 reveal(r,t){
  const turn=this.turns.at(-1)
  if(!turn||t-turn.time<swallow-.001||r.bowlId!==turn.bowl||this.results.length+1!==this.turns.length||
     !['chicken_leg','wasabi'].includes(r.filling)||this.results.some(x=>x.food==='wasabi'&&r.filling==='wasabi'))throw Error('reveal')
  if(this.results.length===1){
   const food=this.results[0].food==='wasabi'||r.filling==='wasabi'?'chicken_leg':'wasabi'
   const bowl=6-this.turns.reduce((a,b)=>a+b.bowl,0)
   if(!r.remaining||r.remaining.bowlId!==bowl||r.remaining.filling!==food)throw Error('invalid final event')
   this.remainder={bowl,food,time:t+1.08,rest:true}
   this.effects.push(['settle',this.remainder.time])
  }
  this.results.push({bowl:r.bowlId,food:r.filling,time:t})
  this.effects.push(['brush',t],[r.filling,t+.27])
 }
 finish(t){
  if(this.results.length!==2||this.line||this.end!==null||t<this.results[1].time)throw Error('early end')
  // Only the fully played opening episode gets the audience walkthrough.
  if(this.episode!==1)return false
  if(!this.hasReply||this.discloseAt===null||t<this.discloseAt+disclosure)throw Error("disclosure")
  this.end=t
  for(const [name,offset] of [['clear',.03],['paper',1.07],['pencil',4.35],['settle',7.15],['letter',12.21]])this.effects.push([name,t+offset])
  return true
 }
 animate(origin=performance.now()){
  this.origin=origin;this.live=true
  const tick=()=>{
   if(!this.live)return
   try{
    const t=this.now()
    if(t-this.last>.026)this.frame(t)
    this.raf=requestAnimationFrame(tick)
   }catch{this.live=false;this.fault?.()}
  }
  tick()
 }
 now(){return (performance.now()-this.origin)*.001}
 frame(t,ownerFrame=null){
  if(this.engine.gl.isContextLost())throw Error('lost')
  if(this.size!==(this.localBox?.clientWidth||innerWidth)+'x'+(this.localBox?.clientHeight||innerHeight))this.resize()
  const dt=Math.max(.001,Math.min(.05,t-this.last));this.last=t
  this.effects=this.effects.filter(([id,when])=>{
   if(t+.000001<when)return true
   this.emit(id,t);return false
  })
  const turn=this.turns.at(-1), b=turn?.bowl||0, dir=b?b-2:0
  const u=turn?t-turn.time:-1,second=this.turns.length===2
  const fact=this.results.find(x=>x.bowl===b)
  const age=fact?t-fact.time:-1,firstTime=this.results[0]?t-this.results[0].time:-1
  const ending=this.episode===1&&this.results.length===2&&this.end!==null&&!this.line?t-this.end:-1
  const enter=ease(.05,.45,u),active=u>=0&&u<swallow
  const raise=ease(1.16,1.99,u),scoopLean=ease(.17,.99,u)*(1-ease(1.28,2.25,u))
  const taste=ease(1.52,2,u)*(1-ease(2.33,2.82,u))
  const chew=ease(2.1,2.28,u)*(1-ease(2.91,3.12,u)),jaw=.5+.5*Math.cos((u-2.31)*Math.PI*6.3)
  const nod=wave(2.91,3.27,u)
  // During chewing the empty spoon tracks back to the notch. Even a delayed
  // response cannot start the grain movement, extra pause or refocus early.
  const brush=ease(2.49,3.32,u)*(1-ease(.48,1.12,age))
  const spread=ease(.015,.55,age),lift=wave(.40,1.08,age)
  const study=0 // No filling-specific scripted reaction.
  const inspect=second?ease(.72,1.18,age)*(1-ease(1.67,2.63,age)):0
  const pause=Math.max(study,inspect*.61)
  const returning=ease(2.32,3.27,u)*(1-ease(.50,1.27,age))
  const look=enter*(1-ease(.50,1.18,age)),watch=look*(1-.72*raise)+returning*.70
  const other=[-1,0,1].filter(d=>d!==this.results[0]?.bowl-2)
  if(this.results[0]?.bowl===3)other.reverse()
  const scan=ease(.63,1.04,firstTime)*(1-ease(2.12,2.68,firstTime))*(second?1-enter:1)
  const sweep=mix(other[0],other[1],ease(1.32,1.76,firstTime))
  const camera=second?ease(1.91,2.56,age):0
  const question=0 // The owner supplies expressions and speech.
  const next=ease(.05,.70,ending)
  const gazeSpare=wave(2.04,2.62,age)*(second?1:0)
  const tend=second&&fact?ease(3.3,3.8,age)*(1-ease(4.13,4.85,age))*(1-next):0
  const bend=study*.15+inspect*.11+scoopLean*.91+taste*.33+.12*nod+.63*returning+scan*.2
  const glance=(Math.sin(t*1.68)*.245+.10*Math.cos(t*3.3))*(1-camera*.74)
  let fx=mix(glance,.96*dir,watch)
  let down=-.065+.06*Math.sin(t*2.5)-.32*wave(0,1.68,t-this.start)*(u<0?1:0)
  down=mix(down,-1.03,watch)
  fx=mix(fx,.97*sweep,scan);down=mix(down,-.96,scan)
  fx=mix(fx,-.19,pause);down=mix(down,-.68,pause)
  fx=mix(fx,dir*.83,gazeSpare*.84);down=mix(down,-.78,gazeSpare)
  fx=mix(fx,.04,question);down=mix(down,.24,question)
  fx=mix(fx,.84*dir,tend);down=mix(down,-.66,tend)
  fx=mix(fx,.10*Math.sin(t*1.24),next);down=mix(down,.045*Math.sin(t*1.9),next)
  const blink=Math.max(wave(2.03,2.32,u),wave(3.01,3.24,u),wave(1.88,2.09,age)*(second?1:0),
   wave(.12,.38,(t+.8)%4.89)*(u<0||age>2.78?1:0),wave(.35,.61,ending))
  const x=dir*.070*scoopLean+dir*.055*returning+.038*scan*sweep+Math.sin(t*1.46)*.008-.015*question
  const y=-.056*bend+.015*nod+.006*Math.sin(t*3.2)+chew*jaw*.006+.019*question
  const voice=this.voice?.()??null
  const mouth=voice??Math.max(0,.96*ease(1.70,1.98,u)*(1-ease(2.055,2.22,u)),.30*chew*jaw)
  // Closed-lip swallow and a quiet listening pose use the existing closed mouth mesh.
  // This has no dependency on the filling. Never stamp a feeling on a model turn.
  const seal=voice!==null||this.line?0:ease(2.11,2.43,u)*(1-ease(3.01,3.37,u))*(1-.23*chew*jaw)*.86
  const scale=this.scale*(1+.036*bend)
  const eng=this.engine
  eng.panX=-.035
  eng.panY=(this.h/2-this.base)/scale-.094
  eng.zoom=scale*6.72*Math.tan(Math.PI*17/180)/this.h
  const pulse=Math.sin(t*2.42),rock=wave(2.39,3.34,u)
  const rig=this.rig
  let hand,lip
  const poseForTable=(sample,phys,opts)=>{
    const p={...sample,bodyOffsetX:x,bodyOffsetY:y,headX:fx*15,headY:down*14+nod*5+question*3,
       headZ:-dir*scoopLean*6.7+2.3*Math.sin(t*2.1)+nod*3-dir*returning*5-4.6*pause+6*question-3.7*scan*sweep,
       bodyZ:-dir*(scoopLean*4+returning*2.6)+2.4*question,torsoScaleY:1-bend*.045,
       gazeX:fx*1.6,gazeY:down*1.86,rightArmRot:0,rightArmDx:0,rightArmDy:0,
       leftArmRot:0,leftArmDx:0,leftArmDy:0,leftLift:0,leftBend:0,rightLift:0,rightBend:0,
       cheekPuff:chew*(.5+.46*jaw)+nod*.12,mouthOpen:mouth,
       eyeL:sample.eyeL*(1-blink)*(1-.11*watch),eyeR:sample.eyeR*(1-blink)*(1-.11*watch)}
    if(voice===null&&!this.line&&(active||seal>.02)){p.mouthSurp=0;p.smileSquint=0;p.mouthPout=0}
    if(voice!==null){
      // Preserve the existing rig's native mood motion, gaze and eye geometry
      // during speech, along with the actual delivered audio envelope.
      for(const name of ['headX','headY','headZ','bodyZ','bodyOffsetX','bodyOffsetY','gazeX','gazeY','eyeL','eyeR','cheekPuff'])
        if(Number.isFinite(sample[name]))p[name]=sample[name]
    }
    const {list,palm,mouth:jawPoint}=folded(rig,p,phys,opts,{
      reach:scoopLean+.85*brush,up:ease(1.27,1.96,u)*(1-ease(2.17,2.96,u))+.29*pause+.12*lift,
      dir,wave:pulse*(1-.78*pause),seal,scan:scan*sweep,withdraw:next,
      arc:b===3?ease(1.02,1.49,u)*(1-ease(1.54,1.99,u))+.71*rock:0,
      approach:b===3?wave(.22,.76,u)+.76*brush:0
    })
    const project=pt=>{
      const [sx,sy]=eng.projectPoint(...pt,0,eng.lastMVP)
      return [sx*720,sy*this.h]
    }
    hand=project(palm);lip=project(jawPoint)
    return list
  }
  if(ownerFrame){
   poseForTable(ownerFrame.pose,ownerFrame.phys,ownerFrame.opts)
  }else try{
   rig.renderPose=poseForTable
   this.api.setPose({state:'idle',phase:null,facing:1,dt,mood:this.mood,mouthOpen:mouth,eyeOpen:voice===null?1:null,gazeX:voice===null?fx:null,gazeY:voice===null?down:null})
  }finally{delete rig.renderPose}
  if(!hand)throw Error('renderer')
  const spot=this.bowls[b?b-1:1], [hx,hy]=hand
  const reach=ease(.15,.87,u)*(1-raise)
  const atMouth=raise*(1-ease(2.16,2.82,u))
  const dip=ease(.62,.98,u)*(1-ease(1.08,1.39,u))
  const removed=ease(1.1,1.33,u)
  const plate=[spot[0]+17-35*ease(.91,1.26,u),spot[1]-68+100*dip]
  const rest=[hx-146-11*pause+26*next,hy+19+(4*pulse+6*Math.sin(t*3.7))*(1-pause)-35*pause+4*next]
  const touchX=spot[0]+(dir||-1)*(-8+87*spread)
  const touchY=spot[1]-69+53*ease(2.85,3.29,u)-31*spread-46*lift
  let mx=rest[0]*(1-reach-atMouth)+plate[0]*reach+(lip[0]+1)*atMouth
  let my=rest[1]*(1-reach-atMouth)+(plate[1]+(b===3?43*wave(.12,.86,u):0))*reach+(lip[1]+14)*atMouth-35*Math.sin(Math.PI*raise)-16*Math.sin(Math.PI*atMouth)*(1-reach)
  mx=mix(mx,touchX,brush);my=mix(my,touchY,brush)-42*rock-23*lift
  const load=removed*(1-ease(1.96,2.14,u))
  const snapshot={t,u,b,hand,lip,mx,my,load,removed,reach,look,down,fx,lipOpen:mouth,chew,atMouth,active,dip,
    age,brush,spread,scan,pause,question,seal,ending,voice,rot:.22*Math.sin(u*3)*(1-atMouth)*(1-brush)+.48*pause+(dir||-1)*.42*brush}
  paint(this.ctx,this,snapshot)
  caption(this.ctx,this,snapshot)
  this.frames++
  return snapshot
 }
 dispose(){this.live=false;cancelAnimationFrame(this.raf);this.layers.forEach(c=>c.remove());this.root=null}
}