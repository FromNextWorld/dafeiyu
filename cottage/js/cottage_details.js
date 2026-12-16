// World coordinates in metres. Keep all collision hulls, interaction targets and seat heights.
(function () {
  'use strict';
  window.__t667u_mods['js/cottage_details.js'] = function () {
    const T = window.__t667u_req('vendor/three/three.module.js');
    const V = (x,y,z) => new T.Vector3(x,y,z);
    const tau = Math.PI * 2, {sin,cos,pow,abs} = Math;
    const round = (v, exponent) => Math.sign(v)*pow(abs(v), exponent);

    // Bake transforms into one indexed buffer per finish and area. CPU meshes stay available for
    // the first-person picker and occlusion. Never batch pickups, TV, cooker, lamp or removable ceiling.
    function batchStatic(scene, meshes) {
      const buckets = new Map();
      scene.updateMatrixWorld(true);
      for (const mesh of meshes) {
        const {name,material,geometry:g} = mesh;
        if (!mesh.visible || !mesh.userData.t665u_group || material.transparent ||
            !g.attributes.uv || !g.attributes.normal || !/^(A0[123]|B0|C0[1-5]|D0[1356]|E0[235678])/.test(name) ||
            name.includes('_A_front_blue_dot')) continue;
        const key = name.slice(0,3) + ':' + material.id;
        if (!buckets.has(key)) buckets.set(key,[]);
        buckets.get(key).push(mesh);
      }
      for (const [key, parts] of buckets) {
        if (parts.length < 2) continue;
        const count = parts.reduce((n,m) => n + m.geometry.attributes.position.count, 0);
        const pos = new Float32Array(count*3), norm = new Float32Array(count*3), uv = new Float32Array(count*2);
        const index = [], v = new T.Vector3();
        let base = 0;
        for (const m of parts) {
          const {index:idx, attributes:a} = m.geometry;
          const normal = new T.Matrix3().getNormalMatrix(m.matrixWorld);
          for (let i=0; i<a.position.count; i++) {
            v.fromBufferAttribute(a.position,i).applyMatrix4(m.matrixWorld).toArray(pos,(base+i)*3);
            v.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal).toArray(norm,(base+i)*3);
            uv[(base+i)*2]=a.uv.getX(i);
            uv[(base+i)*2+1]=a.uv.getY(i);
          }
          for (let i=0; i<(idx?.count ?? a.position.count); i++) index.push(base+(idx ? idx.getX(i) : i));
          base += a.position.count;
          m.visible = false;
          m.userData.batched = true;
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position',new T.BufferAttribute(pos,3));
        g.setAttribute('normal',new T.BufferAttribute(norm,3));
        g.setAttribute('uv',new T.BufferAttribute(uv,2));
        g.setIndex(index);
        const batch = new T.Mesh(g,parts[0].material);
        batch.name = 'cottage:' + key;
        batch.onBeforeRender=parts[0].onBeforeRender;
        batch.castShadow=parts[0].castShadow;
        scene.add(batch);
      }
    }

    function furnish(scene, meshes, fx) {
      const pos=[], norm=[], rgb=[], indices=[];
      const cream=0xfff2da, flax=0xf6cf91, navy=0x234a82, blue=0x508dbe, aqua=0x83cfde, ice=0xcbebff;
      function add(g, hex, local) {
        const c=new T.Color(hex), p=g.attributes.position;
        const n=g.attributes.normal, v=new T.Vector3();
        const start=pos.length/3;
        for(let i=0;i<p.count;i++){
          v.fromBufferAttribute(p,i);
          if(local) v.applyMatrix4(local);
          pos.push(v.x,v.y,v.z);
          v.fromBufferAttribute(n,i);
          if(local) v.transformDirection(local);
          norm.push(v.x,v.y,v.z);
          const shade=g.userData.shade?.[i] ?? 1;
          rgb.push(c.r*shade,c.g*shade,c.b*shade);
        }
        for(let i=0;i<(g.index?.count??p.count);i++) indices.push(start+(g.index?g.index.getX(i):i));
        g.dispose();
      }
      const pose=(x,y,z,pitch=0,yaw=0,roll=0)=>new T.Matrix4()
        .makeRotationFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')).setPosition(x,y,z);
      function bead(center, radii, color, local, angle=0) {
        const g=new T.SphereGeometry(1,10,6);
        g.scale(...radii).rotateZ(angle).translate(...center);
        add(g,color,local);
      }
      function cord(points,r,color,local,closed=false,segments=points.length*2) {
        const path=new T.CatmullRomCurve3(points.map(p=>V(...p)),closed);
        add(new T.TubeGeometry(path,segments,r,5,closed),color,local);
      }
      function loop(count,map) {
        return Array.from({length:count},(_,i)=>map(i*tau/count));
      }
      function shell(w,h,fn,hex,local) {
        // A closed ring of vertices at each latitude, with no duplicated UV seam.
        const xyz=[], faces=[], shade=[];
        for(let j=0;j<=h;j++) for(let i=0;i<w;i++) {
          const [x,y,z,light=1]=fn(i*tau/w,(j/h-.5)*Math.PI);
          xyz.push(x,y,z);shade.push(light);
          const k=j*w+i,next=j*w+(i+1)%w;
          if(j<h) faces.push(k,k+w,next,next,k+w,next+w);
        }
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
        g.setIndex(faces);
        g.computeVertexNormals();
        g.userData.shade=shade;
        add(g,hex,local);
      }
      const original=prefix=>meshes.find(m=>m.name.startsWith(prefix));
      // A boxed cushion with gathered corners, piping, pick stitches and an appliqué.
      function pillow(matrix, color, accent, whale) {
        const outline=(u,v=0)=>{
          const a=round(cos(v),.55), x=round(cos(u),.49), y=round(sin(u),.49);
          const crease=pow(abs(x*y),5);
          return [.21*x*a, .195*y*a, .083*round(sin(v),.8)*(1-.32*crease), 1-.2*crease];
        };
        shell(44,20,outline,color,matrix);
        cord(loop(56,u=>outline(u).slice(0,3)),.006,accent,matrix,true,80);
        for (let i=0;i<40;i++) {
          const stitch=u=>outline(u,.51).slice(0,3);
          cord([stitch(i*tau/40+.019),stitch(i*tau/40+.099)],.0018,cream,matrix,false,1);
        }
        if(!whale)return;
        bead([-.027,-.013,.079],[.099,.065,.016],cream,matrix);
        bead([-.024,.002,.081],[.105,.054,.017],navy,matrix);
        bead([.082,.018,.085],[.051,.022,.011],navy,matrix,.92);
        bead([.116,.044,.084],[.042,.017,.009],navy,matrix,.22);
        bead([.084,.064,.085],[.033,.016,.008],navy,matrix,-1.22);
        bead([.005,-.033,.096],[.038,.014,.007],blue,matrix,-.55);
        cord([[-.088,.009,.097],[-.077,.002,.10],[-.066,.009,.10]],.0035,cream,matrix);
        bead([-.095,-.01,.097],[.011,.005,.004],0xff9289,matrix);
        for(const [x,y,r] of [[-.081,.085,.011],[-.049,.119,.014],[-.03,.082,.006]]) {
          cord(loop(10,t=>[x+cos(t)*r,y+sin(t)*r,.083]),.0024,cream,matrix,true,12);
        }
      }
      for (const m of meshes) {
        if (/^B01-05_(cloud_|side_cushion_W_)|^B06-01_square/.test(m.name)) m.visible=false;
      }
      // Scallop bolsters, tapering towards the seat so the centre and the north saddle stay clear.
      function fan(matrix,hex) {
        shell(40,20,(u,v)=>{
          const t=(1+sin(v))*.5;
          const x=cos(u)*cos(v)*(.65+t*.6), y=sin(v);
          const a=Math.atan2(x,y+1.28);
          const flute=pow(.5+.5*cos(a*24),2);
          return [.285*x,.201*y+.026*flute*t,.14*sin(u)*cos(v)*(.85+.18*flute),.66+.34*flute];
        },hex,matrix);
        // Each pleat has a shaded welt following the same curved shell.
        for(const a of [-.47,-.22,0,.22,.47]){
          const seam=[];
          for(let j=0;j<=13;j++){
            const v=-.64+j*.157, t=(1+sin(v))*.5, u=Math.acos(a);
            const x=a*cos(v)*(.65+t*.6), y=sin(v);
            const flute=pow(.5+.5*cos(Math.atan2(x,y+1.28)*24),2);
            seam.push([.285*x,.201*y+.026*flute*t,.14*sin(u)*cos(v)*(.85+.18*flute)+.001]);
          }
          cord(seam,.0025,cream,matrix,false,16);
        }
        bead([0,-.109,.124],[.026,.023,.013],flax,matrix);
      }
      fan(pose(2.55,.504,-3.265,-.27,.63,.18),0xffcfac);
      fan(pose(3.89,.496,-3.27,-.24,-.55,-.15),0xffcfac);
      fan(pose(4.06,.454,-2.92,-.39,-1.20,-.1),0x9ec8dd);
      pillow(pose(2.806,.502,-3.019,-.40,.40,.18),0x78b5d6,cream,true);
      pillow(pose(2.436,.483,-2.805,-.42,1.30,.09),0xffeace,blue,false);
      // Trace the loaded rim from outside to follow its non-elliptic padded profile.
      const rim=original('B01-06a');
      if (rim) {
        rim.updateWorldMatrix(true,false);
        const ray=new T.Raycaster();
        const ring=loop(144,u=>{
          const dir=V(cos(u),0,sin(u));
          const start=V(3.25,.152,-3.04).addScaledVector(dir,1.6);
          ray.set(start,dir.negate());
          const hit=ray.intersectObject(rim,false)[0];
          return hit?.point.toArray() ?? [3.25+cos(u)*1.27,.152,-3.04+sin(u)*.895];
        });
        cord(ring,.008,blue,null,true,166);
        cord(ring.map(([x,y,z])=>[x,y+.011,z]),.004,cream,null,true,166);
      }
      // A continuous drape. Baked simplification left the old throw inside the
      // seat and the piping. Follow the front edge, then curl down over it.
      const blanket=original('B06-05');
      if (rim && blanket) {
        const vertices=[], uv=[], faces=[], width=32, depth=25;
        const ray=new T.Raycaster();
        blanket.updateWorldMatrix(true,false);
        const inverse=blanket.matrixWorld.clone().invert();
        for(let i=0;i<=width;i++){
          const u=i/width, x=2.523+.462*u, wave=sin(u*28)+.45*cos(u*15);
          ray.set(V(x,.152,-1.8),V(0,0,-1));
          const front=ray.intersectObject(rim,false)[0]?.point.z ?? -2.25;
          const edge=front+.025+.006*wave;
          const top=.361-.022*pow(abs(u-.56)*1.8,2)+.005*wave;
          const curve=new T.CatmullRomCurve3([
            V(x,top-.008,-2.72+.009*wave),V(x,top,-2.48),
            V(x,top,front-.124),V(x,top-.018,front-.063),
            V(x,.28,edge-.011),V(x,.19,edge),V(x,.082+.006*wave,edge+.003)
          ]);
          for(let j=0;j<=depth;j++){
            const v=j/depth, k=i*(depth+1)+j;
            const p=curve.getPointAt(v);
            if(j===depth && i%2===0) {
              const a=p.toArray();
              cord([a,[a[0]+.004,a[1]-.029,a[2]+.005]],.0038,cream,null,false,1);
            }
            vertices.push(...p.applyMatrix4(inverse).toArray());
            uv.push(u,v);
            if(i<width && j<depth) faces.push(k,k+1,k+depth+1,k+1,k+depth+2,k+depth+1);
          }
        }
        const drape=new T.BufferGeometry();
        drape.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
        drape.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
        drape.setIndex(faces);
        drape.computeVertexNormals();
        blanket.geometry=drape;
      }
      // Double braided rug binding, and a matching thin cord on the game cushion.
      function binding(x,z,y,r,thick,color){
        cord(loop(80,u=>[x+cos(u)*r,y,z+sin(u)*r]),thick,color,null,true,128);
      }
      binding(3.25,-2.85,.009,1.687,.009,blue);
      binding(3.25,-2.85,.010,1.672,.006,cream);
      binding(4.95,-3.6,.041,.396,.005,ice);

      // A little model boat in the open bay between E09 and the picture frame.
      const shelf=pose(.59,.552,-4.853,0,.18,0);
      add(new T.BoxGeometry(.188,.015,.061).translate(0,.007,0),navy,shelf);
      bead([0,.056,0],[.163,.045,.049],blue,shelf);
      bead([0,.076,0],[.177,.021,.052],cream,shelf);
      cord([[0,.024,0],[0,.36,0]],.005,0xbe8750,shelf);
      for(let i=0;i<4;i++)bead([-.08+i*.052,.057,.046],[.008,.008,.008],flax,shelf);
      function sail(x,y,top,color) {
        const shape=new T.Shape();
        shape.moveTo(.009*Math.sign(x),y);
        shape.lineTo(x,y+.005);
        if(top-y>.065) shape.quadraticCurveTo(x*.25,top-.07,.009*Math.sign(x),top);
        else shape.lineTo(.009*Math.sign(x),top);
        shape.closePath();
        add(new T.ExtrudeGeometry(shape,{depth:.003,bevelEnabled:false,curveSegments:6}),color,shelf);
      }
      sail(-.146,.106,.303,cream);
      sail(.127,.106,.329,aqua);
      sail(-.074,.326,.366,0xef7559);
      // A small stoneware vase of chamomile on the other side of the frame.
      const vase=pose(1.396,.551,-4.85);
      bead([0,.075,0],[.075,.085,.075],0x3987a4,vase);
      add(new T.CylinderGeometry(.038,.048,.068,16).translate(0,.145,0),0x3987a4,vase);
      add(new T.TorusGeometry(.04,.005,5,18).rotateX(Math.PI/2).translate(0,.18,0),flax,vase);
      for (const [x,y,z] of [[-.076,.298,.033],[.032,.391,-.03],[.095,.30,.023],[-.041,.36,-.042],[.007,.273,.065]]) {
        cord([[0,.147,0],[x*.4,.24,z*.4],[x,y,z]],.0027,0x60895c,vase);
        for(let k=0;k<7;k++) {
          const t=k*tau/7;
          bead([x+.025*cos(t),y+.025*sin(t),z],[.018,.009,.006],cream,vase,t);
        }
        bead([x,y,z+.005],[.016,.016,.012],0xf5aa38,vase);
      }
      // Beaded panel doors, eased edges and brass caps. Everything below joins
      // the existing detail buffer and keeps the original walk and tabletop surfaces.
      const brass=0xe4ad63, birch=0xcc9364, pearl=0xe2f0ed, ocean=0x347ba2;
      const bar=(x,y,z,w,h,d,c)=>add(new T.BoxGeometry(w,h,d).translate(x,y,z),c);
      const line=(a,b,r,c)=>cord([a,b],r,c,null,false,1);
      for(const x of [1.65,3.30,4.95]){
        bar(x,.092,-5.381,.067,.075,.021,blue);
        bar(x,2.695,-5.381,.067,.087,.021,blue);
        for(const dx of [-.019,.019])line([x+dx,.12,-5.388],[x+dx,2.65,-5.388],.0047,0xa4cddd);
        for(const y of [.143,2.653])bar(x,y,-5.38,.062,.014,.017,brass);
      }
      line([.08,.068,-5.38],[6.52,.068,-5.38],.009,0xa37251);
      line([.07,2.72,-5.37],[6.53,2.72,-5.37],.014,brass);
      for(const side of [-1,1]){
        const u=a=>3.3+side*(3.3-a);
        // Double rope and a shell-coloured tassel at the gathered waist.
        for(const h of [1.078,1.119]){
          cord([[u(.015),h+.024,-5.178],[u(.161),h-.015,-5.112],[u(.333),h,-5.113],[u(.375),h+.009,-5.19]],.009,flax);
        }
        for(const k of [0,1]){
          const x=u(.33+k*.032), y=.952-k*.076;
          cord([[u(.298),1.112,-5.113],[u(.319+k*.023),1.044,-5.09],[x,y,-5.094]],.0055,brass);
          bead([x,y,-5.094],[.021,.022,.021],brass);
          add(new T.CylinderGeometry(.012,.029,.077,9).translate(x,y-.048,-5.094),k?ocean:ice);
        }
        // Continuous skirting and picture rail bracketing the illustrated plaster.
        for(const [h,r,c] of [[.066,.018,pearl],[.536,.014,ocean],[.56,.006,flax],[2.704,.019,birch]]){
          line([u(.015),h,-.02],[u(.015),h,-5.36],r,c);
          if(side<0)line([.024,h,-.019],[6.576,h,-.019],r,c);
        }
      }
      for(const [z,w] of [[-2.8,.596],[-3.4,.596],[-3.9,.396]]){
        for(const dz of [-1,1]){
          const s=z+dz*(w*.5-.062);
          bar(.604,.72,s,.011,1.168,.029,pearl);
          line([.611,.15,s],[.611,1.299,s],.004,0x749baf);
        }
        for(const y of [.151,1.29]){
          bar(.604,y,z,.011,.034,w-.098,pearl);
          line([.611,y,z-w*.5+.06],[.611,y,z+w*.5-.06],.004,0x81a4b6);
        }
        // A louvered vent above each recessed door panel.
        for(let j=0;j<3;j++){
          bar(.607,1.146-j*.051,z,.012,.022,w*.49,0x84a8b4);
          bar(.615,1.155-j*.051,z,.012,.011,w*.49,pearl);
        }
      }
      for(const [z0,z1,y] of [[-4.1,-2.50,1.393],[-2,-.30,.838]]){
        line([.601,y,z0],[.601,y,z1],.012,birch);
        line([.6,y-.022,z0],[.6,y-.022,z1],.005,0xf7c687);
      }
      for(const [x1,x2,y,z] of [[.10,2,.542,-4.699],[5.25,6.25,.64,-4.769]]){
        line([x1,y,z],[x2,y,z],.011,birch);
        line([x1,y-.017,z],[x2,y-.017,z],.004,flax);
      }
      for(const x of [.11,.726,1.385,1.993]){
        line([x,.066,-4.694],[x,.526,-4.694],.007,pearl);
        for(const y of [.084,.508])bead([x,y,-4.687],[.008,.008,.005],brass);
      }
      // Two inset drawers under the whale stand, clear of the toys above.
      for(const x of [5.51,5.989]){
        bar(x,.464,-4.81,.467,.172,.033,0x79b1c9);
        bar(x,.464,-4.791,.438,.142,.011,0xb0d4de);
        bead([x,.462,-4.77],[.026,.026,.019],brass);
      }
      // Porcelain and blue thread echo the colours of the sailboat. The flat
      // inlay occupies the empty half of the table, well clear of the rice bowl.
      const inlay=pose(3.349,.330,-1.554,-Math.PI*.5,-.09);
      add(new T.CircleGeometry(.162,44),ocean,inlay);
      for(const [r,hex] of [[.159,flax],[.149,cream],[.139,aqua]]){
        cord(loop(42,t=>[r*cos(t),r*sin(t),.0014]),.0023,hex,inlay,true,50);
      }
      for(let j=0;j<4;j++){
        const w=.084+.01*j,h=-.077+j*.022;
        cord([[-w,h,.002],[-.035,h+.008,.002],[.026,h-.006,.002],[w,h+.003,.002]],.0028,j%2?aqua:ice,inlay);
      }
      bead([.068,.074,.002],[.024,.024,.002],flax,inlay);
      cord([[-.018,-.005,.002],[-.018,.103,.002]],.002,cream,inlay);
      bead([-.009,.006,.002],[.073,.013,.0025],navy,inlay);
      function printSail(a,b,c,hex){
        const shape=new T.Shape([a,b,c].map(v=>new T.Vector2(...v)));
        add(new T.ShapeGeometry(shape).translate(0,0,.002),hex,inlay);
      }
      printSail([-.012,.096],[-.012,.024],[.055,.025],cream);
      printSail([-.025,.078],[-.025,.024],[-.069,.024],ice);
      printSail([-.018,.104],[-.018,.085],[-.062,.1],0xfe9572);
      for(const [rx,rz,y,r,hex] of [[.523,.347,.313,.0077,birch],[.511,.336,.328,.0032,flax]]){
        const edge=[];
        for(let i=0;i<4;i++){
          const x=3.05+(i===0||i===3?1:-1)*(rx-.113);
          const z=-1.55+(i<2?1:-1)*(rz-.113);
          for(let j=0;j<=6;j++){
            const a=(i+j/6)*Math.PI*.5;
            edge.push([x+.113*cos(a),y,z+.113*sin(a)]);
          }
        }
        // Independent tangent segments keep the long sides straight.
        for(let i=0;i<edge.length;i++)line(edge[i],edge[(i+1)%edge.length],r,hex);
      }
      for(const x of [2.628,3.472])for(const z of [-1.787,-1.313]){
        bar(x,.061,z,.059,.083,.059,ocean);
        bar(x,.104,z,.058,.008,.058,flax);
      }
      const g=new T.BufferGeometry();
      for (const [key,data] of [['position',pos],['normal',norm],['color',rgb]]) g.setAttribute(key,new T.Float32BufferAttribute(data,3));
      g.setIndex(indices);
      const material=new T.ShaderMaterial({
        side:T.DoubleSide, vertexColors:true, uniforms:fx.sharedUniforms,
        glslVersion:T.GLSL3,
        vertexShader:`
          out vec3 tint,p,n;
          void main(){tint=color;p=position;n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader:`
          precision highp float;
          in vec3 tint,p,n;
          out vec4 result;
          ${fx.surfaceShader}
          void main(){
            // Keep the batch. Let the same world lighting and depth map reach
            // the folded pillows, piping, cuff and inlay as the surrounding room.
            bool upholstery = p.z< -2.03 && p.z> -3.98 && p.x>1.94 && p.x<4.58;
            float base=upholstery ? .69+.37*smoothstep(.323,.51,p.y) : .99;
            vec3 alb=tint*base;
            vec3 col=shadeRoomSurface(alb,vec3(1.03),vec3(0.),p,n,p.xy,
              upholstery?3.:2.);
            result=vec4(col,1.);
          }`
      });
      const detail=new T.Mesh(g,material);
      detail.name='Cottage_sewing_and_window';
      detail.castShadow=true;
      scene.add(detail);
    }
    return { furnish,batchStatic };
  };
})();