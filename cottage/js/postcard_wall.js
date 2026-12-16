// Lazy 3D postcards. The gallery and the frames share exactly the same thumbnail URLs.
export function hangPostcards(T,scene,lighting) {
  const wall=new T.Group();
  wall.name='South • family album';
  scene.add(wall);
  const loader=new T.TextureLoader();
  const hold=8.4, fade=1.45, lead=1.25;
  const pale=0xd19e67,blue=0x4e81a4;
  // Mitred, stepped mouldings. Each frame, its mount and both images share a draw.
  function frame(x,y,size,finish,ids,phase) {
    const points=[],colors=[],uv=[],kind=[],index=[],paint=new T.Color();
    const ring=(w,z)=>[[-w,-w,z],[w,-w,z],[w,w,z],[-w,w,z]];
    const half=size/2, lip=Math.min(.048,size*.052);
    function panel(p,hue,value,type) {
      const i=kind.length;
      paint.setHex(hue).multiplyScalar(value);
      for(const v of p){
        points.push(...v);
        colors.push(paint.r,paint.g,paint.b);
        kind.push(type);
        uv.push(v[0]/(size-lip*2.9)+.5,v[1]/(size-lip*2.9)+.5);
      }
      index.push(i,i+1,i+2,i,i+2,i+3);
    }
    const profile=[
      [half,0,finish,.50],[half,.043,finish,1.15],
      [half-.006,.05,finish,.94],[half-lip*.65,.05,0xffdda0,1],
      [half-lip*.76,.05,finish,.80],[half-lip,.032,0xb18b66,.81],
      [half-lip,.021,0xfff7e7,1]
    ];
    for(let i=1;i<profile.length;i++) {
      const [r,z,color,shade]=profile[i-1],a=ring(r,z),b=ring(...profile[i]);
      for(let j=0;j<4;j++){
        const k=(j+1)%4;
        panel([a[j],a[k],b[k],b[j]],color,shade*(i===1||i===2||i===5?[.67,.87,1.34,.95][j]:1),0);
      }
    }
    panel(ring(half-lip,.021),0xfff7e7,1,1);
    const g=new T.BufferGeometry();
    for(const [attr,list,n] of [['position',points,3],['dye',colors,3],['uv',uv,2],['paper',kind,1]])
      g.setAttribute(attr,new T.Float32BufferAttribute(list,n));
    g.setIndex(index);
    const u={...lighting,a:{value:null},b:{value:null},mixTime:{value:0},loaded:{value:0}};
    const mat=new T.ShaderMaterial({
      uniforms:u,side:T.DoubleSide,
      vertexShader:`
        attribute vec3 dye;
        attribute float paper;
        varying vec3 rgb;
        varying float face;
        varying vec2 coord,metres;
        void main(){
          rgb=dye;face=paper;coord=uv;metres=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec3 rgb;
        varying float face;
        varying vec2 coord,metres;
        uniform float mixTime,loaded,uBakedScale,uBulbGlow,uSunIntensity;
        uniform sampler2D a,b,uTexWood,uTexFabric;
        uniform vec3 uBakedTint,uSunColor;
        void main(){
          vec3 paper=rgb;
          if(face>.5){
            float r=max(abs(coord.x-.5),abs(coord.y-.5));
            paper*=.87+.19*texture2D(uTexFabric,metres*1.7).a;
            paper*=1.-.23*smoothstep(.494,.532,r);
            if(r<.5 && loaded>.5){
              vec4 x=texture2D(a,coord),y=texture2D(b,coord);
              // Composite onto the linen before blending to avoid double alpha/dark outlines.
              paper=mix(mix(paper,x.rgb,x.a),mix(paper,y.rgb,y.a),mixTime);
            }
          }else{
            vec2 grain=abs(metres.x)>abs(metres.y)?metres.yx:metres;
            paper*=.68+.65*texture2D(uTexWood,grain*vec2(1.1,3.4)).a;
          }
          vec3 light=uBakedTint*uBakedScale*1.25+uSunColor*uSunIntensity*.25+vec3(.56,.32,.135)*uBulbGlow;
          gl_FragColor=vec4(light*paper,1.);
        }`
    });
    const mesh=new T.Mesh(g,mat);
    mesh.rotation.y=Math.PI;
    mesh.position.set(x,y,-.006);
    mesh.name='Album • '+ids[0];
    wall.add(mesh);
    // Contact stays with the wall and never extends through its back face.
    const edge=new T.Mesh(new T.PlaneGeometry(size+.107,size+.107),new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{side:{value:half}},
      vertexShader:`varying vec2 q;void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 q;uniform float side;
        void main(){float d=length(max(abs(q)-side,vec2(0.)));gl_FragColor=vec4(.062,.048,.052,.32*(1.-smoothstep(.0,.046,d)));}`
    }));
    edge.position.set(.009,-.019,-.002);
    mesh.add(edge);
    const bounds=new T.Box3(new T.Vector3(x-half,y-half,-.057),new T.Vector3(x+half,y+half,-.006));
    let front=0,elapsed=phase,loading=false,retry=0;
    function fetchPhoto(which,isNext) {
      loading=true;
      loader.load('./assets/stickers/thumbs/'+ids[which]+'.webp?v=thumb2',tex=>{
        tex.colorSpace=T.SRGBColorSpace;
        tex.name=ids[which];
        if(!isNext) {
          u.a.value=tex;
          u.loaded.value=1;
        }
        u.b.value=tex;
        loading=false;
      },undefined,()=>{loading=false;retry=12;});
    }
    return (dt,frustum)=>{
      mesh.visible=frustum.intersectsBox(bounds);
      if(!mesh.visible)return;
      retry=Math.max(0,retry-dt);
      if(!u.a.value){
        if(!loading && !retry)fetchPhoto(front,false);
        return;
      }
      const next=(front+1)%ids.length;
      elapsed+=dt;
      if(u.a.value===u.b.value){
        elapsed=Math.min(hold-fade,elapsed);
        if(elapsed>=hold-fade-lead && !loading && !retry)fetchPhoto(next,true);
      }
      const k=Math.max(0,Math.min(1,(elapsed-hold+fade)/fade));
      u.mixTime.value=k*k*(3.-2.*k);
      if(elapsed>=hold && u.a.value!==u.b.value){
        const old=u.a.value;
        front=next;elapsed-=hold;
        u.a.value=u.b.value;u.mixTime.value=0;
        old.dispose();
      }
    };
  }
  const frames=[
    frame(2.98,1.425,1.16,pale,['cute_02','mood_01','hjm_04','cute_04'],0),
    frame(1.541,1.284,.604,blue,['hjm_01','mood_03'],2.8),
    frame(4.155,1.575,.76,blue,['cute_01','mood_02'],-2.8)
  ];
  return (dt,view,shown)=>{
    wall.visible=shown;
    if(shown)for(const update of frames)update(dt,view);
  };
}
