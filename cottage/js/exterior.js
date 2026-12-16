// The harbour is in the same metre space as the cottage. Y points up, the window looks down -Z.
(function () {
  'use strict';
  window.__t667u_mods['js/exterior.js'] = function () {
    const T = window.__t667u_req('vendor/three/three.module.js');
    const {sin,cos,PI,max,min} = Math;
    const level = -1.26;
    function seed(n) {
      return () => ((n = Math.imul(n,1664525)+1013904223 | 0) >>> 0) / 4294967296;
    }

    // Four seamless scales share one mip chain. All sampling is in world space.
    function windMap() {
      const n=128, pixels=new Uint8Array(n*n*4), random=seed(3961);
      for (const [c,k] of [6,14,32,72].entries()) {
        const field=Float32Array.from({length:k*k},()=>random()*255);
        for(let y=0;y<n;y++){
          const a=y*k/n|0,b=(a+1)%k,v=y*k/n-a,t=v*v*(3-2*v);
          for(let x=0;x<n;x++){
            const l=x*k/n|0,r=(l+1)%k,u=x*k/n-l,s=u*u*(3-2*u);
            pixels[(y*n+x)*4+c]=(1-t)*((1-s)*field[a*k+l]+s*field[a*k+r])
                                    +t*((1-s)*field[b*k+l]+s*field[b*k+r]);
          }
        }
      }
      const map=new T.DataTexture(pixels,n,n);
      map.wrapS=map.wrapT=T.RepeatWrapping;
      map.generateMipmaps=true;
      map.minFilter=T.LinearMipmapLinearFilter;
      map.magFilter=T.LinearFilter;
      map.needsUpdate=true;
      return map;
    }
    const common=`
      uniform vec4 hours; // day, sunset, moon, overcast
      uniform sampler2D weather;
      uniform float clockTime;
      varying vec3 P;
      vec3 lightDir(){
        return normalize(vec3(dot(hours,vec4(.38,-.063,.042,.28)),dot(hours,vec4(.48,.093,.177,.62)),-1.));
      }
      vec3 horizon(){
        return mat4x3(vec3(.84,1.28,1.68),vec3(1.78,.592,.296),vec3(.105,.156,.36),vec3(1.25,1.19,1.43))*hours;
      }
    `;
    const vertex=`
      varying vec3 P;
      void main(){
        P=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
      }
    `;
    const skyShader=common+`
      void main(){
        vec3 ray=normalize(P-cameraPosition);
        float h=max(.0,ray.y);
        vec3 light=lightDir();
        float r=length(light-ray);
        vec3 high=mat4x3(vec3(.033,.31,.87),vec3(.158,.234,.622),vec3(.008,.017,.091),vec3(.46,.72,1.03))*hours;
        vec3 tint=mat4x3(vec3(1.62,1.8,2.1),vec3(2.05,.706,.31),vec3(.29,.51,1.16),vec3(1.24,1.32,1.53))*hours;
        float grad=1.-exp(-h*5.0);
        vec3 color=mix(horizon(),high,grad)+vec3(.30,.073,.079)*hours.y*(4.*grad*(1.-grad));
        vec2 uv=ray.xz/(h+.13)*.23;
        uv.x+=clockTime*.00145;
        vec4 a=texture2D(weather,uv);
        vec4 b=texture2D(weather,(uv.yx*vec2(-1.89,2.52)+a.rg*.071));
        float body=dot(a.rgb,vec3(.54,.23,.092))+dot(b.rgb,vec3(.17,.09,.04));
        float mask=smoothstep(.005,.092,h)*(1.-.64*smoothstep(.24,.65,h));
        float clouds=smoothstep(.545,.619,body+.14*hours.w);
        vec3 gray=mat4x3(vec3(.39,.63,1.03),vec3(.49,.23,.37),vec3(.043,.071,.171),vec3(.79,.92,1.22))*hours;
        vec3 top=mat4x3(vec3(1.55,1.86,2.24),vec3(2.09,.71,.37),vec3(.14,.21,.42),vec3(1.86,1.75,1.76))*hours;
        vec3 cloud=mix(gray,top,.16+.84*smoothstep(.61,.81,body+.12*(b.g-.5)));
        cloud+=tint*.29*smoothstep(.511,.64,body)*(1.-smoothstep(.62,.68,body));
        color=mix(color,cloud,mask*clouds*.94);
        vec2 st=vec2(atan(ray.x,-ray.z),ray.y)*152.;
        float id=fract(sin(dot(floor(st),vec2(5.32,72.42)))*345.11);
        color+=hours.z*step(.988,id)*(1.-clouds*mask)*(1.-smoothstep(.035,.22,length(fract(st)-.5)))*smoothstep(.03,.23,h)*1.52;
        float disc=1.-smoothstep(.032,.035,r);
        color+=tint*(.24*exp(-5.2*r)+.58*exp(-21.*r)+disc*3.85)*(1.-.77*hours.w);
        gl_FragColor=vec4(color,1.);
      }
    `;

    const waterShader=common+`
      uniform vec2 skiff, yacht;
      float oval(vec2 q,vec2 inv){ return length(q*inv); }
      void main(){
        vec2 p=P.xz;
        vec3 ray=normalize(P-cameraPosition);
        float dist=length(P-cameraPosition);
        float t=clockTime;
        vec4 swell=texture2D(weather,p*.038+vec2(.003,-.010)*t);
        vec2 warp=(swell.rg-.5)*.116;
        vec4 n=texture2D(weather,mat2(.103,.023,-.029,.214)*p+warp+vec2(-.011,-.041)*t);
        vec4 w=texture2D(weather,mat2(.064,-.093,.121,.13)*p-warp+vec2(.019,-.023)*t);
        vec4 grain=texture2D(weather,vec2(.364,.407)*p+warp+vec2(.014,-.088)*t,-.43);
        float wave=dot(n.rgba,vec4(.36,.15,.14,.039))+dot(w.rgb,vec3(.198,.139,.062))+.083*grain.b;
        float rough=smoothstep(.388,.723,wave);
        float sand=1.-smoothstep(8.,30.,-p.y+(swell.r-.5)*10.+(w.r-.5)*3.);
        float farBlue=1.-sand;
        vec3 shoal=mat4x3(vec3(.039,.697,.666),vec3(.103,.294,.388),vec3(.016,.087,.173),vec3(.237,.795,.78))*hours;
        vec3 deep=mat4x3(vec3(.016,.195,.465),vec3(.112,.132,.321),vec3(.012,.037,.101),vec3(.142,.37,.536))*hours;
        vec3 color=mix(shoal,deep,farBlue);
        float ridge=smoothstep(.57,.76,wave+(grain.g-.5)*.14);
        color*=.73+rough*.51+.26*ridge;
        // Wind-creased, broken reflections. Project a ray at the depth of the lit object.
        float rz=min(-.03,ray.z);
        float chop=n.b+w.a-1.;
        float axis=cameraPosition.x+(-27.-cameraPosition.z)*ray.x/rz-6.82;
        float footprint=abs(axis+(grain.g-.5)*1.4+chop*.72);
        float run=1.-smoothstep(1.,14.,abs(p.y+27.));
        color*=1.-.44*run*(1.-smoothstep(1.6,3.6,footprint));
        float tower=(1.-smoothstep(.05,.68,footprint))*run;
        color+=tower*(vec3(.54,.23,.14)+vec3(.34,.37,.31)*n.a)*(.16+ridge+.51*grain.a);
        float shoalLine=smoothstep(.83,.93,1.-abs(grain.b*.8+n.b*.5+w.g*.45-.91));
        color+=vec3(.032,.135,.109)*shoalLine*grain.g*sand*(1.-.8*hours.z);
        float tips=smoothstep(.62,.74,(grain.g+grain.a+n.g+w.b)*.25);
        float crest=1.-smoothstep(.015,.10,abs(wave+.039*grain.b-.647));
        color+=vec3(.31,.55,.66)*crest*(.21+tips)*(.27+.61*grain.g)*(1.-.65*hours.z);
        
        float shore=min(oval(p-vec2(6.82,-27.),vec2(.30,.50)),
                    min(oval(p-vec2(-1.75,-11.95),vec2(.50,.85)),oval(p-vec2(8.55,-13.5),vec2(.58,.97))));
        float edge=shore+(swell.g-.5)*.36+(n.b-.5)*.27+(grain.b-.5)*.13;
        color*=.48+.52*smoothstep(.61,1.45,edge);
        float foam=(1.-smoothstep(.014,.134,abs(edge-.95+.067*sin(2.*t+6.*w.r))))*.85
                   +(1.-smoothstep(.0,.12,abs(edge-1.22+.072*cos(1.4*t))))*.38;
        foam*=.76+.64*grain.a;
        vec2 bx=vec2(skiff.x,yacht.x);
        vec2 bz=vec2(skiff.y,yacht.y);
        vec2 sails=abs(vec2(cameraPosition.x)+(bz-cameraPosition.z)*ray.x/rz-bx+chop*.73);
        vec2 glow=(1.-smoothstep(vec2(.0),vec2(.84),sails))*(1.-smoothstep(vec2(.0),vec2(5.),abs(p.y-bz)));
        color+=dot(glow,vec2(1.))*(.21+.83*ridge)*grain.a*horizon();
        float boat=min(oval(p-skiff,vec2(1.05,3.3)),oval(p-yacht,vec2(.78,2.85)));
        color*=.48+.52*smoothstep(.64,1.13,boat);
        foam+=smoothstep(.62,.73,wave)*.34+(1.-smoothstep(.0,.42,abs(boat-1.1)))*.58;
        vec3 light=lightDir();
        float dx=normalize(ray.xz).x-light.x+(n.g+w.b-1.)*.086;
        float sun=exp(-abs(dx)*14.5);
        vec3 glitter=mat4x3(vec3(2.07,2.77,3.),vec3(4.83,1.71,.22),vec3(.77,1.6,2.84),vec3(1.36,1.82,2.17))*hours;
        float flecks=dot(vec3(n.b,w.g,grain.r),vec3(.42,.24,.34))+.12*(grain.a-.5);
        float sparkle=smoothstep(.758,.861,flecks)+smoothstep(.76,.89,wave);
        float path=.04+smoothstep(.485,.781,.65*flecks+.35*grain.a)+.49*ridge;
        color+=glitter*(sun*(.155+.78*hours.y+.48*hours.z)*path+sparkle*(.67+.91*sun)+.16*tips)*(1.-.54*hours.w);
        color+=foam*(.28*horizon()+vec3(.47,.58,.60)*(1.-.87*hours.z));
        color=mix(color,horizon()*.625,.15*smoothstep(20.,53.,dist)+.48*smoothstep(65.,280.,dist));
        gl_FragColor=vec4(color,1.);
      }
    `;

    // All still land, architecture, foliage and lamps are baked into a single vertex-colour draw.
    function coastBatch(uniforms) {
      const xyz=[],ink=[],light=[],pen=new T.Color();
      function tri(a,b,c,color,shade=1,lamp=0) {
        xyz.push(...a,...b,...c);
        pen.setHex(color).multiplyScalar(shade);
        for(let i=0;i<3;i++) {
          ink.push(pen.r,pen.g,pen.b);
          light.push(lamp);
        }
      }
      function quad(a,b,c,d,color,shade,lamp){
        tri(a,b,c,color,shade,lamp);tri(a,c,d,color,shade,lamp);
      }
      function cone(x,y,z,rx,rz,top,h,color,n=10,lamp=0,offset=0) {
        const point=(u,s,dy)=>[x+cos(u)*rx*s,y+dy,z+sin(u)*rz*s];
        for(let i=0;i<n;i++){
          const a=i*2*PI/n+offset,b=(i+1)*2*PI/n+offset;
          const lo=point(a,1,0),hi=point(a,top,h),next=point(b,top,h);
          const value=.53+.54*max(0,cos(a+.24)+.24*sin(a));
          if(top)quad(lo,hi,next,point(b,1,0),color,value,lamp);
          else tri(lo,hi,point(b,1,0),color,value,lamp);
          if(top)tri(hi,[x,y+h,z],next,color,1.21,lamp);
        }
      }
      function box(x,y,z,w,h,d,color,lamp=0){
        cone(x,y,z,w*.7071,d*.7071,1,h,color,4,lamp,PI*.25);
      }
      function mesh(name){
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
        g.setAttribute('dye',new T.Float32BufferAttribute(ink,3));
        g.setAttribute('lamp',new T.Float32BufferAttribute(light,1));
        const m=new T.Mesh(g,new T.ShaderMaterial({
          uniforms,side:T.DoubleSide,
          vertexShader:common+`
            attribute vec3 dye;
            attribute float lamp;
            varying vec3 albedo;
            void main(){
              P=(modelMatrix*vec4(position,1.)).xyz;
              float fog=.245*smoothstep(17.,115.,-P.z)+.23*smoothstep(80.,178.,-P.z);
              vec3 key=mat4x3(vec3(1.38,1.57,1.68),vec3(1.04,.56,.56),vec3(.078,.146,.34),vec3(1.01,1.26,1.56))*hours;
              float base=smoothstep(-1.26,.27,P.y);
              vec3 haze=mix(horizon()*.59,vec3(.53,.331,.54),hours.y);
              albedo=mix(dye*key*(.49+.51*base),haze,fog);
              albedo+=vec3(1.,.60,.168)*lamp*dot(hours,vec4(.03,.81,1.83,.11));
              gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);
            }`,
          fragmentShader:`varying vec3 albedo;void main(){gl_FragColor=vec4(albedo,1.);}`
        }));
        m.name=name;
        return m;
      }
      return {tri,quad,cone,box,mesh};
    }
    function harbour(uniforms) {
      const rand=seed(77951);
      const {cone,quad,box,tri,mesh}=coastBatch(uniforms);
      const choose=pal=>pal[rand()*pal.length|0];
      const leaves=[0x316966,0x4f8862,0x609957,0x3f7769,0x729d65];
      function roof(x,y,z,s,paint) {
        const w=s*.73,h=s*.79,d=s*.52;
        box(x,y,z,w*1.9,h,1.82*d,0xecd7bc);
        const eave=y+h,top=eave+s*.47;
        for(const side of [-1,1]){
          const a=[x+side*w,eave,z-d],b=[x+side*w,eave,z+d];
          quad(a,b,[x,top,z+d],[x,top,z-d],paint,side<0?.76:1.16);
          tri(b,[x,eave,z+d],[x,top,z+d],0xf0d8bd,.93);
          box(x+side*s*.28,y+.22*s,z+d*.933,s*.19,.34*s,.042*s,0x25476d,rand()>.15?1.74:.14);
        }
        box(x+s*.43,y+.91*s,z-.12*s,s*.147,s*.38,.18*s,0xffceb1);
      }
      // Overlapping folded ridges and foothills, with a clear channel for the setting sun.
      for(const [depth,k,tint] of [[178,0,0x729bc2],[107,1,0x476692],[62,2,0x30605d]]) {
        let prev;
        for(let i=-128;i<=128;i++){
          const u=i/41;
          const z=-depth*(1+.066*sin(7*u+2*k));
          const lobe=.46+.30*sin(8*u+2.15*k)+.15*cos(19*u+2*k)+.08*sin(33*u)+.055*rand();
          const scale=max(0,min(1,(Math.abs(u+.04)-.086-.084*k)*3.65));
          const h=depth*((.055+lobe*.149-.021*k)*scale-.023*k-.01);
          const x=u*depth,y=level+h;
          const top=[x,y,z],mid=[x-.043*depth,level+h*.43,z+depth*(.07+rand()*.045)],bot=[x,-3,z+depth*.15];
          if(prev){
            const lit=max(.52,min(1.34,.90+(prev[0][1]-y)*21/depth));
            quad(prev[0],top,mid,prev[1],tint,lit);
            quad(prev[1],mid,bot,prev[2],k===2?0x235c61:tint,.68+.15*rand());
          }
          prev=[top,mid,bot];
        }
      }
      // Tangled headlands below the village. The roofs and windows are real geometry.
      for(const side of [-1,1]) {
        const start=side===-1?10:22;
        for(let i=0;i<27;i++){
          const x=side*(start+i*1.59), z=-44+sin(i*.31)*3.4+3*rand();
          const height=min(1,i/5)*(.85+rand()*1.4);
          cone(x,-1.63,z,2.14,3.15,.73,.4+height,0x415c61,7);
          cone(x,level+height-.09,z,1.96,2.54,.52,.35,choose(leaves),8);
          if(i>1)roof(x,level+height+.20,z+.62,.74+.58*rand(),choose([0xef9073,0x4c7b95,0xd26353,0x89acc0]));
          if(i>4) {
            cone(x,level,z-3.3,2.31,2.53,.48,height+1.32,choose(leaves),6);
            if(rand()<.71)roof(x,level+height+1.28,z-3.3,.76+rand()*.51,0xd4865d);
            cone(x-.72,level+height,z+1.23,.42,.41,0,.87+rand()*1.33,0x224f57,6);
          }
        }
      }
      const stone=[0x415972,0x536376,0x465b68,0x75786f,0x647981];
      function reef(x,z,s,high){
        for(let i=0;i<15;i++){
          const a=2.399*i,r=Math.sqrt(i/15);
          const h=high*(1.09-r*.69)*(.54+.53*rand());
          const xx=x+s*r*cos(a)*.82,zz=z+s*r*sin(a)*.42;
          const rad=s*(.19+.14*rand());
          const mat=choose(stone), start=rand()*PI;
          const side=(a,t)=>[xx+rad*(cos(a)*(1.-.32*t)+.18*t),level+h*t,zz+rad*sin(a)*.83*(1.-.34*t)];
          const peak=[xx+.33*rad,level+h,zz-.12*rad];
          for(let j=0;j<7;j++){
            const a=start+j*2*PI/7,b=a+2*PI/7;
            const left=side(a,.65+.19*sin(2*a)),right=side(b,.65+.19*sin(2*b));
            quad(side(a,-.4),side(b,-.4),right,left,mat,.59+.35*cos(a));
            tri(left,right,peak,i%3===0?0x789356:mat,.88+.25*cos(b));
          }
        }
      }
      reef(-1.75,-11.95,1.78,1.36);reef(8.55,-13.5,1.58,.94);
      const x=6.82,z=-27;
      reef(x,z,3.92,1.54);
      cone(x,level-.16,z,2.94,1.94,.76,1.22,0x586569,11);
      cone(x,level+.96,z,2.44,1.55,.7,.53,0x77a65d,13);
      for(let i=0;i<23;i++){
        const ang=i*.37,xx=x+cos(ang)*2.14,zz=z+sin(ang)*1.31;
        cone(xx,-.35,zz,.38,.34,.22,.34+.25*rand(),choose(leaves),7);
      }
      for(const dx of [-1.9,-1.62,1.42,1.62,1.97]) {
        cone(x+dx,-.24,z-.37,.28,.32,0,1.33+.6*rand(),0x265451,8);
      }
      roof(x-.95,.135,z+.28,.84,0xd95445);
      // Tapered lighthouse, vermilion bands, small portholes, walkway and glazed lantern.
      const white=0xfff5dd,red=0xe54c3e,ink=0x233c57;
      const ring=(y,r,h,paint,top=1,l=0)=>cone(x,y,z,r,r,top,h,paint,18,l);
      ring(.20,.69,.23,ink);
      for(let i=0;i<4;i++){
        const r=.566-.052*i;
        ring(.43+i*.76,r,.76,i%2?red:white,(r-.052)/r);
      }
      ring(3.47,.37,.28,white,1.55);ring(3.75,.61,.087,ink);
      ring(3.837,.39,.12,red);ring(3.957,.32,.48,0xffd97b,1,2.9);
      ring(4.437,.46,.34,red,.09);ring(4.777,.047,.24,ink);
      for(let i=0;i<10;i++){
        const a=PI*.2*i;
        cone(x+.57*cos(a),3.83,z+.57*sin(a),.018,.018,1,.255,ink,4);
        if(i%2)cone(x+.321*cos(a),3.94,z+.321*sin(a),.028,.028,1,.52,ink,4);
        quad(...[a,a+PI*.2,a+PI*.2,a].map((u,k)=>[x+.57*cos(u),4.08+(k>1?.033:0),z+.57*sin(u)]),ink);
      }
      for(const i of [0,1,2,3])box(x,.59+.76*i,z+.538-i*.052,.13,.24,.047,ink,.38);
      return mesh('Breakwater • signal house and village');
    }

    function cutter(uniforms,accent) {
      const {quad,tri,box,mesh}=coastBatch(uniforms);
      for(const side of [-1,1]) {
        const z=side*.19;
        quad([-.95,.26,z],[.98,.26,z],[.71,-.05,z],[-.71,-.05,z],0x275473);
        quad([-.95,.26,z+.001*side],[.98,.26,z+.001*side],[.92,.186,z+.001*side],[-.89,.186,z+.001*side],accent);
      }
      box(0,.06,0,1.53,.16,.37,0xffecd0);
      box(-.18,.24,0,.031,2.14,.036,0xa07143);
      tri([-.15,2.35,0],[.79,.44,0],[-.15,.38,.18],0xfff6d9,1.51);
      tri([-.15,2.35,0],[-.15,.38,.18],[-.15,.42,0],0xffefcc);
      tri([-.25,2.04,0],[-.255,.42,.08],[-.94,.358,0],0xfff8f0,1.13);
      tri([-.20,2.38,0],[-.20,2.16,0],[-.62,2.32,0],accent);
      return mesh('Lateen sail');
    }

    function createExterior() {
      const hours=new T.Vector4(1,0,0,0);
      const uniforms={weather:{value:windMap()},clockTime:{value:0},hours:{value:hours},
        skiff:{value:new T.Vector2()},yacht:{value:new T.Vector2()}};
      function layer(geo,frag,side=T.FrontSide){
        const mesh=new T.Mesh(geo,new T.ShaderMaterial({uniforms,vertexShader:vertex,fragmentShader:frag,side}));
        mesh.frustumCulled=false;
        return mesh;
      }
      const sky=layer(new T.SphereGeometry(3400,24,12),skyShader,T.BackSide);
      sky.renderOrder=12;
      sky.material.depthWrite=false;
      const sea=new T.Group();
      const surface=layer(new T.PlaneGeometry(4200,1200).rotateX(-PI/2),waterShader,T.DoubleSide);
      surface.position.set(0,level,-605.47);
      surface.renderOrder=11;
      const first=cutter(uniforms,0xff553c),second=cutter(uniforms,0xe69a38);
      second.scale.setScalar(1.32);
      sea.add(surface,harbour(uniforms),first,second);
      function update(camera,t) {
        sky.position.copy(camera.position);
        uniforms.clockTime.value=t;
        first.position.set(-.81+3.08*sin(.041*t),level+.032*sin(1.7*t),-19+.55*sin(.053*t));
        second.position.set(17.04-2.01*sin(.035*t),level+.044*sin(1.4*t+.95),-31.2);
        first.rotation.z=.039*sin(1.32*t);second.rotation.z=-.03*sin(1.44*t);
        uniforms.skiff.value.set(first.position.x,first.position.z);
        uniforms.yacht.value.set(second.position.x,second.position.z);
      }
      return {sea,sky,update,setMoodExterior(m,weights){hours.fromArray(weights);}};
    }
    return {createExterior};
  };
})();
