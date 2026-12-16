#version 300 es
precision highp float;
in vec2 uv;
out vec4 frag;
uniform sampler2D sky,bank,boat,deck,branch,street,depthMap,normalMap;
uniform float t,ratio,alley;
uniform vec2 pan,spot;
uniform vec3 lamp[3];
vec3 over(vec3 c,sampler2D tex,vec2 p){
 if(any(lessThan(p,vec2(0)))||any(greaterThan(p,vec2(1))))return c;
 vec4 b=texture(tex,p);return mix(c,b.rgb,b.a);
}
vec3 river(){
 // Six composited planes. The far plate has a reflected bleed strip beneath the ridge.
 vec2 f=vec2(min(.876,ratio/.75),.988);
 vec2 a=(uv-.5)*f+.5;
 vec2 s=a-pan*vec2(.017,.004);
 vec3 c=texture(sky,s/vec2(1,.45)).rgb;
 vec2 b=a-pan*vec2(.053,.005);
 float water=smoothstep(.638,.675,b.y);
 float r=sin(uv.y*318.+t*2.4+sin(uv.x*21.+t*.24))+sin(uv.y*460.-t*1.8);
 b.x+=water*(r*.00165-pan.x*(b.y-.637)*.032);
 b.y+=r*water*.00069;
 vec4 coast=texture(bank,vec2(b.x,(b.y-.25)/.75));
 c=mix(c,coast.rgb,coast.a);
 c*=vec3(.95,.955,1.04);
 c+=vec3(.14,.086,.04)*smoothstep(.63,1.,c.r)*(.9+.6*sin(42.*b.x+t*2.+60.*b.y));
 // Boat, then its inverted ripple reflection.
 vec2 wh=vec2(.26,.26*ratio*.50);
 vec2 bp=(uv-vec2(.74+.12*sin(t*.108)+.097*pan.x,.702+.002*sin(t*2.)+.007*pan.y))/wh+vec2(.5,1);
 c=over(c,boat,bp);
 if(bp.y>1. && bp.y<2.){
   vec3 ref=over(c,boat,vec2(bp.x+.03*r,2.-bp.y));
   c=mix(c,ref,.32*(2.-bp.y));
 }
 vec2 floorUV=vec2((uv.x-.5)/1.52+.5-.149*pan.x,(uv.y-.735-pan.y*.008)/.275);
 c=over(c,deck,floorUV);
 vec2 flowers=vec2((1.-uv.x+.205+.142*pan.x)/1.03,(uv.y+.047+.011*pan.y+.003*sin(t*1.5+uv.x*7.))/(ratio*.30));
 return over(c,branch,flowers);
}
vec3 lightAt(vec2 pos,vec3 n,float z,float power){
 vec2 v=(pos-uv)*vec2(ratio,1.);
 float dd=dot(v,v);
 float atten=exp(-dd*51.);
 vec3 dir=normalize(vec3(v,.092));
 float diff=max(0.,dot(n,dir));
 float shine=pow(max(0.,dot(n,normalize(dir+vec3(0,0,1)))),19.);
 return power*vec3(1.,.53,.19)*(atten*(.19+.81*diff+.28*shine)*(.7+.3*z)+.36*exp(-dd*580.));
}
vec3 lane(){
 vec2 sz=vec2(min(1.,ratio/.5625),min(1.,.5625/ratio))*.955;
 vec2 p=(uv-.5)*sz+.5;
 vec2 move=pan*vec2(.028,.017);
 float z=texture(depthMap,p).r;
 vec2 q=p-(z-.43)*move;
 z=texture(depthMap,q).r;
 q=p-(z-.43)*move;
 vec3 color=texture(street,q).rgb;
 vec3 n=normalize(texture(normalMap,q).rgb*2.-1.);
 vec3 add=lightAt(spot,n,z,1.);
 for(int i=0;i<3;i++)add+=lightAt(lamp[i].xy,n,z,lamp[i].z*(.82+.035*sin(t*5.+float(i))));
 return color*vec3(.76,.81,.95)+(.24+color*.94)*add+vec3(1.,.62,.21)*.23*smoothstep(.58,.94,color.r);
}
void main(){
 vec3 c=alley>.5?lane():river();
 c*=1.025-.39*dot(uv-.5,uv-.5);
 frag=vec4(c,1);
}