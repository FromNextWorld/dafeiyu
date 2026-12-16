// A folded elbow. Use the original body VBO and the kernel's three built-in
// material masks. No new layer, texture, photo, canvas, WebGL program or actor.
const smooth=(a,b,t)=>{t=Math.min(1,Math.max(0,(t-a)/(b-a)));return t*t*(3-2*t)}
export function folded(rig,p,phys,opts,control){
 const {extraBodyLayers,extraHeadLayers}=rig.deformAll(p,phys,opts)
 const list=rig.buildDrawList(p,extraBodyLayers,extraHeadLayers)
 const kin=rig.buildKinematics(p,phys,opts.effWind),engine=rig.engine
 // Unbend the arch of the resting smile as the lips close on a mouthful.
 // Shift the ORIGINAL closed-mouth vertices over the curved face surface.
 // The other three mouth parts, in particular lip sync, are untouched.
 if(control.seal>0){
  const k=control.seal
  rig.getLayer('mouth_closed').deform((x,y,u,v,cx,cy,out)=>{
   const center=rig.anchors.mouthCenter[0]
   const dx=(u-.51)/.392
   const xx=center+(x-center)*(1-.15*k)
   const yy=y+(.0035-Math.min(1.18,dx*dx)*.0115)*k
   const [a,b]=kin.transformHead(...kin.faceSurfaceOffset(xx,yy),.22)
   out[0]=a;out[1]=b
  })
 }
 const body=rig.getLayer('body'),uv=rig.anchors.bodyUVToModel
 const sleeve={id:'body',mode:4,alpha:1,hideWire:true,noBorder:true}
 const [sx,sy]=kin.evalBodyPoint(...rig.anchors.rightShoulderPt)
 const [ex,ey]=uv(.777,.304), [gx,gy]=uv(.903,.486)
 const [lx,ly]=kin.transformHead(...kin.faceSurfaceOffset(...rig.anchors.mouthCenter),.23)
 const {reach,up,dir,wave,arc,approach}=control
 const hx=sx-.026-.109*reach+.042*reach*dir+.048*up+.008*wave+arc*.131+approach*.048+control.scan*.029+control.withdraw*.098
 const hy=sy-.037+.009*wave+.027*reach+(.205*up)+arc*.097+approach*.036+control.withdraw*.018
 const elbowX=sx+.164-.076*reach+.018*up+arc*.064+control.withdraw*.034,elbowY=sy-.118+.081*up-.017*reach
 const base=Math.atan2(gy-ey,gx-ex),angle=Math.atan2(hy-elbowY,hx-elbowX)-base
 const co=Math.cos(angle),si=Math.sin(angle)
 const len=Math.hypot(hx-elbowX,hy-elbowY)/Math.hypot(gx-ex,gy-ey)
 const nx=(gx-ex)/Math.hypot(gx-ex,gy-ey),ny=(gy-ey)/Math.hypot(gx-ex,gy-ey)
 function fore(x,y,u,v,cx,cy,out){
   // Shorten only the bell of the sleeve under foreshortening. The fingers remain rigid.
   const dx=x-ex,dy=y-ey,d=dx*nx+dy*ny
   const extra=(len-1)*Math.hypot(gx-ex,gy-ey)*smooth(0,.166,d)
   const ax=dx+extra*nx,ay=dy+extra*ny
   const w=smooth(.207,.309,v)
   out[0]=elbowX+(ax*co-ay*si)*w
   out[1]=elbowY+(ax*si+ay*co)*w
 }
 function* passes(){
   for(const item of list){
    if(item.id!=='body'){yield item;continue}
    yield {...item,mode:5}
    yield {...sleeve,mode:6}
    const [ox,oy]=kin.evalBodyVertex(ex,ey,.777,.304)
    body.deform((x,y,u,v,cx,cy,out)=>{
      const [a,b]=kin.evalBodyVertex(x,y,u,v)
      const w=smooth(.17,.308,v),round=1-smooth(.305,.383,v)
      out[0]=elbowX+round*(a+(elbowX-ox)*w-elbowX)
      out[1]=elbowY+round*(b+(elbowY-oy)*w-elbowY)
    })
    yield sleeve
   }
   body.deform(fore)
   yield sleeve
 }
 engine.render(passes(),rig.manifest.blushUV)
 return {palm:[hx,hy],mouth:[lx,ly],list}
}