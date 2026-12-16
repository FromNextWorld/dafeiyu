// Borrow the very first kernel already running the pet. This module has no loader,
// texture import, WebGL context creation, alternate character or retry path.
import {Live2DRigKernel} from '../live2d/core/rig-kernel.js'
import {Meal} from './meal.js'
import {studio} from './stage.js'
let kernel,session,number=0
const proto=Live2DRigKernel.prototype,original=proto.renderPose
proto.renderPose=function(...args){
  proto.renderPose=original
  kernel=this
  return original.apply(this,args)
}
function enter(container,emit){
 const api=window.dafeiyuLive2D, c=api.probeCapabilities()
 if(session||!kernel||!c.ok||!c.ready||!c.webgl2||c.stencilBits<8||c.partsLoaded!==27||
    kernel.engine.canvas!==document.querySelector('#gl-canvas')||kernel.engine.gl.isContextLost())throw Error('pet unavailable')
 const {zoom,panX,panY}=kernel.engine
 api.setRenderingActive(false)
 document.body.classList.add('seated')
 let meal
 try{
   meal=new Meal(kernel,api,container,emit)
 }catch(e){
   document.body.classList.remove('seated');api.setRenderingActive(true);throw e
 }
 session={meal,container,api,zoom,panX,panY}
 return meal
}
function leave(){
 number++
 const s=session
 if(!s)return
 session=null
 try{s.stop?.()}finally{
   s.meal.dispose()
   document.body.classList.remove('seated')
   s.container.remove()
   // A new daily pose is supplied by the owner on reattachment.
   Object.assign(kernel.engine,{zoom:s.zoom,panX:s.panX,panY:s.panY})
   s.api.setPose({state:'idle',phase:null,gazeX:null,gazeY:null,mouthOpen:null,eyeOpen:null,immediate:true})
   s.api.setRenderingActive(true)
 }
}
async function open(token){
 const mine=++number
 if(session)throw Error()
 const raw=await (await fetch('../rice320/index.html',{cache:'no-store'})).text()
 if(number!==mine)return
 const host=document.createElement('div');host.id='riceRoom'
 const doc=new DOMParser().parseFromString(raw,'text/html')
 host.append(...doc.body.children)
 document.body.append(host)
 try{
   const meal=enter(host)
   session.stop=studio(meal,token)
 }catch(e){host.remove();leave();throw e}
}
window.seat305=Object.freeze({open,leave,enter})
