'use strict';
// GLSL for the WebGL2 renderer. Every program is compiled per world with T
// set to 0 (Seoul), 1 (ocean), 2 (orbit) or 3 (garage studio). What differs
// between the courses of one world comes in through the c... uniforms.
const vtShaders = (() => {
  const head = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;precision highp sampler2DShadow;
`;
  const frameBlock = `
layout(std140) uniform Frame{
 mat4 VP,PVP,SVP;
 vec4 eye,cr,cu,cf,sun,sunC,ambU,ambD,fog,run,fx,res,ru,ed;
 vec4 car[4];vec4 cc[4];vec4 cLay,cTun;vec4 kp;
 // cLay: length, first jump, jump period, length of a pad cell; cTun: underpass from, to, rain
 // cBand: from, to, side, soft edge; cPad: lane, kind, from; cSky: colours of the light mood
 vec4 cBand[8],cPad[16],cSky[8],cGate,cLane[3];
 // Wheels, see gl-cars.js: cw[car*4+wheel]: s, x, load, angle; cm[car]: speed, slip, metres in the air, half a tyre
 // cs: places of the sharp shadow pictures of single cars
 vec4 cw[16],cm[4],cs[3];
};
const float LIFT=6.,SEA=-30.;
#define LEN cLay.x
float sat(float x){return clamp(x,0.,1.);}
vec3 sat(vec3 x){return clamp(x,0.,1.);}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float band(float s,float a,float b,float w){return smoothstep(a,a+w,s)*(1.-smoothstep(b-w,b,s));}
float isle(float s){return mod(s-cLay.y,cLay.z);}
bool under(float s){float q=mod(s,LEN);return q>cTun.x&&q<cTun.y;}
float bands(float q,float side){float r=0.;for(int i=0;i<8;i++)if(cBand[i].z*side>0.)r=max(r,band(q,cBand[i].x,cBand[i].y,cBand[i].w));return r;}
float river(float s,float side){return bands(mod(s+400.,LEN)-400.,side);}
`;
  const track = `
uniform highp sampler2D uTab;
struct Fr{vec3 c,r,u,f;vec4 b;};
Fr frameAt(float s){
 float q=max((s+240.)*.5,0.),fi=floor(q),k=q-fi;int i=int(fi);
 ivec2 a=ivec2(i&1023,(i>>10)*2),b=ivec2((i+1)&1023,((i+1)>>10)*2),d=ivec2(0,1);
 vec4 A=mix(texelFetch(uTab,a,0),texelFetch(uTab,b,0),k),B=mix(texelFetch(uTab,a+d,0),texelFetch(uTab,b+d,0),k);
 float ch=cos(A.w),sh=sin(A.w),cl=cos(B.x),sl=sin(B.x);Fr o;
 o.f=vec3(sh,0.,ch);vec3 r=vec3(ch,0.,-sh);
 o.r=r*cl-vec3(0.,sl,0.);o.u=vec3(0.,cl,0.)+r*sl;o.c=A.xyz-eye.xyz;o.b=B;return o;}
void upright(inout Fr f){f.r=vec3(f.f.z,0.,-f.f.x);f.u=vec3(0.,1.,0.);}
`;
  // Shared fragment helpers: sky lookup, haze, shadow map, dither
  const shade = `
uniform sampler2D uNoise,uNorm,uPano;
uniform sampler2DShadow uShadow;
float ign(vec2 p){p+=5.588238*mod(floor(eye.w*60.),64.);return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 panoUV(vec3 d){
 float az=atan(d.x,d.z)-sunC.w;az-=6.2831853*floor(az/6.2831853+.5);
 float el=asin(clamp(d.y,-1.,1.));
#if T==0
 return vec3(.5+az/1.9,.83-el/.542,el);
#else
 return vec3(.5+az/2.3,.933-el*.933/.858,el);
#endif
}
#if T==0
vec3 skyCol(vec3 d,float lod){
 vec3 p=panoUV(d);float up=max(p.z,0.);
 vec3 c=textureLod(uPano,vec2(p.x,clamp(p.y,.012,.985)),lod).rgb;
 c=(c*c*2.4+c*.55)*cSky[1].w;
 vec3 hi=mix(cSky[3].rgb,cSky[4].rgb,sat((up-.5)*1.4));
 c=mix(c,hi,smoothstep(.31,.44,up));
 c+=cSky[1].rgb*exp(-up*7.5)+cSky[2].rgb*exp(-up*2.6);
 return c;}
#elif T==1
vec3 skyCol(vec3 d,float lod){
 vec3 p=panoUV(d);float up=max(p.z,0.);
 vec3 c=textureLod(uPano,vec2(p.x,clamp(p.y,.01,.925)),lod).rgb;
 c=mix(c,cSky[1].rgb,smoothstep(.72,.95,up));
 float g=max(dot(d,sun.xyz),0.);
 c=c*cSky[0].rgb+cSky[2].rgb*(pow(g,14.)*.2+pow(g,160.)*.75)*cSky[2].w;
 c=mix(cSky[3].rgb,c,smoothstep(-.005,.05,up)*(1.-cSky[0].w)+cSky[0].w);
 return c;}
#elif T==2
uniform sampler2D uEarth;
#define EC cSky[0].xyz
vec3 yawed(vec3 d){float c=cos(sunC.w),s=sin(sunC.w);return vec3(d.x*c-d.z*s,d.y,d.x*s+d.z*c);}
vec3 earth(vec3 d,vec3 C,float lod,out float cover){
 // Unit sphere seen from 1.17 radii
 const float D=1.17;float b=dot(d,C)*D,h2=D*D-b*b,edge=1.-sqrt(max(h2,0.));
 cover=0.;vec3 air=vec3(0.);
 vec3 L=yawed(sun.xyz);
 float side=pow(sat(dot(normalize(d-C*dot(d,C)+1e-5),normalize(L-C*dot(L,C)))*.5+.5),2.);
 if(b>0.)air=cSky[1].rgb*exp(-max(-edge,0.)*26.)*(.35+1.9*side)+vec3(1.,.5,.2)*exp(-max(-edge,0.)*60.)*pow(side,9.)*1.6;
 if(b>0.&&edge>0.){
  float t=b-sqrt(1.-h2);vec3 n=d*t-C*D;
  vec3 ax=normalize(cross(vec3(.25,.95,.2),C)),ay=cross(C,ax);
  vec2 uv=vec2(dot(n,ax),dot(n,ay));
  uv=uv*(1.+.35*dot(uv,uv))*vec2(.62,.93)+vec2(.36+eye.w*.0006,.45);
  vec3 q=textureLod(uEarth,uv,lod).rgb;
  float day=smoothstep(-.35,.75,dot(-n,C)*.35+side*.75);
  float lum=dot(q,vec3(.3,.6,.1)),city=smoothstep(.08,.3,q.r-q.b*1.25)*cSky[0].w;
  vec3 g=q*mix(cSky[4].rgb,cSky[3].rgb,day)+vec3(1.,.55,.18)*city*(1.6-day);
  g+=vec3(1.,.75,.5)*pow(lum,2.)*side*side*.5;
  float rim=pow(1.-sat(-dot(n,-d)*-1.),3.);
  rim=pow(1.-sat(dot(n,-d)),2.6);
  g=mix(g,cSky[2].rgb*(.4+1.8*side),rim*.85);
  cover=smoothstep(0.,.0016,edge);air=mix(air,g,cover);
 }
 return air;}
vec3 skyCol(vec3 w,float lod){
 vec3 d=yawed(w);float cov;vec3 C=normalize(EC);
 vec3 c=earth(d,C,lod,cov);
 float g=max(dot(w,sun.xyz),0.);
 c+=(1.-cov)*(vec3(1.,.8,.55)*pow(g,1800.)*46.+vec3(1.,.52,.2)*pow(g,90.)*.42)+vec3(1.,.42,.12)*pow(g,14.)*.05;
 return c;}
#else
vec3 skyCol(vec3 d,float lod){
 // Studio soft boxes
 float a=smoothstep(.12,.0,abs(d.y-.55))*smoothstep(.75,.2,abs(d.x+.35));
 float b=smoothstep(.07,.0,abs(d.y-.28))*smoothstep(.9,.3,abs(d.x-.2));
 return vec3(.05,.07,.1)+vec3(1.,.98,.94)*a*2.6+vec3(.6,.85,1.)*b*1.3+vec3(.25,.4,.6)*max(-d.y,0.)*.4;}
#endif
vec3 haze(vec3 c,vec3 P){
 float d=length(P);
#if T==0
 float k=1.-exp(-d*fog.a);
 vec3 f=fog.rgb*(1.+1.3*exp(-abs(P.y)*.03))+vec3(.03,.006,.035)*smoothstep(200.,700.,d);
 return mix(c,f,k);
#elif T==1
 float k=1.-exp(-d*fog.a);
 return mix(c,fog.rgb,k*.86);
#else
 return c;
#endif
}
// Near cars have a sharp picture of their own beside the map: one of 1024, four of 512
float carTile(vec3 p,int k,vec2 t,vec2 o){
 vec2 uv=k==0?vec2(t.x*.5,(t.y+2.)/3.):vec2(.5+(float((k-1)&1)+t.x)*.25,(2.+(float((k-1)>>1)+t.y)*.5)/3.);
 o*=vec2(1.5/2048.,1.5/3072.);p.z-=.00004;
 return .25*(textureLod(uShadow,vec3(uv+o,p.z),0.)+textureLod(uShadow,vec3(uv-o,p.z),0.)+textureLod(uShadow,vec3(uv+vec2(-o.y,o.x)*.6,p.z),0.)+textureLod(uShadow,vec3(uv-vec2(-o.y,o.x)*.6,p.z),0.));}
vec2 tileOf(int i){return i==1?vec2(cs[0].x,cs[1].x):i==2?vec2(cs[0].y,cs[1].y):i==3?vec2(cs[0].z,cs[1].z):vec2(cs[0].w,cs[1].w);}
// near: with the shadows of the cars, for everything on which they can fall
float shadowOf(vec3 P,float bias,bool near){
#if T==1||T==2
 if(fx.y>.5)return 1.;
 vec4 q=SVP*vec4(P,1.);vec3 p=q.xyz*.5+.5;
 if(p.x<0.||p.y<0.||p.x>1.||p.y>1.||p.z>1.)return 1.;
 float r=ign(gl_FragCoord.xy)*6.283,s=0.,k=1.;vec2 o=vec2(cos(r),sin(r));
 // cs: middles of the pictures, across and along the map: four rivals, then one's own car
 if(near){const float H=.49/27.;vec4 m=max(abs(p.x-cs[0]),abs(p.y-cs[1]));vec2 m0=abs(p.xy-cs[2].xy);
 if(max(m0.x,m0.y)<H)k=carTile(p,0,(p.xy-cs[2].xy)*27.+.5,o);
 if(min(min(m.x,m.y),min(m.z,m.w))<H){
  float b=min(min(m.x,m.y),min(m.z,m.w));int i=m.x==b?1:m.y==b?2:m.z==b?3:4;k=min(k,carTile(p,i,(p.xy-tileOf(i))*27.+.5,o));}}
 vec2 e=smoothstep(vec2(.5),vec2(.42),abs(p.xy-.5));p.y*=2./3.;o*=vec2(1.4/2048.,1.4/3072.);
 p.z-=bias;
 s+=textureLod(uShadow,vec3(p.xy+o,p.z),0.)+textureLod(uShadow,vec3(p.xy-o,p.z),0.);
 s+=textureLod(uShadow,vec3(p.xy+vec2(-o.y,o.x)*.5,p.z),0.)+textureLod(uShadow,vec3(p.xy-vec2(-o.y,o.x)*.5,p.z),0.);
 return k*mix(1.,s*.25,e.x*e.y);
#else
 return 1.;
#endif
}
float shadowAt(vec3 P,float bias){return shadowOf(P,bias,false);}
float shadowNear(vec3 P,float bias){return shadowOf(P,bias,true);}
#if T==0
// Pools below the street lamps, or the white hoops of the underpass
vec3 lampLight(float s,float x,float h,vec3 N,vec3 R,vec3 U,vec3 F){
 vec3 c=vec3(0.);
 if(under(s)){float d=mod(s-cTun.x-10.+8.,16.)-8.;return vec3(.55,.8,1.)*(.55*exp(-d*d*.05)+.55);}
 for(int i=0;i<2;i++){float side=i==0?-1.:1.,o=i==0?0.:20.;
  float d=mod(s-o+20.,40.)-20.;vec3 l=vec3(side*6.4-x,8.4-h,-d);float r2=dot(l,l);
  vec3 w=(R*l.x+U*l.y+F*l.z)/sqrt(r2);
  c+=vec3(1.,.6,.27)*max(dot(N,w)*.85+.15,0.)*95./(r2+14.);}
 return c;}
#endif
`;

  const S = {};

  // ---- road surface --------------------------------------------------------
  S.road = {
    vs: `layout(location=0) in vec2 aG;uniform vec4 uX;
out vec4 vS;out vec3 vP,vR,vU,vF;
void main(){
 float i=aG.x,k=max(i-46.,0.),d=-13.+i+k*k*.0205,s=run.x+d;
 Fr f=frameAt(s);float x=mix(uX.x,uX.y,aG.y),h=0.;
 // The inner edge of a forked lane leaves room for the bodywork
 x-=uX.z*f.b.y*1.15*(uX.z<0.?aG.y:1.-aG.y);
 float w=0.;
#if T==1
 // The painted kerb stands 5 cm high: three columns of the grid move to its edge
 float e=(uX.z<0.?aG.y:1.-aG.y)*12.,on=1.-smoothstep(.3,.9,f.b.y);if(e<2.5&&e>.5)x=uX.z*(e<1.5?7.385:7.34);if(e<1.5)w=.05*on;
#endif
 h=max(uX.z,0.)*f.b.y*LIFT+w;w=x+uX.z*f.b.y*14.;
 vS=vec4(s,x,f.b.y,f.b.w);vR=f.r;vU=f.u;vF=f.f;
 vP=f.c+f.r*w+f.u*h;gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec4 vS;in vec3 vP,vR,vU,vF;out vec4 o;
uniform vec4 uX;uniform sampler2D uRefl,uPond,uTrace;uniform sampler2DArray uHull;${GLCars.road}
float aa(float d,float w){return 1.-smoothstep(-w,w,d);}
float line(float x,float c,float h,float w){float d=abs(x-c)-h;return aa(d,w)*min(1.,h/w*1.2);}
float padAt(float s,out float a,out float kind){
 kind=1.;
 float L=cLay.w,k=floor(mod(s,LEN)/L);a=mod(mod(s,LEN),L);
#if T==1
 float I=isle(s),f=smoothstep(198.,328.,I)*(1.-smoothstep(438.,590.,I));
 if(f>.85&&mod(s,58.)<17.){a=62.+mod(s,58.)*24./17.;return 4.;}
 if(I<600.)return 99.;
#endif
 vec4 q=cPad[int(k+.01)];a+=62.-q.z;
 if(q.y<.5||a<62.||a>86.)return 99.;
 kind=q.y;return q.x;}
// Coloured lanes on the last metres before a choice gate
vec3 gateLight(float s,float x,float fw){
 float d=cGate.x-s;if(cGate.w<.5||d<0.||d>30.)return vec3(0.);
 float w,lx;int i;
 if(cGate.y<2.5){i=x<0.?0:1;lx=x-(i==0?-3.6:3.6);w=3.4;}
 else{i=x<-2.3?0:x>2.3?2:1;lx=x-float(i-1)*4.7;w=2.15;}
 float a=1.-smoothstep(w-.1-fw,w-.1+fw,abs(lx)),rim=a*smoothstep(w-.5,w-.25,abs(lx));
 float ch=fract((s+abs(lx)*-.8)*.16-eye.w*2.1);ch=smoothstep(.4,.5,ch)*(1.-smoothstep(.85,.97,ch));
 return cLane[i].rgb*a*(rim*1.5+ch*.9+.12)*smoothstep(30.,18.,d);}
void main(){
 float s=vS.x,x=vS.y,dist=length(vP);vec3 V=-vP/dist,U=normalize(vU),R=normalize(vR),F=normalize(vF);
#if T==1
 if(isle(s)<178.)discard;
#endif
 float fw=max(fwidth(x),1e-4),fs=max(fwidth(s),1e-4);
 vec2 uv=gl_FragCoord.xy*res.zw;float dn=ign(gl_FragCoord.xy);
 float cosv=sat(dot(U,V)),near=1.-smoothstep(30.,130.,dist);
 vec4 n1=texture(uNoise,vec2(x*.11,s*.055)),n2=texture(uNoise,vec2(x*.9,s*.45));
 vec2 bump=texture(uNorm,vec2(x,s)*.42).xy-.5;
 // markings
 float lanes=0.,dash=aa(abs(mod(s,12.)-2.7)-2.7,fs);
 if(uX.z==0.)lanes=max(max(line(x,-4.,.068,fw),line(x,0.,.068,fw)),line(x,4.,.068,fw))*dash;
 else lanes=line(x,uX.z*4.,.068,fw)*dash+line(x,uX.z*-.42,.07,fw)*step(.03,vS.z);
 float edge=max(line(x,-7.18,.085,fw),line(x,7.18,.085,fw));
 float wear=.72+.28*smoothstep(.3,.6,n2.r);
 // contact shadows, brake glow and coloured light below the cars
 vec3 glow,warm;vec2 cd=carLight(s,x+uX.z*vS.z*14.,glow,warm);float ao=1.-cd.x*cd.y;
 float pa,pk,px=padAt(s,pa,pk);float pad=0.;vec3 padc=vec3(0.);
 if(px<90.&&(uX.z==0.||px*uX.z>0.)){
  float lx=x-px,w=pk>1.5?3.4:1.56;pad=aa(abs(lx)-w,fw);
  float run1=fract((pa+abs(lx)*2.7)*.1667-eye.w*2.),ch=smoothstep(.42,.5,run1)*(1.-smoothstep(.86,.98,run1));
  float rim=1.-smoothstep(.05,.16,abs(abs(lx)-w+.12));
  float scan=.75+.25*sin(pa*26.);
  padc=vec3(.0,.055,.16)+vec3(.02,.62,1.)*(ch*2.5*scan+rim*2.4)+vec3(.5,.95,1.)*ch*ch*1.1;
  // The landing side of a ramp is only marked
  if(pk>1.5){pad*=1.-smoothstep(62.,74.,pa);padc=vec3(.10,.05,.0)+vec3(1.,.5,.03)*(ch*1.6*scan+rim*1.8);}
 }
 float start=0.;{float q=mod(s,LEN);if(q<2.)start=1.;}
 // What the tyres left here in the last seconds, see gl-wet.js
#if T==1
 vec2 tr=texture(uTrace,vec2((x+uX.z*vS.z*14.)/44.+.5,s*.00390625)).rg;
#else
 vec2 tr=texture(uTrace,vec2(x*.0625+.5,s*.00390625)).rg;
#endif
 tr*=(1.-smoothstep(170.,225.,s-run.x))*smoothstep(-13.5,-11.,s-run.x);
 float chk=mod(floor(x)+floor(s*1.),2.);
 vec3 c;
#if T==0
 float tun=under(s)?1.:0.;
 // mm: how deep the water stands. A ragged shore out of the noise of the asphalt
 float ws=texture(uPond,vec2(s/LEN,x*.0625+.5)).r,mm=ws*ws*25.,rag=n1.r*.66+n2.g*.34-.5;
 float film=max(smoothstep(.05,.6,mm),.42*tun),lvl=mm+rag*(5.+mm*.35);
 float deep=smoothstep(4.6,7.2,lvl)*(1.-tr.r*.35);
 float pud=max(smoothstep(-.02,.12,rag+.03*sin(s*.13))*.8*film*(1.-tun*.45),smoothstep(1.7,4.4,lvl));
 float dry1=sat(tr.r*(1.15-n2.b*.5))*(1.-deep*.7);pud*=1.-dry1*.85;
 // Ripples from falling drops
 vec2 rip=vec2(0.);float ring=0.;
 if(dist<(fx.y>.5?16.:34.)&&tun<.5&&cTun.z>0.&&run.z<48.){for(int k=0;k<2;k++){
  vec2 p=vec2(x,s)*(k==0?2.1:3.3)+float(k)*7.3,id=floor(p),f=fract(p)-.5;
  float h=h21(id+float(k)*31.),t=fract(eye.w*(1.1+h*.5)+h);vec2 c0=(vec2(h21(id+3.),h21(id+9.))-.5)*.5;
  vec2 v=f-c0;float r=length(v),w=sin((r-t*.42)*46.)*exp(-abs(r-t*.42)*22.)*(1.-t);rip+=v/(r+.03)*w;ring+=max(w,0.)*(1.-t)*.13+exp(-r*r*1100.)*smoothstep(.14,.02,t)*1.3;}
  float seen1=film*(1.-smoothstep(14.,34.,dist))*(1.-smoothstep(24.,48.,run.z));rip*=.6*seen1;ring*=seen1*(1.-smoothstep(12.,45.,run.z));}
 // The film creeps to the lower side; wheels stir it up
 if(dist<30.&&fx.y<.5)rip+=(texture(uNorm,vec2(x*.9+eye.w*.09,s*.37-eye.w*.05)).xy-.5)*.34*pud*(1.-smoothstep(12.,30.,dist));
 if(tr.g>.01)rip+=(textureLod(uNorm,vec2(x*1.7,s*.6+eye.w*.7),dist*.06).xy-.5)*tr.g*1.6;
 float rough=mix(mix(.92,.62,film),.06,pud)*(1.-.8*deep)+.3*dry1;
 vec2 nd=bump*mix(.62,.1,pud)*(1.-.75*deep)+rip*(.12+.5*pud);
 vec3 N=normalize(U+R*nd.x*.55+F*nd.y*.55);
 vec2 off=vec2(nd.x*.075,nd.y*.12)*(.35+.65*near);
 float smear=mix(.34,mix(.045,.014,deep),pud)*(.55+.45*near);vec3 rf=vec3(0.);float w=0.;
 // The sharper the mirror, the fewer looks into it are needed
 int taps=int(fx.y>.5?mix(6.,2.6,pud):mix(10.,4.,pud)+.5);
 for(int i=0;i<taps;i++){float t=(float(i)+.35+dn*.3)/float(taps);float k=1.-t*.78;
  vec2 p=uv+off+vec2(0.,(t*t-.12)*smear);
  rf+=textureLod(uRefl,clamp(p,vec2(.002),vec2(.998)),(1.+t*1.7)*(1.-.75*deep)+rough*3.2).rgb*k;w+=k;}
 rf/=w;rf=min(rf,vec3(9.));
 vec3 amb=textureLod(uRefl,vec2(clamp(.5+x*.03,.1,.9),.52),6.5).rgb;
 vec3 alb=mix(vec3(.018,.021,.028),vec3(.034,.038,.048),n2.b)*(1.-.45*pud)*mix(1.9,1.,film);
 float seam=line(x,0.,.02,fw);
 vec3 li=lampLit(s,x,N,R,U,F)+amb*1.5+vec3(.05,.055,.09)+cSky[0].rgb;
 // Head lights of the followed car
 float hd=s-car[0].x-2.9,hl=x+uX.z*vS.z*14.-car[0].y-car[0].w*hd*.8;
 float hq=max(hd,0.),beam=smoothstep(0.,7.,hd)*exp(-hq*.03)*exp(-hl*hl/(2.6+hq*.42+hq*hq*.004))*(1.-car[0].z);
 li+=vec3(.86,.95,1.)*beam*2.6;
 float mark=max(lanes,edge)*wear*(1.-.35*pud);
 alb=mix(alb,vec3(.55,.6,.66),mark);
 c=alb*li;c+=mark*vec3(.3,.36,.45)*(.12+beam*.5);
 float fr=mix(.2,.5,pud)+mix(.42,.5,pud)*pow(1.-cosv,3.);fr*=mix(.45,1.,film)*(1.-.45*dry1);
 c=mix(c,rf,fr*.12)+rf*fr*mix(vec3(.95,.97,1.),vec3(1.),pud);
 // The skin of the water rises at the shore and catches light; torn water is white
 c+=ring*(amb*1.1+li*.12+rf*.35);c+=rf*deep*(1.-deep)*.7+(amb*.8+li*.09)*tr.g*(.05+.95*n2.g*n2.g*n1.b*1.6)*film*.3;
 c+=glow*(.2+.8*pud)+warm*(.42+.5*pud)*(1.-.72*deep);// deep water mirrors the lamps, it does not glow
 if(start>0.)c=mix(c,vec3(chk)*(.45*li+.25)+rf*.35,.86);
 if(pad>0.)c=mix(c,padc*vec3(.5,.62,.72)+rf*.2,pad);
 c*=1.-ao*.97;c+=glow*ao*.12;
#elif T==1
 float sh=shadowNear(vP,.0009)*cd.y;if(fx.y>.5)sh*=mix(.1,1.,barred(s,x+uX.z*vS.z*14.,vec3(dot(sun.xyz,R),dot(sun.xyz,U),dot(sun.xyz,F))));
 float grain=.82+.36*n2.r;grain*=.94+.12*n1.g;
 vec3 alb=vec3(.155,.172,.215)*grain;
 float tyre=exp(-pow((abs(abs(x)-2.)-.85)*1.6,2.));alb*=1.-.16*tyre*n1.b*1.5;
 alb*=1.-.78*min(tr.r,1.)*(.55+.6*n2.r);
 float cur=smoothstep(7.32,7.36,abs(x));float strp=step(.5,fract(s/7.));
 alb=mix(alb,mix(vec3(.86,.87,.86),vec3(.95,.2,.035),strp),cur*step(vS.z,.98));
 float inner=uX.z!=0.?smoothstep(-.5,-.54,x*uX.z)*step(.03,vS.z):0.;alb=mix(alb,mix(vec3(.86),vec3(.95,.2,.035),strp),inner);
 float joint=aa(abs(mod(s+6.,24.)-12.)-.05,fs)*min(1.,.08/fs);alb*=1.-.55*joint;
 float mark=max(lanes,edge);alb=mix(alb,vec3(.9,.92,.92),mark*wear);
 vec3 N=normalize(U+(R*bump.x+F*bump.y)*.35);
 // Face and ribs of the kerb
 if(abs(x)>7.2){float ax=abs(x),on=cur*(1.-smoothstep(.3,.9,vS.z)),fc=aa(abs(ax-7.362)-.022,fw)*(1.-smoothstep(.3,.9,vS.z)),rb=cos(s*9.);
  N=normalize(N-R*sign(x)*fc*.9+F*sin(s*9.)*.16*on*min(1.,.2/fs));alb*=1.-.35*on*smoothstep(-.7,-1.,rb)*min(1.,.1/fs);alb*=1.-.5*line(ax,7.325,.014,fw)*(1.-smoothstep(.3,.9,vS.z));}
 float nl=max(dot(N,sun.xyz),0.);
 // Take-off zone glows with moving arrows
 float I=isle(s)-cLay.z+1800.;float zone=smoothstep(1726.,1736.,I);
 if(I>1726.){float a=fract((I+abs(mod(x+4.,4.)-2.)*2.2)*.125-eye.w*1.7);float g=smoothstep(.45,.55,a)*(1.-smoothstep(.85,.97,a))*step(abs(x),6.6);
  padc=max(padc,vec3(.0,.42,.80)*g*.85);alb=mix(alb,vec3(.03,.09,.17),.75*zone*step(abs(x),6.7));}
 c=alb*(sunC.rgb*nl*sh+ambU.rgb*(1.-ao*.94));
 vec3 Hh=normalize(V+sun.xyz);c+=sunC.rgb*sh*pow(max(dot(N,Hh),0.),60.)*.07*(1.-ao);
 c+=skyCol(reflect(-V,U),5.)*pow(1.-cosv,5.)*.3*(1.-ao);
 if(start>0.)c=mix(c,vec3(chk*.85+.04)*(sunC.rgb*nl*sh+ambU.rgb),.94);
 c=mix(c,c*.25+padc,pad)+padc*(1.-pad)*zone;
 c+=glow*.16+warm*.1;
#else
 float sh=shadowNear(vP,.0011)*cd.y;if(fx.y>.5)sh*=mix(.1,1.,barred(s,x,vec3(dot(sun.xyz,R),dot(sun.xyz,U),dot(sun.xyz,F))));
 vec2 tuv=vec2(x*.125+.5,s*.0833);
 vec3 tx=texture(uHull,vec3(tuv,3.)).rgb;
 float gl=smoothstep(.0,.6,sin(s*.0077+1.)-.25);// glass sections
 vec2 cell=vec2(mod(x+2.6,5.2)-2.6,mod(s,9.)-4.5);
 float win=gl*aa(max(abs(cell.x)-1.75,abs(cell.y)-3.7),fw*1.5)*step(abs(x),7.4);
 float frame1=gl*aa(max(abs(cell.x)-1.95,abs(cell.y)-3.9),fw*1.5)*(1.-win)*step(abs(x),7.4);
 float rough=mix(.42,.05,win)+.2*(n2.r-.5);
 vec2 nd=(bump*vec2(1.,.28))*mix(.42,.04,win);
 vec3 N=normalize(U+R*nd.x*.5+F*nd.y*.5);
 vec2 off=vec2(nd.x*.05,nd.y*.09);vec3 rf=vec3(0.);float w=0.,smear=mix(.24,.02,win);
 int taps=fx.y>.5?5:9;
 for(int i=0;i<taps;i++){float t=(float(i)+.35+dn*.3)/float(taps);float k=1.-t*.75;
  vec2 p=uv+off+vec2(0.,(t*t-.1)*smear);
  rf+=textureLod(uRefl,clamp(p,vec2(.002),vec2(.998)),1.+sat(rough)*3.4+t*1.4).rgb*k;w+=k;}
 rf=min(rf/w,vec3(12.));
 vec3 alb=tx*vec3(.50,.55,.64)*.95;alb=mix(alb,vec3(.14,.17,.21),frame1);
 float groove=max(max(line(x,-2.6,.07,fw),line(x,2.6,.07,fw)),max(line(x,-6.2,.07,fw),line(x,6.2,.07,fw)));alb*=1.-.7*groove;
 float mark=lanes*wear;float amberL=edge;
 alb=mix(alb,vec3(.86,.9,.95),mark);
 float nl=max(dot(N,sun.xyz),0.);
 c=alb*(sunC.rgb*nl*sh*1.15+ambU.rgb*(1.-ao*.94));
 vec3 Hh=normalize(V+sun.xyz);
 float an=pow(max(1.-abs(dot(Hh,R))*1.6,0.),1.)*pow(max(dot(N,Hh),0.),90.);
 c+=sunC.rgb*sh*an*(.55+.9*win)*(1.-ao);
 float fr=mix(.13,.12,win)+mix(.42,.75,win)*pow(1.-cosv,3.);
 c+=rf*fr*(1.-ao*.8);
 if(win>0.){vec3 d=-V;vec3 below=skyCol(normalize(d-U*.12),1.5);c=mix(c,below*.8+rf*fr+sunC.rgb*sh*an*1.4,win*.86*(1.-ao*.6));}
 c+=vec3(1.,.36,.04)*amberL*2.6+vec3(.1,.8,1.)*frame1*.3;
 float pulse=smoothstep(.93,1.,fract(s/47.-eye.w*1.9))*exp(-pow((abs(x)-6.2)*7.,2.));
 c+=vec3(.15,.85,1.)*pulse*4.;
 // The rail stays hot where a car has slid over it
 {float hot=tr.r*(.35+.95*texture(uNoise,vec2(x*1.9,s*.021)).b);c+=mix(vec3(.02,.34,1.),vec3(.6,.92,1.),hot)*hot*hot*2.2;alb*=1.;}
 c+=glow*.36+warm*.35;
 if(start>0.)c=mix(c,vec3(chk*.8+.02)*(sunC.rgb*nl*sh+ambU.rgb+.3)+rf*.2,.9);
 c=mix(c,padc+rf*.15,pad);
#endif
 c+=gateLight(s,x+uX.z*vS.z*14.,fw);
 o=vec4(haze(c,vP),1.);}`,
  };

  // ---- swept profiles: barriers, rails, underpass, deck sides --------------
  S.sweep = {
    vs: `layout(location=0) in vec4 aP;layout(location=1) in vec4 aQ;uniform float uMir;
out vec4 vS;out vec3 vP,vN,vL;flat out vec2 vM;
void main(){
 float i=float(gl_InstanceID)+aQ.y,k=max(i-46.,0.),d=-13.+i+k*k*.0205;
 if(uMir<0.){d=-13.+i*2.+k*k*.02;}
 float s=run.x+d;Fr f=frameAt(s);
 float x=aP.x,h=aP.y;
#if T==1
 float sd=aQ.w;x+=sd*f.b.y*(aQ.z>4.5?12.85:14.);h+=max(sd,0.)*f.b.y*LIFT;
#endif
 vL=vec3(aP.x,aP.y,aQ.x);vS=vec4(s,x,f.b.y,f.b.w);vM=vec2(aQ.z,aQ.w);
 vN=f.r*aP.z+f.u*aP.w*uMir;
 vP=f.c+f.r*x+f.u*h*uMir;gl_Position=VP*vec4(vP,1.);
 if(uMir<0.&&aP.y<-.9)gl_Position=vec4(2.,2.,2.,1.);}`,
    fs: `in vec4 vS;in vec3 vP,vN,vL;flat in vec2 vM;out vec4 o;uniform float uMir;uniform sampler2DArray uHull;
// Arrows on the outer wall, pointing along the course and so into the bend
float chevron(float s,float h,float h0,float h1,float per,float speed,float aaw){
 float v=(h-h0)/(h1-h0),u=s/per-eye.w*speed+abs(v-.5)*.62;float k=fract(u);
 float w=aaw/per*1.5;float on=smoothstep(.0,w,k)*(1.-smoothstep(.46,.46+w,k));
 return mix(on,.46,sat(w*1.6-.2))*smoothstep(.02,.1,v)*(1.-smoothstep(.9,.98,v));}
void main(){
 int m=int(vM.x+.5);float s=vS.x,side=vM.y,h=vL.y;vec3 N=normalize(vN),V=-normalize(vP);
 if(dot(N,V)<0.)N=-N;float fs=max(fwidth(s),1e-4);vec3 c=vec3(0.);float dist=length(vP);
 float outer=-sign(vS.w)*sign(vL.x),bend=smoothstep(.2,.3,abs(vS.w))*step(0.,outer);
#if T==1
 if(isle(s)<178.&&m!=9)discard;
#endif
 vec4 n=texture(uNoise,vec2(vL.z*.3+h*.2,s*.06));
#if T==0
 if(m==3&&!under(s))discard;
 vec3 li=lampLight(s,vS.y,h,N,vec3(1.,0.,0.),vec3(0.,1.,0.),vec3(0.,0.,1.))*.55+vec3(.035,.04,.075)+cSky[0].rgb*.8;
 vec3 tone=side<0.?vec3(.04,.72,1.):vec3(1.,.09,.3);
 if(m==0){
  float seam=smoothstep(.06+fs,.03,abs(mod(s,6.)-3.));
  vec3 a=vec3(.13,.14,.17)*(.55+.9*n.r)*(1.-.6*seam);a*=mix(.45,1.,smoothstep(0.,.4,h));
  c=a*(li+tone*.5*smoothstep(.2,.95,h));
  float dot1=smoothstep(.2+fs,.12,abs(mod(s,12.)-6.))*smoothstep(.09,.05,abs(h-.52));c+=vec3(1.,.5,.08)*dot1*3.5;
  float w=skyCol(reflect(-V,N),4.5).b;c+=vec3(.5,.6,.9)*w*.1;
 }else if(m==1){c=tone*(5.2+1.6*sin(s*.16-eye.w*9.));}
 else if(m==2){
  if(bend<.02)discard;
  float g=chevron(s,h,1.05,2.44,3.4,1.5,fs);
  float led=.62+.38*step(.25,fract(s*7.))*step(.25,fract(h*7.));led=mix(led,.8,sat(fs*4.));
  c=vec3(.012,.012,.017)+vec3(1.,.4,.035)*g*led*6.5*bend;
  if(fract(s/6.8)<.03&&fs<.4)c=vec3(.03);
 }else{
  float d=abs(mod(s,4.)-2.);vec3 a=vec3(.12,.13,.155)*(.5+.8*n.g)*(1.-.5*smoothstep(.06,.02,d));
  float r=mod(s-cTun.x-10.+8.,16.)-8.;vec3 l=vec3(.6,.84,1.)*(.95*exp(-r*r*.045)+.16);
  c=a*l*1.5;
  float st=smoothstep(.12,.05,abs(h-1.35))*step(h,2.);c+=(side<0.||vL.x<0.?vec3(.04,.7,1.):vec3(1.,.1,.36))*st*6.;
  float st2=smoothstep(.1,.04,abs(h-5.4));c+=vec3(1.,.55,.18)*st2*4.*step(.3,fract(s/3.));
  c+=skyCol(vec3(0.,.1,1.),6.)*.02;
 }
#elif T==1
 float sh=uMir>0.?shadowNear(vP,.0012):1.,nl=max(dot(N,sun.xyz),0.);vec3 a=vec3(.92,.93,.92);
 if(m==0||m==5){if(m==5&&vS.z<.03)discard;float p=step(.5,fract(s/12.));a=mix(vec3(.9,.92,.92),vec3(.98,.19,.03),p*step(-.15,h));
  float seam=smoothstep(.05+fs,.02,abs(mod(s,6.)-3.));a*=(.9+.16*n.r)*(1.-.45*seam);if(h<-.15)a=vec3(.8,.82,.84);}
 else if(m==1){float post=smoothstep(.07+fs,.04,abs(mod(s,3.)-1.5));a=vec3(.82,.86,.9);}
 else if(m==2){if(bend<.05||vS.z>.5)discard;
  float cell=mod(s,9.);if(cell>5.6)discard;
  float g=chevron(s,h,1.32,2.42,1.9,.0,fs);a=mix(vec3(.98,.16,.02),vec3(1.),g);
  c+=a*.35;}
 else{float rib=smoothstep(.12+fs,.05,abs(mod(s,12.)-6.));a=vec3(.78,.81,.86)*(.88+.2*n.g)*(1.-.25*rib);}
 c+=a*(sunC.rgb*nl*sh+mix(ambD.rgb,ambU.rgb,N.y*.5+.5));
 if(m==1)c+=skyCol(reflect(-V,N),3.)*.3;
#else
 float sh=uMir>0.?shadowNear(vP,.0014):1.,nl=max(dot(N,sun.xyz),0.);
 vec3 cy=cSky[7].rgb;
 if(m==0||m==4){
  vec3 t=texture(uHull,vec3(s*.075,vL.z*.32,m==4?1.:(vL.z>2.7?0.:3.))).rgb;
  vec3 a=t*(m==4?1.:.75);c=a*(sunC.rgb*nl*sh+ambU.rgb)+a*cy*.35*smoothstep(1.4,2.6,h);
  if(m==4)c+=smoothstep(.35,.8,t.r-t.b)*vec3(1.,.5,.1)*2.;
  float sp=pow(max(dot(reflect(-V,N),sun.xyz),0.),26.);c+=sunC.rgb*sp*sh*.34;
  float bandc=smoothstep(.05,.02,abs(vL.z-2.1));if(m==0&&vL.x*side>8.&&h>0.&&vL.z<3.1){
   c+=cy*bandc*2.5;
   float g=chevron(s,vL.z,1.02,1.98,4.4,1.2,fs);c=mix(c,vec3(.01,.02,.03),.72*bend*step(.98,vL.z)*step(vL.z,2.));
   c+=cy*g*bend*5.6;}
 }else if(m==1){float d=smoothstep(.0,.05,abs(fract(s/7.)-.5)-.02);c=cy*(1.+5.*d);}
 else if(m==2){float d=step(.18,fract(s/3.5));c=mix(vec3(1.,.34,.03),cy,.0)*d*2.3;}
 else{vec3 a=vec3(.62,.65,.7);c=a*(sunC.rgb*nl*sh+ambU.rgb)+sunC.rgb*pow(max(dot(reflect(-V,N),sun.xyz),0.),30.)*sh*.8;}
#endif
 // The motion mask just below 1 marks the walls: they blur less
 o=vec4(haze(c,vP),.975);}`,
  };

  // ---- street level ground (Seoul) and coast hills (ocean) ------------------
  S.ground = {
    vs: `layout(location=0) in vec2 aG;uniform vec4 uX;
out vec4 vS;out vec3 vP;out float vSl;
#if T==1
float landAt(float s,float side){return bands(mod(s,LEN),side);}
float terr(float s,float x){
 s=mod(s,LEN);float ax=abs(x)-8.4,side=sign(x),l=landAt(s,side);
 float w=62.+16.*sin(s*.021+side)+8.*sin(s*.057),q=ax/w;
 float n=.5+.27*sin(s*.045+sin(x*.07)*2.)+.23*sin(x*.11+s*.024+1.7*side);
 float hill=-.55+smoothstep(.05,.5,q)*(3.+17.*n);
 float cl=smoothstep(.8+.05*sin(s*.21),.97,q);
 return mix(hill,-44.,cl)*l-44.*(1.-l);}
#endif
void main(){
 float i=aG.x,k=max(i-46.,0.),d=-13.+i+k*k*.0205,s=run.x+d;Fr f=frameAt(s);float side=uX.z;
#if T==0
 float x=side*(8.5+pow(aG.y,1.7)*122.),h=-.32;
 float r=river(s,side);if(r>.5){x=side*(8.5+min(aG.y*20.,1.)*4.6);h=aG.y>.051?-22.:-.32;}
 upright(f);vP=f.c+f.r*x+f.u*h;vSl=r;
#else
 upright(f);float sl=landAt(s,side);
 float x=side*(8.4+aG.y*86.),h=terr(s,x);
 vP=f.c+f.r*x+f.u*h;vSl=sl;
#endif
 vS=vec4(s,x,h,f.b.w);gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec4 vS;in vec3 vP;in float vSl;out vec4 o;uniform sampler2D uRefl;uniform sampler2DArray uCliff;
void main(){
 float s=vS.x,x=vS.y,dist=length(vP);vec3 V=-vP/dist,c;
#if T==0
 if(under(s)&&abs(x)<11.2)discard;
 vec2 uv=gl_FragCoord.xy*res.zw;float dn=ign(gl_FragCoord.xy);
 vec4 n=texture(uNoise,vec2(x*.12,s*.06));vec2 b=texture(uNorm,vec2(x,s)*.3).xy-.5;
 vec2 g=abs(fract(vec2(x*.8,s*.8))-.5);float tile=1.-.4*smoothstep(.46,.5,max(g.x,g.y))*(1.-smoothstep(20.,60.,dist));
 vec3 rf=vec3(0.);for(int i=0;i<3;i++){float t=(float(i)+dn)/3.;rf+=textureLod(uRefl,clamp(uv+b*.05+vec2(0.,(t*t-.1)*.2),vec2(.002),vec2(.998)),2.+t*2.).rgb;}
 rf=min(rf/3.,vec3(8.));
 vec3 li=lampLight(s,x,0.,vec3(0.,1.,0.),vec3(1.,0.,0.),vec3(0.,1.,0.),vec3(0.,0.,1.));
 c=vec3(.04,.043,.055)*tile*(.6+.8*n.r)*(li*.8+.1+cSky[0].rgb*1.4)+rf*(.16+.5*pow(1.-sat(V.y),3.))*(.5+.8*smoothstep(.4,.6,n.g));
#else
 vec3 N=normalize(cross(dFdx(vP),dFdy(vP)));if(N.y<0.)N=-N;
 if(vP.y+eye.y<SEA-6.)discard;
 vec3 W=vP+eye.xyz;float sh=shadowAt(vP,.0016);
 float rock=smoothstep(.78,.55,N.y+(texture(uNoise,W.xz*.03).r-.5)*.35);
 vec2 cu1=abs(N.x)>abs(N.z)?W.zy:W.xy;
 vec3 cl=texture(uCliff,vec3(cu1*vec2(1.,-1.)/24.,0.)).rgb,gr=texture(uCliff,vec3(W.xz/21.,1.)).rgb;
 vec3 a=mix(gr,cl,rock);float path1=smoothstep(11.6,10.2,abs(x));a=mix(a,vec3(.62,.55,.42)*(.8+.4*texture(uNoise,W.xz*.2).r),path1*.8);
 float nl=max(dot(normalize(mix(N,vec3(0.,1.,0.),.35)),sun.xyz),0.);
 c=a*(sunC.rgb*nl*sh*.95+ambU.rgb*1.05);
 float wet=smoothstep(SEA+4.,SEA+.5,W.y);c*=1.-.5*wet;
#endif
 o=vec4(haze(c,vP),1.);}`,
  };

  // ---- generic scenery meshes ----------------------------------------------
  const propVS = `
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec2 aT;layout(location=3) in vec4 aC;
layout(location=4) in vec4 i0;layout(location=5) in vec4 i1;layout(location=6) in vec4 i2;
uniform float uLap,uMir,uWave;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
Fr place(out vec3 p,out vec3 n,out float s){
 int m=int(i1.w+.5);p=aP;n=aN;float t=eye.w;
 if((m&4)!=0){mat2 r=rot(t*i2.w+i2.w*40.);p.xy=r*p.xy;n.xy=r*n.xy;}
 if((m&8)!=0){mat2 r=rot(t*(i2.w-.5)*1.6+i2.w*6.),q=rot(t*(.3+i2.w)*.7);p.xz=r*p.xz;n.xz=r*n.xz;p.yz=q*p.yz;n.yz=q*n.yz;}
 if(uWave>0.){float w=aP.x;p.z+=sin(w*5.-t*11.+i2.w*6.)*.22*w;p.y+=cos(w*4.-t*9.+i2.w*6.)*.06*w;}
 p*=i1.xyz;n=normalize(n/i1.xyz);mat2 y=rot(-i0.w);p.xz=y*p.xz;n.xz=y*n.xz;
 s=i0.x+uLap;Fr f=frameAt(s);if((m&1)!=0||(m&16)!=0)upright(f);
 float x=i0.y,h=i0.z;
#if T==1
 if((m&2)!=0){float sd=sign(x);x=x+sd*f.b.y*14.;h+=max(sd,0.)*f.b.y*LIFT;}
#endif
 f.c+=f.r*x;
 if((m&16)!=0)f.c.y=SEA-eye.y+h;else f.c+=f.u*h*uMir;
 return f;}
`;
  S.prop = {
    vs: propVS + `out vec3 vP,vN,vC;out vec2 vT;flat out float vE;flat out vec2 vI;
void main(){vec3 p,n;float s;Fr f=place(p,n,s);
 vP=f.c+f.r*p.x+f.u*p.y*uMir+f.f*p.z;vN=f.r*n.x+f.u*n.y*uMir+f.f*n.z;
 vC=aC.rgb*i2.rgb;vE=aC.a;vT=aT;vI=vec2(s,i2.w);
 if((int(i1.w+.5)&32)!=0&&aC.a>10.)vE*=step(.45,fract(eye.w*.8+i2.w*3.));
 gl_Position=VP*vec4(vP,1.);
 if((int(i1.w+.5)&64)!=0&&uMir<0.)gl_Position=vec4(2.,2.,2.,1.);}`,
    fs: `in vec3 vP,vN,vC;in vec2 vT;flat in float vE;flat in vec2 vI;out vec4 o;uniform sampler2DArray uHull;uniform float uMir;
void main(){
 vec3 N=normalize(vN),V=-normalize(vP),c;if(dot(N,V)<0.)N=-N;
 float gl=vE<0.&&vE>=-1.?-vE:0.,nl=max(dot(N,sun.xyz),0.);vec3 a=vC;
 if(vE>0.){
#if T==1
  c=vC*(vE+sunC.rgb*nl*.6+ambU.rgb*.6);
#else
  c=vC*vE;
#endif
 }else{
#if T==2
  if(vE<-1.5){int k=int(-vE-1.5);a=texture(uHull,vec3(vT*(k==2?vec2(.125,.111):k==1?vec2(.075,.1):vec2(.06,.085)),float(k))).rgb*vC;
   gl=k==2?.9:.55;c=vec3(0.);if(k==1)c+=smoothstep(.18,.5,max(a.r-a.b,a.b-a.r*1.15))*a*5.;
   if(k==2){a*=vec3(1.5,1.12,.62);c+=a*vec3(1.,.62,.24)*(.55+1.1*sat(-dot(N,sun.xyz)));}}
  float sh=uMir>0.?shadowAt(vP,.0016):1.;
  c=(vE<-1.5?c:vec3(0.))+a*(sunC.rgb*nl*sh+mix(ambD.rgb,ambU.rgb,N.y*.5+.5));
  vec3 r=reflect(-V,N);c+=sunC.rgb*a*pow(max(dot(r,sun.xyz),0.),18.)*gl*sh*1.6;
  c+=skyCol(r,5.)*gl*a*.35;
#elif T==1
  float sh=uMir>0.?shadowAt(vP,.0016):1.;
  if(vE<-5.5){// pennants with a V mark; thin cloth lets the sun through
   vec2 q=vec2(abs(vT.x-.46),vT.y+vT.x*.02);float w=fwidth(q.x)*1.5+.01;
   float v=smoothstep(w,-w,abs(q.x-(q.y-.18)*.36)-.055)*smoothstep(.14,.2,q.y)*smoothstep(.86,.8,q.y);
   v=max(v,smoothstep(w,-w,vT.x-.07));a=mix(a,vec3(.95),v);nl=max(abs(dot(N,sun.xyz)),.35);}
  else a*=.86+.2*texture(uNoise,vT*vec2(.09,.05)).r;
  c=a*(sunC.rgb*nl*sh+mix(ambD.rgb,ambU.rgb,N.y*.5+.5));
  if(gl>0.)c+=skyCol(reflect(-V,N),3.5)*gl*(.25+.6*pow(1.-sat(dot(N,V)),3.));
#else
  vec3 l=mix(vec3(.09,.05,.16),vec3(.05,.12,.2),N.x*.5+.5)+vec3(.12,.07,.04)*sat(N.y)+cSky[0].rgb*(.35+.4*sat(N.y));
  c=a*l*1.6;c+=skyCol(reflect(-V,N),4.)*gl*(.12+.5*pow(1.-sat(dot(N,V)),3.));
#endif
 }
 o=vec4(haze(c,vP),1.);}`,
  };
  // Island variant of the prop program
  S.isle = {
    vs: propVS + `out vec3 vP,vN;out float vH;
void main(){vec3 p,n;float s;Fr f=place(p,n,s);
 vP=f.c+f.r*p.x+f.u*p.y+f.f*p.z;vN=f.r*n.x+f.u*n.y+f.f*n.z;vH=p.y;gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec3 vP,vN;in float vH;out vec4 o;uniform sampler2DArray uCliff;
void main(){
 vec3 N=normalize(vN),W=vP+eye.xyz;float dist=length(vP);
 float rock=smoothstep(.82,.6,N.y+(texture(uNoise,W.xz*.03).r-.5)*.3);
 vec2 q=abs(N.x)>abs(N.z)?W.zy:W.xy;
 vec3 cl=texture(uCliff,vec3(q*vec2(1.,-1.)/27.,0.)).rgb,gr=texture(uCliff,vec3(W.xz/24.,1.)).rgb;
 vec3 a=mix(gr,cl,rock);float beach=smoothstep(SEA+3.4,SEA+1.2,W.y)*(1.-rock);a=mix(a,vec3(.93,.83,.6),beach);
 vec3 M=normalize(mix(N,vec3(0.,1.,0.),.2));float nl=sat(dot(M,sun.xyz)*.85+.15);
 float sh=shadowAt(vP,.0016);
 vec3 c=a*(sunC.rgb*nl*sh+ambU.rgb*mix(vec3(.75,.82,1.1),vec3(1.),nl));
 float wet=smoothstep(SEA+2.2,SEA+.2,W.y+texture(uNoise,W.xz*.05+eye.w*.02).g);c*=mix(vec3(1.),vec3(.42,.5,.52),wet);
 o=vec4(haze(c,vP),1.);}`,
  };

  // ---- night time blocks ---------------------------------------------------
  S.block = {
    vs: `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;
layout(location=4) in vec4 i0;layout(location=5) in vec4 i1;layout(location=6) in vec4 i2;uniform float uLap,uMir;
out vec3 vP,vN,vL;flat out vec4 v1,v2;flat out float vH;
void main(){
 Fr f=frameAt(i0.x+uLap);upright(f);vec3 h=vec3(i1.y,i0.w,i1.x);
 vec3 p=vec3(aP.x*h.x,(aP.y+.5)*h.y-.4,aP.z*h.z);vL=vec3(p.x,p.y,p.z);vN=aN;v1=i1;v2=i2;vH=i0.w;
 vP=f.c+f.r*(i0.y+p.x)+f.u*p.y*uMir+f.f*p.z;
 vec3 n=f.r*aN.x+f.u*aN.y*uMir+f.f*aN.z;gl_Position=VP*vec4(vP,1.);
 // Text reads left to right from the road on either side
 vN=n;vL=vec3(abs(aN.x)>.5?p.z*aN.x:p.x,p.y,abs(aN.y)>.5?1.:0.);
 if(abs(aN.x)>.5)vL.x+=300.;}`,
    fs: `in vec3 vP,vN,vL;flat in vec4 v1,v2;flat in float vH;out vec4 o;
uniform sampler2DArray uFac,uShop;
void main(){
 vec3 N=normalize(vN),V=-normalize(vP);int flag=int(v2.w+.5);float dist=length(vP);
 float seed=v1.w,u=vL.x+floor(seed*37.)*4.,y=vL.y;vec3 c=vec3(0.);
 if(vL.z>.5){c=vec3(.012,.013,.02)+cSky[0].rgb*.07;}
 else{
  vec2 t=vec2(u/25.,-(y-7.4)/61.);
  vec3 q=texture(uFac,vec3(t+vec2(seed*3.1,floor(seed*13.)/13.),v1.z)).rgb;
  vec2 cell=floor(vec2(u/4.2,(y-7.4)/4.7));float h=h21(cell+seed*91.);
  float lum=max(q.r,max(q.g,q.b));
  float led=v1.z==2.?smoothstep(.25,.7,lum)*step(.35,q.b):0.;
  c=q*q*3.4*mix(.28+1.35*step(.42,h),1.35,led)+q*.10;
  c+=v2.rgb*q*.05+q*cSky[0].rgb*.9;
  float sty=float((flag/4)%4);
  float fw=fwidth(u)+.02;
  // Vertical light bars and crown lights give every tower its own outline
  if(sty>0.){float k=abs(mod(u,sty>1.5?12.5:25.)-6.);c+=v2.rgb*smoothstep(.22+fw,.1,k)*step(8.,y)*(3.2/(1.+fw*3.))*(.6+.4*sin(y*.13-eye.w*2.+seed*6.));}
  float top=vH-y,rim=mix(.14,1.,smoothstep(17.,44.,vH));c+=v2.rgb*smoothstep(rim,rim*.4,abs(top-.5-rim*.9))*3.6;
  c+=vec3(1.)*smoothstep(.0,.0,0.);
  if((flag&3)!=0&&y<8.){
   vec2 k=vec2(u/27.,1.-(y+.4)/8.2);vec3 e=texture(uShop,vec3(k+vec2(seed*5.,0.),float(int(seed*17.)&1))).rgb;c=e*e*4.4+e*.12;}
  else if((flag&3)!=0){float g=exp(-(y-8.)*.09);c+=q*v2.rgb*g*.35;}
  float fr=.06+.5*pow(1.-sat(abs(dot(N,V))),4.);if(v1.z==0.||v1.z==2.)c+=skyCol(reflect(-V,N),3.)*fr;
 }
 o=vec4(haze(c,vP),1.);}`,
  };

  // ---- flat pictures: signs, trees, towns ----------------------------------
  S.card = {
    vs: `layout(location=0) in vec2 aP;layout(location=4) in vec4 i0;layout(location=5) in vec4 i1;layout(location=6) in vec4 i2;
uniform float uLap,uMir;uniform vec4 uRect[12];uniform vec4 uKind;// x: 0 sign, 1 plant, 2 town; y: face the sun
out vec2 vT;out vec3 vP;flat out vec4 vI;out float vY;
void main(){
 int m=int(i2.y+.5),id=int(i1.z+.5);Fr f=frameAt(i0.x+uLap);upright(f);
 vec3 c=f.c+f.r*i0.y+f.f*i2.z;
#if T==1
 if((m&16)!=0)c.y=SEA-eye.y+i0.z;else c+=f.u*i0.z*uMir;
#else
 c+=f.u*i0.z*uMir;
#endif
 vec2 q=aP;float cy=cos(i0.w),sy=sin(i0.w);vec3 r=f.r*cy+f.f*sy,u=f.u*uMir;
 if(uKind.x>.5){vec3 d=uKind.y>.5?sun.xyz:c;d.y=0.;d=normalize(d);r=vec3(d.z,0.,-d.x);if(uKind.y>.5){}}
 float hi=uKind.x>.5?q.y+.5:q.y;
 if(uKind.x==1.)c+=r*sin(eye.w*2.1+i2.x*20.+c.x*.1)*.028*i1.y*hi*hi;
 float fl=uKind.x>.5&&i2.x>.5?-1.:1.;
 vP=c+r*q.x*i1.x+u*hi*i1.y;
 vec4 R=uRect[id];vT=vec2(mix(R.x,R.z,q.x*fl+.5),mix(R.w,R.y,q.y+.5));
 vI=vec4(i1.w,i2.x,float(id),i0.x);vY=hi;
 gl_Position=(uKind.y>.5?SVP:VP)*vec4(vP,1.);}`,
    fs: `in vec2 vT;in vec3 vP;flat in vec4 vI;in float vY;out vec4 o;uniform sampler2D uTex;uniform vec4 uKind;
void main(){
 vec3 c;float a=1.;
 if(uKind.x<.5){
  c=texture(uTex,vT).rgb;float l=max(c.r,max(c.g,c.b));
  float fl=.93+.07*sin(eye.w*(20.+vI.y*30.))*step(.8,vI.y);
  if(vI.z>7.5)fl*=.86+.14*step(.3,fract(vT.y*250.));
  c=(c*c*c*7.5+c*.75)*vI.x*fl;
 }else{
  vec2 t=vT*vec2(1.,.5);float lod=0.;
  a=texture(uTex,t+vec2(0.,.5)).g;c=texture(uTex,t).rgb;
  if(uKind.y>.5){if(a<.5)discard;o=vec4(1.);return;}
  a=sat((a-.42)/max(fwidth(a),1e-4)+.5);if(a<.04)discard;
#if T==0
  vec3 l=mix(vec3(1.5,.62,.86),vec3(.42,.28,.6),vY)*1.15+cSky[0].rgb*1.6;
  c=c*l*.55;
#else
  float sh=shadowAt(vP,.004);
  c=c*c*.25+c*.86;c*=(sunC.rgb*.33*mix(.45,1.,sh)+ambU.rgb*.52)*vI.x;c*=mix(.62,1.05,smoothstep(0.,.55,vY));
#endif
 }
 o=vec4(haze(c,vP),a);}`,
  };

  // ---- hologram koi --------------------------------------------------------
  S.koi = {
    vs: `layout(location=0) in vec2 aP;uniform vec4 uK,uK2;uniform float uMir,uH;out vec2 vT;out vec3 vP;out float vB;
void main(){// uK: place on the ground and size, uH: height, uK2: yaw phase flip fade
 float q=aP.x+.5,t=eye.w*2.1+uK2.y;
 float w=smoothstep(.12,1.,q);
 float bend=sin(t-q*5.2)*w*.12+sin(t*.5-q*2.)*w*.05;
 float rise=sin(t*.7-q*3.4+1.)*w*.045+sin(t*1.4+aP.y*5.-q*7.)*smoothstep(.45,1.,q)*.022;
 vec3 p=vec3((q-.42),aP.y*.4167+rise+sin(eye.w*.6+uK2.y)*.05,bend);
 float fl=uK2.z;p.x*=fl;float c=cos(uK2.x),s=sin(uK2.x);p=vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c);
 p*=uK.w;vB=bend;vT=vec2(q,.5-aP.y);
 vP=uK.xyz+vec3(p.x,(uH+p.y)*uMir,p.z);gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec2 vT;in vec3 vP;in float vB;out vec4 o;uniform sampler2D uTex;uniform vec4 uK2;
void main(){
 vec2 t=vT;t.x+=.0025*sin(t.y*90.+eye.w*17.)*step(.97,fract(eye.w*.37+floor(t.y*9.)*.13));
 vec3 c=texture(uTex,t).rgb;float l=dot(c,vec3(.4,.35,.25));
 float scan=.82+.18*sin(vP.y*5.+eye.w*6.);
 vec3 e=c*c*4.2+c*.45;e+=vec3(1.,.75,.8)*pow(l,3.)*3.;
 e*=scan*(1.+vB*3.)*uK2.w*(.92+.08*sin(eye.w*31.));
 e*=exp(-length(vP)*fog.a*.6);
 vec2 b=smoothstep(vec2(0.),vec2(.02),t)*smoothstep(vec2(1.),vec2(.98),t);e*=b.x*b.y;
 o=vec4(e,l*.35*uK2.w);}`,
  };

  // ---- backdrop ------------------------------------------------------------
  S.sky = {
    vs: `out vec3 vD;uniform float uMir;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);
 vD=cf.xyz+cr.xyz*p.x*cr.w+cu.xyz*p.y*cu.w;
 if(uMir<0.)vD-=2.*dot(vD,ru.xyz)*ru.xyz;gl_Position=vec4(p,1.,1.);}`,
    fs: `in vec3 vD;out vec4 o;uniform float uMir;
#if T==2
vec3 stars(vec3 d){vec3 c=vec3(0.);
 for(int k=0;k<3;k++){float g=k==0?70.:k==1?130.:230.;
  vec3 a=abs(d);vec2 p=a.x>a.y&&a.x>a.z?d.yz/a.x:a.y>a.z?d.xz/a.y:d.xy/a.z;p*=g;vec2 id=floor(p);
  float h=h21(id+float(k)*17.+floor(d.x*2.)*3.);if(h>.93){vec2 q=fract(p)-.5-(vec2(h21(id+1.),h21(id+2.))-.5)*.6;
   float r=length(q),b=(h-.93)*14.;c+=mix(vec3(.7,.82,1.),vec3(1.,.8,.6),h21(id+5.))*smoothstep(.16+.1*b,.0,r)*b*b*(k==0?4.:1.6);}}
 float m=texture(uNoise,d.xy*.7+d.z*.3).r*texture(uNoise,d.yz*1.9).g;
 float belt=exp(-pow(dot(d,normalize(vec3(.35,.8,-.48)))*3.4,2.));
 c+=cSky[5].rgb*belt*m*1.1+cSky[6].rgb*pow(m,1.5)*.6;return c;}
#endif
void main(){vec3 d=normalize(vD),c=skyCol(d,uMir<0.?1.5:0.);
#if T==0
 vec2 q=d.xz/max(d.y+.12,.08);float n=texture(uNoise,q*.045+eye.w*.0035).r*.65+texture(uNoise,q*.13-eye.w*.004).g*.35;
 float cl=smoothstep(.42,.7,n)*smoothstep(.03,.3,d.y);
 c+=vec3(.052,.022,.075)*cSky[2].w*cl*(1.2-sat(d.y*1.5))+vec3(.005,.012,.022)*cl;
#elif T==1
 if(uMir>0.){float s=max(dot(d,sun.xyz),0.);c+=mix(vec3(1.,.93,.78),cSky[2].rgb,1.-cSky[1].w)*smoothstep(mix(.9991,.99955,cSky[1].w),.9998,s)*22.;}
#elif T==2
 vec3 e=yawed(d);float D=1.17,b=dot(e,normalize(EC))*D,h=sqrt(max(D*D-b*b,0.));float open=b>0.?smoothstep(1.,1.03,h):1.;
 c+=stars(e)*open;
#endif
 o=vec4(c,1.);}`,
  };

  // ---- sea and river -------------------------------------------------------
  S.water = {
    vs: `layout(location=0) in vec2 aP;out vec3 vP;uniform float uY;
void main(){vP=vec3(aP.x,uY-eye.y,aP.y);gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec3 vP;out vec4 o;uniform vec4 uIsle[20];uniform int uN;
void main(){
 float dist=length(vP);vec3 V=-vP/dist;vec2 p=vP.xz+eye.xz;float t=eye.w;
 vec2 a=texture(uNorm,p*.0065+vec2(t*.006,t*.004)).xy-.5,b=texture(uNorm,p*.021-vec2(t*.013,-t*.009)).xy-.5,
  c=texture(uNorm,p*.071+vec2(-t*.03,t*.042)).xy-.5,d=texture(uNorm,p*.23+vec2(t*.09,t*.05)).xy-.5;
 float f1=1.-smoothstep(150.,900.,dist),f2=1.-smoothstep(40.,320.,dist);
#if T==0
 vec2 n=(a*.5+b*.7+c*.5*f1+d*.3*f2);vec3 N=normalize(vec3(n.x*.22,1.,n.y*.22));
 vec3 R=reflect(-V,N);R.y=abs(R.y);vec3 rf=vec3(0.);float k=ign(gl_FragCoord.xy);
 for(int i=0;i<5;i++){vec3 r=R;r.y=R.y*(.4+.5*(float(i)+k));rf+=skyCol(normalize(r),1.5+float(i)*.35);}
 rf/=5.;float F=.12+.88*pow(1.-sat(dot(N,V)),4.);
 vec3 col=vec3(.004,.008,.016)+rf*F*1.35;
 // Towards the horizon the river runs over into the painted one
 vec3 far1=skyCol(normalize(vec3(-V.x+n.x*.02,-V.y+n.y*.012,-V.z)),.5);
 col=mix(col,far1,smoothstep(-.078,-.018,-V.y));
#else
 vec2 n=a*1.1+b*1.05+c*.8*f1+d*.5*f2;float am=.36*mix(.45,1.,f1);vec3 N=normalize(vec3(n.x*am,1.,n.y*am));
 float sh=shadowAt(vP,.0008);
 vec3 R=reflect(-V,N);R.y=abs(R.y)+.01;R=normalize(R);
 float F=.02+.98*pow(1.-sat(dot(N,V)),5.);F=min(F,.72);
 float shore=1e5;for(int i=0;i<uN;i++){vec2 q=p-uIsle[i].xy-eye.xz*0.;float e=length(vP.xz-uIsle[i].xy)-uIsle[i].z*.86;
  float an=atan(vP.z-uIsle[i].y,vP.x-uIsle[i].x);e+=sin(an*3.+uIsle[i].w)*uIsle[i].z*.05+sin(an*7.)*uIsle[i].z*.02;shore=min(shore,e/ (1.+uIsle[i].z*.004));}
 float w=texture(uNoise,p*.02+t*.004).r,w2=texture(uNoise,p*.11-t*.01).g;
 float shal=exp(-max(shore,0.)/24.);
 vec3 deep=mix(cSky[4].rgb,cSky[5].rgb,sat(w*1.5-.3)+n.x*.5);
 vec3 body=mix(deep,cSky[6].rgb,shal*.85);
 body+=vec3(.0,.18,.24)*cSky[6].w*sat(n.y*.9+.1)*(.25+.5*f1);
 vec3 col=body*(sunC.rgb*.30*sh+ambU.rgb*.42);
 col=mix(col,skyCol(R,3.)*vec3(.85,.95,1.),F*.85);
 // Sun path and glitter
 vec3 Ns=normalize(vec3((n.x+(d.x)*.9)*am*1.35,1.,(n.y+d.y*.9)*am*1.35));
 float g=max(dot(reflect(-V,Ns),sun.xyz),0.);
 col+=sunC.rgb*sh*(pow(g,340.)*4.5+pow(g,40.)*.16);
 float sp=texture(uNoise,p*.31+t*.05).b*texture(uNoise,p*.23-t*.043).b;
 col+=vec3(1.)*smoothstep(.50,.66,sp)*pow(sat(g),7.)*3.4*sh*(1.-smoothstep(200.,1400.,dist)*.6);
 // Foam: crests, surf rings and backwash
 float w3=texture(uNoise,p*vec2(.052,.031)+t*vec2(.004,-.006)).r;
 float crest=smoothstep(.76,.93,w2*.36+w3*.42+w*.28+n.y*.16)*.5*f1;
 float ring=smoothstep(.62,.95,sin(shore*.42-t*1.15+w*7.)*.5+.5+w2*.28)*exp(-max(shore,0.)/11.);
 float lace=smoothstep(3.5+w2*5.,.0,shore);
 float foam=sat(crest+ring*.85+lace);foam*=.65+.7*w2;
 col=mix(col,vec3(.95,.98,1.)*(sunC.rgb*.32*sh+ambU.rgb*.6),sat(foam)*.9);
 col=mix(col,cSky[7].rgb,(1.-exp(-dist*.00042))*.88);
#endif
 o=vec4(col,1.);}`,
  };
  // Surf around bridge piers and boats
  S.foam = {
    vs: `layout(location=0) in vec2 aP;layout(location=4) in vec4 i0;layout(location=5) in vec4 i1;layout(location=6) in vec4 i2;uniform float uLap;
out vec2 vT;out vec3 vP;flat out vec2 vI;
void main(){Fr f=frameAt(i0.x+uLap);upright(f);float x=i0.y;if(int(i1.z+.5)==2)x+=sign(x)*f.b.y*14.;
 vP=f.c+f.r*(x+aP.x*i1.x*2.)+f.f*aP.y*i1.y*2.;vP.y=SEA-eye.y+.12;vT=aP*2.;vI=vec2(i1.w,i2.x);gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec2 vT;in vec3 vP;flat in vec2 vI;out vec4 o;
void main(){float r=length(vT);if(r>1.)discard;vec2 p=vP.xz+eye.xz;float n=texture(uNoise,p*.09+eye.w*.02).r,m=texture(uNoise,p*.27-eye.w*.03).g;
 float a=smoothstep(.45,.8,sin(r*13.-eye.w*2.2+n*8.)*.5+.5)*smoothstep(1.,.35,r)+smoothstep(.62,.36,r+n*.25);
 a*=(.4+.9*m)*vI.x;a=sat(a)*.85;o=vec4(vec3(.93,.98,1.)*(sunC.rgb*.32+ambU.rgb*.6)*a,a);}`,
  };

  // ---- shadow map ----------------------------------------------------------
  S.shadowProp = {
    vs: propVS + `void main(){vec3 p,n;float s;Fr f=place(p,n,s);gl_Position=SVP*vec4(f.c+f.r*p.x+f.u*p.y+f.f*p.z,1.);}`,
    fs: `void main(){}`,
  };
  S.shadowSweep = {
    vs: `layout(location=0) in vec4 aP;layout(location=1) in vec4 aQ;
void main(){float i=float(gl_InstanceID)*2.+aQ.y*2.,s=run.x-24.+i;Fr f=frameAt(s);float x=aP.x,h=aP.y;
#if T==1
 x+=aQ.w*f.b.y*(aQ.z>4.5?12.85:14.);h+=max(aQ.w,0.)*f.b.y*LIFT;if(isle(s)<178.||(aQ.z>1.5&&aQ.z<2.5)||(aQ.z>4.5&&f.b.y<.03)){gl_Position=vec4(2.,2.,2.,1.);return;}
#endif
 gl_Position=SVP*vec4(f.c+f.r*x+f.u*h,1.);}`,
    fs: `void main(){}`,
  };
  S.shadowCar = {
    vs: `layout(location=0) in vec3 aP;uniform vec4 uC;
void main(){Fr f=frameAt(uC.x);float c=cos(uC.w),s=sin(uC.w);vec3 p=aP;vec2 q=vec2(p.x*c+p.z*s,-p.x*s+p.z*c);
 gl_Position=SVP*vec4(f.c+f.r*(uC.y+q.x)+f.u*(uC.z+p.y)+f.f*q.y,1.);}`,
    fs: `void main(){}`,
  };

  // ---- cars ----------------------------------------------------------------
  S.car = {
    vs: `layout(location=0) in vec4 aP;layout(location=1) in vec2 aB;uniform vec4 uA;uniform mat3 uB;uniform mat4 uM;uniform float uMir;
out vec4 vT;out vec3 vP;out vec2 vQ;
void main(){// aP: x y metres, uv first frame; aB: uv second frame
 vec3 p=uA.xyz+uB[0]*aP.x+uB[1]*aP.y*uMir;vP=p;vT=vec4(aP.zw,aB);vQ=aP.xy;gl_Position=uM*vec4(p,1.);}`,
    fs: `in vec4 vT;in vec3 vP;in vec2 vQ;out vec4 o;
uniform sampler2D uCar,uCarN,uRefl;uniform mat3 uB;uniform vec4 uA,uPaint,uLight,uState,uWheel[4],uNum[2];uniform vec4 uRim;uniform vec2 uCab[5];uniform float uMix,uMir,uFlip,uAway,uFin;
// 1 on the cabin glass: inside the outline from pillar to pillar
float cabin(vec2 p){float d=-1.,top=.1*sat((p.y-uCab[3].y-.05)*6.);for(int i=0;i<5;i++){vec2 a=uCab[i],b=uCab[(i+1)%5]-a,q=p-a;d=max(d,(b.x*q.y-b.y*q.x)/length(b)-(i==1||i==2?top:0.));}return 1.-smoothstep(.0,.03,d);}
// uState: brake, boost, wheel angle, speed 0..1   uPaint: rgb, on   uLight: glow rgb, strength
const vec2 SZ=vec2(1536.,1024.);
vec4 tap(vec2 t,float l){t=clamp(t,vec2(.001),vec2(.999));return vec4(textureLod(uCar,t*vec2(1.,.5),l).rgb,textureLod(uCar,t*vec2(1.,.5)+vec2(0.,.5),l).g);}
vec4 frame(vec2 t,int k,float l,inout float rim){
 // The race number of a mirrored view: wipe it, then print it the right way round
 vec4 m=uNum[k];if(m.z>0.){vec2 p=t*SZ-m.xy,d=p+vec2(7.,2.);
  if(abs(d.x-d.y*.3)<m.z&&abs(d.y)<m.w&&d.y-d.x*.525<15.4)t=(m.xy+vec2(-d.x,d.y))/SZ;
  else if(abs(p.x+p.y*.3)<m.z+2.&&abs(p.y)<m.w+1.6)t.x=(m.x-p.y*.3-m.z-3.)/SZ.x;}
 vec4 c=tap(t,l);
 for(int j=0;j<2;j++){vec4 w=uWheel[k*2+j];if(w.z<1.)continue;
  vec2 q=(t*SZ-w.xy)/w.zw;float r=length(q);
  if(r<1.25){rim=max(rim,smoothstep(.1,.02,abs(r-.985)));}
  if(r<.97&&uState.w>.02){vec4 s=vec4(0.);float sp=min(uState.w*1.7,1.25);
   for(int i=0;i<7;i++){float a=uState.z+(float(i)/6.-.5)*sp;float ca=cos(a),sa=sin(a);vec2 v=vec2(q.x*ca-q.y*sa,q.x*sa+q.y*ca);s+=tap((v*w.zw+w.xy)/SZ,l);}
   c.rgb=mix(c.rgb,s.rgb/7.,smoothstep(.97,.86,r));}}
 return c;}
void main(){
 vec2 px=fwidth(vT.xy)*SZ;float l=max(log2(max(px.x,px.y))-.35,0.),rim=0.;
 vec4 a=frame(vT.xy,0,l,rim);vec3 nm=textureLod(uCarN,vT.xy,l+1.5).rgb;
 if(uMix>.01){vec4 b=frame(vT.zw,1,l,rim);// The outline switches at the half-way point instead of showing both edges
  float ka=a.a*(1.-uMix),kb=b.a*uMix,ks=ka+kb,h=kb/max(ks,1e-4);nm=mix(nm,textureLod(uCarN,vT.zw,l+1.5).rgb,h);
  float hard=1.+13.*min(uMix,1.-uMix);a=vec4(mix(a.rgb,b.rgb,h),sat((ks-.5)*hard+.5));}
 if(a.a<.01)discard;
 vec3 g=pow(max(a.rgb,1e-4),vec3(1./2.2));float av=(g.r+g.g+g.b)/3.,mx=max(g.r,max(g.g,g.b)),mn=min(g.r,min(g.g,g.b)),ch=mx-mn;
 float f=sat((av-.22)/.365)*smoothstep(.34,.2,ch);
 float red=smoothstep(.22,.42,g.r-g.g)*smoothstep(.3,.16,abs(g.g-g.b));
 float orange=smoothstep(.2,.32,g.r-g.b)*smoothstep(.05,.12,g.g-g.b)*smoothstep(.05,.13,g.r-g.g)*smoothstep(.25,.4,g.r);
 vec3 p=g;
 if(uPaint.a>.5){p=mix(g,av*1.186*uPaint.rgb+max(0.,av-.87)*2.2,f*.95*(1.-red));p=mix(p,vec3(.93,.94,.98)*min(g.r*1.04,1.),orange);}
 vec3 alb=pow(max(p,0.),vec3(2.2));
 vec3 n=nm*2.-1.;n.x*=uFlip;n=normalize(vec3(n.x,n.y+.06,max(n.z,.12)));
 vec3 N=normalize(uB[0]*n.x+uB[1]*n.y*uMir+uB[2]*n.z),V=-normalize(vP);
 float glass=smoothstep(.36,.1,av)*cabin(vQ)*(1.-orange);
 float tyre=smoothstep(.3,.18,av)*(1.-glass);
 float gloss=max(f,glass)*(1.-red);gloss=max(gloss,orange*.4);
 float nv=sat(dot(N,V)),fr=.045+.7*pow(1.-nv,3.6);vec3 R=reflect(-V,N),c,env;
 // uFin: 0 gloss, 1 matte, 2 metal flakes, 3 pearl, 4 chrome, 5 carbon
 int fin=int(uFin+.5);float pm=f*(1.-red);
 if(fin==1){gloss*=1.-.86*pm;alb*=1.+.08*pm;}
 else if(fin==2){float k=h21(floor(vQ*170.)+3.);alb*=mix(1.,.62+1.25*k*k*k,pm);fr*=1.+.6*pm;}
 else if(fin==3){vec3 q=mix(alb.gbr,alb.brg,smoothstep(-.5,.6,n.x))+.05;alb=mix(alb,q,pm*smoothstep(.98,.55,nv)*.85);}
 else if(fin==4){alb*=1.-.72*pm;}
 else if(fin==5){vec2 w=floor(vQ*vec2(34.,34.)+vec2(0.,floor(vQ.x*34.)*.5));float k=mod(w.x+w.y,2.);alb=mix(alb,(vec3(.03,.032,.036)+alb*.10)*(.7+.75*k),pm);fr*=1.+pm;}
 float s0=uA.w;
#if T==0
 // Passing lamps, shop fronts and signs slide over the body
 vec3 amb=mix(vec3(.10,.075,.15),vec3(.14,.17,.27),n.y*.5+.5)+cSky[0].rgb*.55;
 float side=n.x*uFlip;
 vec4 z=texture(uNoise,vec2(n.y*.18+.3,(s0+n.z*9.)/46.+side*.21));
 vec3 pass=mix(vec3(.05,.65,1.),vec3(1.,.08,.42),smoothstep(-.25,.35,side))*smoothstep(.5,.72,z.r)*sat(abs(side)*1.9+.08);
 pass+=vec3(1.,.55,.2)*smoothstep(.6,.72,z.g)*.5*sat(abs(side)*1.4);
 float d=mod(s0+20.+2.,40.)-20.;vec3 L1=normalize(vec3(-6.4,8.,d*1.0)),L2=normalize(vec3(6.4,8.,mod(s0+2.,40.)-20.));
 if(under(s0)){float q=mod(s0-cTun.x-10.+8.,16.)-8.;L1=L2=normalize(vec3(0.,6.5,q));amb*=1.7;}
 vec3 nl=vec3(n.x,n.y,-n.z);float w1=60./(d*d+90.),w2=60./(pow(mod(s0+2.,40.)-20.,2.)+90.);
 vec3 lc=vec3(1.,.66,.34);vec3 dif=lc*(max(dot(nl,L1),0.)*w1+max(dot(nl,L2),0.)*w2);
 vec3 rl=reflect(vec3(0.,-.25,.97),nl);
 vec3 spec=lc*(pow(max(dot(rl,L1),0.),42.)*w1+pow(max(dot(rl,L2),0.),42.)*w2)*5.;
 env=skyCol(normalize(vec3(R.x,abs(R.y)+.02,R.z)),3.5)*2.2;
 c=alb*(amb*2.0+dif*1.15+pass*.42);
 c+=gloss*(env*(fr+.05)+pass*(fr*1.7+.2)+spec*.8);
 c+=tyre*spec*.05;
 c+=alb*vec3(1.,.02,.04)*max(-n.y,0.)*.5;
 // Rivals far ahead keep their colour, a lit outline and strong tail lamps,
 // so that they do not drown in the coloured reflections
 if(uAway>.01){vec3 own=mix(vec3(1.),uPaint.rgb,uPaint.a);float top=max(own.r,max(own.g,own.b)),dark=smoothstep(.6,.35,top);
  own=pow(own,vec3(2.6));own=mix(own,vec3(.5,.62,.85),dark);
  float edge=smoothstep(.97,.45,tap(vT.xy,l+.9).a)*smoothstep(.06,.4,vQ.y);
  c*=1.-.7*uAway*(1.-f)*(1.-red)*(1.-orange);
  c+=uAway*(own*f*mix(.42,.05,dark)+own*edge*mix(.35,.8,dark)+vec3(1.,.012,.03)*red*(1.-orange)*(6.+a.r*8.));}
#elif T==1
 float sh=shadowAt(vP+N*.2+uB[2]*.9,.002);float nl=max(dot(N,sun.xyz),0.);
 c=alb*(sunC.rgb*nl*.72*sh+mix(ambD.rgb,ambU.rgb,n.y*.5+.5)*1.12);
 env=skyCol(normalize(vec3(R.x,abs(R.y)+.03,R.z)),2.5);if(R.y<0.)env=mix(env,vec3(.05,.2,.4),.6);
 c+=gloss*env*(fr*1.1+.03);
 vec3 H=normalize(sun.xyz+V);c+=gloss*sunC.rgb*sh*(pow(max(dot(N,H),0.),190.)*2.2+pow(max(dot(N,H),0.),24.)*.05);
#elif T==2
 float sh=shadowAt(vP+N*.2+uB[2]*.9,.002);float nl=max(dot(N,sun.xyz),0.);
 c=alb*(sunC.rgb*nl*.95*sh+mix(ambD.rgb,ambU.rgb,n.y*.5+.5)*1.5+vec3(.40,.43,.5)*max(dot(n,vec3(-.35,.5,.79)),0.)*.75);
 env=skyCol(R,3.);float ln=smoothstep(.78,.95,sin((s0+n.z*7.)*.0668+n.y*2.)*.5+.5);
 vec3 rail=vec3(.05,.7,1.)*smoothstep(.35,.7,abs(n.x))*(.35+ln);
 c+=gloss*(env*(fr*1.2+.05)+rail*(fr+.12));c+=alb*rail*.18;
 vec3 H=normalize(sun.xyz+V);c+=gloss*sunC.rgb*sh*(pow(max(dot(N,H),0.),150.)*2.4+pow(max(dot(N,H),0.),20.)*.07);
#else
 vec3 L=normalize(vec3(-.45,.8,.5));float nl=max(dot(n,L),0.);
 c=alb*(vec3(1.)*nl*1.05+mix(vec3(.08,.11,.16),vec3(.34,.37,.42),n.y*.5+.5));
 vec3 r=reflect(vec3(0.,-.12,-1.),n);env=skyCol(r,0.);c+=gloss*env*(fr*.8+.07);
#endif
 if(fin==4)c+=pm*env*mix(vec3(1.),pow(uPaint.rgb,vec3(1.6)),uPaint.a*.8)*.72;
 // Glow from below and hot lamps
 c+=uLight.rgb*uLight.a*(.05+alb*.6)*pow(sat(-n.y*.7+.42),1.6)*smoothstep(1.1,.0,vQ.y);
 c+=a.rgb*red*(uState.x*7.+3.4);c+=vec3(1.,.25,.2)*pow(red,2.)*uState.x*.8;
 c+=uRim.rgb*uRim.a*rim*4.5;
#if T<3
 c=haze(c,vP);
#endif
 o=vec4(c*a.a,a.a);
}`,
  };

  // ---- particles, rain, light shafts, ribbons ------------------------------
  S.dust = {
    vs: `layout(location=0) in vec2 aP;layout(location=4) in vec4 i0;layout(location=5) in vec4 i1;layout(location=6) in vec4 i2;uniform float uMir;
out vec2 vT;out vec4 vC;flat out vec2 vK;out vec3 vP;
void main(){// i0 s x h size, i1 rgba, i2 velocity (s x h) kind
 Fr f=frameAt(i0.x);vec3 c=f.c+f.r*i0.y+f.u*i0.z;float k=i2.w;vec2 q=aP;
 vec3 r=cr.xyz,u=cu.xyz;float a=i1.a*7.+i0.y;
 if(k<.5){float ca=cos(a),sa=sin(a);q=mat2(ca,sa,-sa,ca)*q;vP=c+(r*q.x+u*q.y)*i0.w;}
 else if(k<1.5){vec3 v=f.f*i2.x+f.r*i2.y+f.u*i2.z;vec3 t=normalize(v+1e-5),n=normalize(cross(t,normalize(c)));
  vP=c+t*aP.y*length(v)+n*aP.x*i0.w;}
 else{vP=c+(f.r*aP.x+f.f*aP.y)*i0.w;}
 vT=aP*2.;vC=i1;vK=vec2(k,i0.x*13.7);gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec2 vT;in vec4 vC;flat in vec2 vK;in vec3 vP;out vec4 o;
void main(){float r=length(vT);
 if(vK.x<.5){if(r>1.)discard;float n=texture(uNoise,vT*.22+vK.y).r;float a=vC.a*smoothstep(1.,.15,r)*(.35+1.1*n)*sat(length(vP)*.35-.35);o=vec4(vC.rgb*a,a);}
 else if(vK.x<1.5){float a=pow(sat(1.-abs(vT.x)),1.4)*smoothstep(-1.,.8,vT.y)*(1.-smoothstep(.85,1.,vT.y));o=vec4(vC.rgb*a*vC.a,0.);}
 else{float w=1.-vC.a;float a=smoothstep(.0,.12,r-.62)*(1.-smoothstep(.8,1.,r));o=vec4(vC.rgb*a*vC.a,0.);}
}`,
  };
  S.rain = {
    vs: `layout(location=0) in vec2 aP;out vec2 vT;out float vA;uniform vec4 uR;
void main(){float id=float(gl_InstanceID);vec3 h=vec3(h11(id*1.17+.3),h11(id*2.31+7.),h11(id*3.73+13.));
 vec3 B=vec3(34.,15.,44.);vec3 w=h*B;w.y-=eye.w*15.;w-=eye.xyz;w=mod(w,B)-B*vec3(.5,.35,.5)+cf.xyz*17.;
 vec3 v=vec3(1.5,-15.,.5)-cf.xyz*run.z*.8;vec3 t=v*.013;float near=length(w);
 vec3 a=w,b=w+t,p=mix(a,b,aP.y+.5);vec3 n=normalize(cross(t,p));
 p+=n*aP.x*(.013+near*.0013);vT=aP*2.;vA=smoothstep(2.5,7.,near)*(1.-smoothstep(16.,30.,near))*uR.x;
 gl_Position=VP*vec4(p,1.);}`,
    fs: `in vec2 vT;in float vA;out vec4 o;uniform vec4 uR;void main(){float a=(1.-abs(vT.x))*(1.-vT.y*vT.y)*vA;o=vec4(uR.yzw*a,0.);}`,
  };
  S.cone = {
    vs: `layout(location=0) in vec2 aP;layout(location=4) in vec4 i0;layout(location=5) in vec4 i1;uniform float uLap;out vec2 vT;out vec3 vP;
void main(){float sd=sign(i1.x);Fr f=frameAt(i0.x+uLap);upright(f);
 vec3 top=f.c+f.r*(i0.y-sd*2.7)+f.u*8.4,b=top-f.u*8.6;vec3 d=normalize(cross(f.u,top));float k=.5-aP.y;
 vP=mix(top,b,k)+d*aP.x*mix(.9,10.5,k);vT=vec2(aP.x*2.,k);gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec2 vT;in vec3 vP;out vec4 o;void main(){float d=length(vP);// sat: multisampling may extrapolate past the edge
 float a=pow(sat(1.-abs(vT.x)),1.6)*pow(sat(1.-vT.y),1.5)*smoothstep(.0,.02,vT.y);
 a*=.7+.6*texture(uNoise,vec2(vP.x+eye.x,vP.y*.5+eye.w*7.)*.11).r;
 a*=smoothstep(4.,16.,d)*exp(-d*fog.a*1.2);o=vec4(vec3(1.,.58,.25)*a*.72,0.);}`,
  };
  S.ribbon = {
    vs: `layout(location=0) in vec4 aP;layout(location=1) in vec4 aC;layout(location=2) in vec2 aW;uniform float uMir;out vec4 vC;out vec2 vT;
void main(){// aP: s x h side, aC rgba, aW width and length position
 Fr f=frameAt(aP.x),g=frameAt(aP.x+1.);vec3 p=f.c+f.r*aP.y+f.u*aP.z*uMir,t=f.f;
 vec3 n=normalize(cross(t,normalize(p)));p+=n*aP.w*aW.x;vC=aC;vT=vec2(aP.w,aW.y);gl_Position=VP*vec4(p,1.);}`,
    fs: `in vec4 vC;in vec2 vT;out vec4 o;void main(){float x=abs(vT.x);float a=exp(-x*x*3.2)*(1.-smoothstep(.75,1.,x));
 float core=exp(-x*x*34.);vec3 c=vC.rgb*a*vC.a+vec3(1.)*core*vC.a*max(vC.r,max(vC.g,vC.b))*.35;o=vec4(c,0.);}`,
  };
  // Exhaust flames behind a car
  S.flame = {
    vs: `layout(location=0) in vec2 aP;uniform vec4 uA;uniform mat3 uB;uniform vec4 uF;uniform float uMir;out vec2 vT;out vec3 vP;
void main(){// uF: x offset, height, length, width
 vec3 a=uA.xyz+uB[0]*uF.x+uB[1]*uF.y*uMir+uB[2]*.12,b=a+uB[2]*uF.z;float k=aP.y+.5;vec3 p=mix(a,b,k);
 vec3 t=normalize(b-a),n=cross(t,normalize(p));float ln=length(n);n=ln>1e-3?n/ln:uB[0];if(dot(n,uB[0])<0.)n=-n;// else the two cancel out and the flame has no width
 n=normalize(mix(uB[0],n,smoothstep(.05,.35,ln)));
 p+=n*aP.x*uF.w*mix(1.,2.1,k);p+=uB[1]*uMir*(-.08*k);vT=vec2(aP.x*2.,k);vP=p;gl_Position=VP*vec4(p,1.);}`,
    fs: `in vec2 vT;in vec3 vP;out vec4 o;uniform vec4 uCol;void main(){
 float x=abs(vT.x),k=sat(vT.y);float n=texture(uNoise,vec2(vT.x*.3,k*.7-eye.w*3.1)).r;
 float w=mix(.55,.95,k)*(.8+.4*n);float a=sat(1.-x/w);a=a*a*pow(1.-k,1.35);
 float core=pow(sat(1.-x*3.4),1.5)*pow(1.-k,2.6);float dia=.75+.25*sin(k*34.-eye.w*50.);
 o=vec4((uCol.rgb*a*2.6+vec3(1.)*core*3.6*dia)*uCol.a,0.);}`,
  };
  // Name board over the finish line
  S.board = {
    vs: `layout(location=0) in vec2 aP;uniform vec4 uH;uniform float uMir;out vec2 vT;out vec3 vP;
void main(){Fr f=frameAt(uH.x);vP=f.c+f.r*aP.x*uH.z+f.u*(uH.y+aP.y*uH.w)*uMir;vT=vec2(aP.x+.5,.5-aP.y);gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec2 vT;in vec3 vP;out vec4 o;uniform sampler2D uTex;void main(){vec3 c=texture(uTex,vT).rgb;
#if T==1
 c*=1.7;
#else
 c*=2.6;
#endif
 o=vec4(haze(c,vP),1.);}`,
  };
  // Upright holographic arrows above the boost pads
  S.holo = {
    vs: `layout(location=0) in vec2 aP;uniform vec4 uH;out vec2 vT;out vec3 vP;
void main(){Fr f=frameAt(uH.x);vP=f.c+f.r*(uH.y+aP.x*3.4)+f.u*(uH.z+(aP.y+.5)*1.15);vT=aP*2.;gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec2 vT;in vec3 vP;out vec4 o;uniform vec4 uH;void main(){
 float e=smoothstep(.86,.98,max(abs(vT.x),abs(vT.y)));float v=vT.y*.5+abs(vT.x)*.9-fract(eye.w*1.6)*.8;
 float g=smoothstep(.1,.2,fract(v*1.25))*(1.-smoothstep(.55,.65,fract(v*1.25)))*step(abs(vT.x),.8);
 float a=(e*.5+g*.75*(1.-abs(vT.y)))*(.75+.25*sin(vT.y*40.+eye.w*14.))*uH.w;o=vec4(vec3(.05,.62,1.)*a*1.6,0.);}`,
  };

  // Floating sign over one lane of a choice gate
  S.perk = {
    vs: `layout(location=0) in vec2 aP;uniform vec4 uH;out vec2 vT;out vec3 vP;
void main(){Fr f=frameAt(uH.x);vP=f.c+f.r*(uH.y+aP.x*uH.w)+f.u*(uH.z+aP.y*uH.w*.8);vT=aP*2.;gl_Position=VP*vec4(vP,1.);}`,
    fs: `in vec2 vT;in vec3 vP;out vec4 o;uniform sampler2D uTex;uniform vec4 uCol,uKind;// uCol: rgb, strength; uKind: icon
void main(){vec2 a=abs(vT);float cut=max(max(a.x,a.y),(a.x+a.y)*.62);if(cut>1.)discard;
 float rim=smoothstep(.86,.95,cut),in1=smoothstep(.9,.2,cut);
 vec2 t=vT*vec2(.46,-.58)+.5;float ic=t.y>0.&&t.y<1.&&t.x>0.&&t.x<1.?texture(uTex,vec2((uKind.x+t.x)/uKind.y,t.y)).r:0.;
 float scan=.86+.14*sin(vT.y*60.+eye.w*9.),sweep=smoothstep(.12,.0,abs(fract(vT.y*.25-eye.w*.5)-.5));
 vec3 c=uCol.rgb*(rim*2.6+in1*.20*scan+sweep*.25)+mix(uCol.rgb,vec3(1.),.72)*ic*1.9;
 float k=sat(rim*.75+in1*.46+ic)*uCol.a;o=vec4(c*uCol.a,k*.72);}`,
  };
  // Shield bubble and pressure wave around a car
  S.aura = {
    vs: `layout(location=0) in vec2 aP;uniform vec4 uA,uF;uniform mat4 uM;uniform float uMir;out vec2 vT;
void main(){vec3 p=uA.xyz+cr.xyz*aP.x*uF.x+cu.xyz*aP.y*uF.y;vT=aP*2.;gl_Position=uM*vec4(p,1.);}`,
    fs: `in vec2 vT;out vec4 o;uniform vec4 uCol,uKind;// uKind: 0 shield 1 wave, progress
void main(){float r=length(vT);if(r>1.)discard;float a;
 if(uKind.x<.5){vec2 q=vT*vec2(7.,8.1);q.y+=mod(floor(q.x),2.)*.5;vec2 f=abs(fract(q)-.5);float hx=smoothstep(.40,.5,max(f.x,f.y));
  a=pow(r,5.)*.85*(1.-smoothstep(.94,1.,r))+hx*.10*r+.05*r;a*=.8+.2*sin(eye.w*6.+vT.y*5.);}
 else{float w=1.-uKind.y;a=smoothstep(w-.22,w,r)*(1.-smoothstep(w,w+.05,r))*uKind.y*1.6;}
 o=vec4(uCol.rgb*a*uCol.a*1.7,a*.12*uCol.a);}`,
  };
  // Bolted wing: a small lit mesh in the axes of the car, see wings.js. It
  // takes the same light as the car picture in every world.
  S.part = {
    vs: `layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in vec4 aC;uniform vec4 uA;uniform mat3 uB;uniform mat4 uM;uniform float uMir;
out vec3 vP,vN,vL,vO;out vec4 vC;
void main(){vec3 p=uA.xyz+uB[0]*aP.x+uB[1]*aP.y*uMir+uB[2]*aP.z;vP=p;vN=uB[0]*aN.x+uB[1]*aN.y*uMir+uB[2]*aN.z;vL=aN;vO=aP;vC=aC;gl_Position=uM*vec4(p,1.);}`,
    fs: `in vec3 vP,vN,vL,vO;in vec4 vC;out vec4 o;uniform vec4 uPaint,uHue,uA;uniform float uMir;
// vC: shade, two coordinates, kind   uPaint: rgb, finish   uHue: rgb of the lamps, strength
void main(){int kind=int(vC.a+.5);vec2 q=vC.yz;float wide=fwidth(q.y);vec2 grid=vec2(vO.x,vO.z-vO.y)*vec2(46.,58.),step2=fwidth(grid);
 if(kind==4){vec2 e=max(1.-q*q,0.);o=vec4(0.,0.,0.,vC.x*e.x*e.x*e.y*e.y);return;}
 if(kind==5){// Lamp: a thin core, its glow falls off to nothing at the edge of the quad
  float t=abs(q.y),w=max(wide,.05),end=smoothstep(1.,.74,abs(q.x))*vC.x;
  float core=sat((.14-t)/w+.5)*min(1.,.36/w),glow=pow(sat(1.-t),2.6)*.30;
  vec3 c=uHue.rgb*(core*1.1+glow)+core*.04;o=vec4(c*uHue.a*end*exp(-length(vP)*fog.a),sat(core+glow*1.6)*end);return;}
 vec3 N=normalize(vN),V=-normalize(vP),n=normalize(vL),R=reflect(-V,N),a,c,env,spec=vec3(0.);
#if T==3
 n=vec3(N.x,N.y*uMir,-N.z);
#endif
 float ao=vC.x*(1.-.66*exp(-dot(q,q))),nv=sat(dot(N,V)),gl=1.,k0=.045;int fin=int(uPaint.a+.5);
 vec2 cell=floor(grid);float weave=mix(.5,mod(cell.x+cell.y,2.),smoothstep(.55,.2,max(step2.x,step2.y)));
 vec3 carbon=vec3(.020,.021,.024)*(.55+.9*weave);
 if(kind==1){a=pow(uPaint.rgb*.85,vec3(2.2));
  if(fin==1)gl=.14;else if(fin==2){a*=.75+.9*pow(h21(floor(vO.xz*170.)+3.),3.);k0=.07;}
  else if(fin==3)a=mix(a,mix(a.gbr,a.brg,smoothstep(-.5,.6,n.x))+.05,smoothstep(.98,.55,nv)*.85);
  else if(fin==4){a*=.28;k0=.5;}else if(fin==5){a=carbon+a*.1;k0=.08;}}
 else if(kind==0){a=carbon;k0=.06;gl=.6;}
 else if(kind==2){a=vec3(.026,.029,.036);k0=.08;gl=.5;}
 else{a=vec3(.27,.29,.33);k0=.12;}
 float fr=k0+.7*pow(min(1.-nv,.8),3.6);// not up to the very edge, that would sparkle
#if T==0
 float s0=uA.w,side=n.x;vec3 amb=mix(vec3(.10,.075,.15),vec3(.14,.17,.27),n.y*.5+.5)+cSky[0].rgb*.55;
 vec4 z=texture(uNoise,vec2(n.y*.18+.3,(s0+vO.x*2.+n.z*2.)/46.+side*.12));
 vec3 pass=mix(vec3(.05,.65,1.),vec3(1.,.08,.42),smoothstep(-.25,.35,side+vO.x*.22))*smoothstep(.5,.72,z.r)*sat(abs(side)*1.9+.16);
 float d=mod(s0+22.,40.)-20.,d2=mod(s0+2.,40.)-20.;vec3 L1=normalize(vec3(-6.4,8.,d)),L2=normalize(vec3(6.4,8.,d2));
 if(under(s0)){float k=mod(s0-cTun.x-2.,16.)-8.;L1=L2=normalize(vec3(0.,6.5,k));amb*=1.7;}
 vec3 nl=vec3(n.x,n.y,-n.z),rl=reflect(vec3(0.,-.25,.97),nl),lc=vec3(1.,.66,.34);float w1=60./(d*d+90.),w2=60./(d2*d2+90.);
 c=a*(amb*2.+lc*(max(dot(nl,L1),0.)*w1+max(dot(nl,L2),0.)*w2)*1.15+pass*.42);
 spec=lc*(pow(max(dot(rl,L1),0.),42.)*w1+pow(max(dot(rl,L2),0.),42.)*w2)*4.;
 env=skyCol(normalize(vec3(R.x,abs(R.y)+.02,R.z)),3.5)*2.2;spec+=env*(fr*.8+.03)+pass*(fr*1.1+.10);
#elif T==1||T==2
 float sh=shadowAt(vP+N*.2+vec3(0.,.6,0.),.002),nl=max(dot(N,sun.xyz),0.);vec3 H=normalize(sun.xyz+V);
 c=a*(sunC.rgb*nl*.72*sh+mix(ambD.rgb,ambU.rgb,n.y*.5+.5)*1.12);
 env=skyCol(normalize(vec3(R.x,abs(R.y)+.03,R.z)),2.5);
 if(R.y<0.)env=mix(env,vec3(.04,.12,.22),.6);
 spec=env*(fr*1.1+.03)+sunC.rgb*sh*(pow(max(dot(N,H),0.),90.)*1.1+pow(max(dot(N,H),0.),20.)*.05);
#if T==2
 c+=a*vec3(.40,.43,.5)*max(dot(n,vec3(-.35,.5,.79)),0.)*.75;
 spec+=vec3(.05,.7,1.)*smoothstep(.35,.7,abs(n.x))*(.35+smoothstep(.78,.95,sin((uA.w+n.z*7.)*.0668+n.y*2.)*.5+.5))*(fr+.12);
#endif
#else
 c=a*(max(dot(n,normalize(vec3(-.45,.8,.5))),0.)*1.05+mix(vec3(.08,.11,.16),vec3(.34,.37,.42),n.y*.5+.5));
 spec=skyCol(reflect(vec3(0.,-.12,-1.),n),0.)*(fr*.8+.07);
#endif
 // The tail lamps below throw a little red against the underside
 c+=a*vec3(1.,.04,.05)*max(-n.y,0.)*.12;c=c*ao+spec*gl*(.25+.75*ao);
#if T<3
 c=haze(c,vP);
#endif
 o=vec4(c,1.);}`,
  };

  // ---- post ----------------------------------------------------------------
  const quad = `out vec2 vT;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vT=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
  S.blur = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex,uDepth,uWet;uniform vec4 uP,uHeat;uniform float uCap;// uP: x strength, y near, z far, w radial; uCap: longest streak
// Spray lies on a layer of its own, see gl-wet.js
// a car clears the motion mask; in front of a car the spray never closes
vec4 over(vec3 c,float a){vec4 w=texture(uWet,vT);float most=mix(1.,.17,smoothstep(.6,.1,a)),l=most*(1.-exp(-w.a/most));
 // and dark parts of it stay dark, even when the sun lights the smoke
 vec3 y=vec3(.3,.59,.11);l*=mix(1.,min(1.,(.016+.26*dot(c,y))/max(dot(w.rgb,y)/max(w.a,.01)*l,1e-3)),smoothstep(.6,.1,a));return vec4(c*(1.-l)+w.rgb*(w.a<.002?1.:l/w.a),1.);}
void main(){
 vec4 c0=texture(uTex,vT);float z=texture(uDepth,vT).r,vz=uP.y*uP.z/(uP.z-z*(uP.z-uP.y));
 vec2 n=vT*2.-1.;vec3 P=(cf.xyz+cr.xyz*n.x*cr.w+cu.xyz*n.y*cu.w)*vz;
 vec4 q=PVP*vec4(P+ed.xyz,1.);vec2 v=vec2(0.);if(q.w>.05)v=(n-q.xy/q.w)*.5*uP.x;
 v+=(vT-vec2(.5,.56))*uP.w*smoothstep(.12,.75,length((vT-vec2(.5,.56))*vec2(1.2,1.)));
 float l=length(v*vec2(res.x*res.w,1.)),cut=min(1.,uCap/max(l,1e-5));
 // Barriers and chevron walls stay readable
 cut*=1.-.6*smoothstep(.955,.965,c0.a)*(1.-smoothstep(.982,.99,c0.a));v*=cut;l*=cut;
 if(uHeat.w>0.){vec2 h=(vT-uHeat.xy)*vec2(res.x*res.w,1.);float a=exp(-dot(h,h)/(uHeat.z*uHeat.z))*uHeat.w;
  // Hot air bends the road, never the car itself
  vec2 w=(texture(uNoise,vT*vec2(3.,2.)+vec2(0.,eye.w*1.3)).rg-.5)*.022*a*c0.a;vec4 q=texture(uTex,vT+w);if(q.a>.9)c0=q;v+=w*.3;}
 if(l*res.y<.75||c0.a<.02){o=over(c0.rgb,c0.a);return;}
 // As many taps as the streak has pixels, about two apart: no noise needed
 int m=int(clamp(ceil(l*res.y*.25),2.,12.));float w=1.;vec3 s=min(c0.rgb,vec3(24.));vec2 e=v*c0.a*.5/float(m);
 for(int i=1;i<=m;i++){for(int k=-1;k<2;k+=2){vec4 t=textureLod(uTex,vT+e*float(i*k),0.);t.a=smoothstep(.93,.97,t.a);s+=min(t.rgb,vec3(24.))*t.a;w+=t.a;}}
 o=over(s/w,c0.a);}`,
  };
  S.down = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex;uniform vec4 uP;
vec3 g(vec2 d){return textureLod(uTex,vT+d*uP.xy,0.).rgb;}
void main(){vec3 a=g(vec2(-1.,-1.)),b=g(vec2(1.,-1.)),c=g(vec2(-1.,1.)),d=g(vec2(1.,1.)),e=g(vec2(0.));
 vec3 s=e*.25+(a+b+c+d)*.125+(g(vec2(-2.,0.))+g(vec2(2.,0.))+g(vec2(0.,-2.))+g(vec2(0.,2.)))*.0625;
 if(uP.z>0.){s=min(s,vec3(30.));float l=max(s.r,max(s.g,s.b));s*=smoothstep(uP.z*.55,uP.z*1.6,l);s/=1.+max(s.r,max(s.g,s.b))*.05;}
 o=vec4(max(s,0.),1.);}`,
  };
  S.up = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex;uniform vec4 uP;
void main(){vec2 d=uP.xy;vec3 s=textureLod(uTex,vT,0.).rgb*4.;
 s+=(textureLod(uTex,vT+vec2(d.x,0.),0.).rgb+textureLod(uTex,vT-vec2(d.x,0.),0.).rgb+textureLod(uTex,vT+vec2(0.,d.y),0.).rgb+textureLod(uTex,vT-vec2(0.,d.y),0.).rgb)*2.;
 s+=textureLod(uTex,vT+d,0.).rgb+textureLod(uTex,vT-d,0.).rgb+textureLod(uTex,vT+vec2(d.x,-d.y),0.).rgb+textureLod(uTex,vT+vec2(-d.x,d.y),0.).rgb;
 o=vec4(s/16.*uP.z,1.);}`,
  };
  S.rays = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex,uDepth;uniform vec4 uP;// sun in screen space, strength
void main(){// Two passes: a short march with depth test, then a long one over its result
 vec2 d=(uP.xy-vT)*uP.z/12.;vec2 p=vT;vec3 s=vec3(0.);float w=1.;
 for(int i=0;i<12;i++){vec3 c=textureLod(uTex,p,0.).rgb;if(uP.w<.5){c=textureLod(uDepth,p,0.).r>=1.?min(max(c-.9,0.),vec3(4.)):vec3(0.);}s+=c*w;w*=uP.w<.5?.99:.86;p+=d;}
 o=vec4(s/12.,1.);}`,
  };
  S.grade = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex,uBloom,uRays;uniform vec4 uP,uG,uSun,uDrop;// uP: exposure bloom vignette grain; uG: ca, boost, flash, rays
vec3 aces(vec3 x){const mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
 x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return sat(b*x);}
vec3 film(vec3 x){// keeps saturated paint-like colours
 vec3 k=x*(1.+x*.36)/(1.+x*.80);return sat(k*1.1);}
uniform sampler2D uLens;// drops on the lens, see gl-wet.js; uDrop: on, mist
void main(){
 vec2 t=vT;float e=smoothstep(.2,.72,length((vT-.5)*vec2(1.,.8)));
 vec4 le=uDrop.x>0.?texture(uLens,vT):vec4(0.);le.rg=le.rg*2.-1.;
 // The track of a drop bends what is behind it a little
 float trk=smoothstep(.03,.2,le.b)*(1.-smoothstep(.34,.5,le.b));vec2 tl=le.rg*.33/max(le.b,.05);t+=tl*.05*trk;
 vec2 d=(vT-.5)*uG.x*e;vec3 c;
 if(uG.x>0.){c=vec3(texture(uTex,t+d).r,texture(uTex,t).g,texture(uTex,t-d).b);}else c=texture(uTex,t).rgb;
 vec3 b=texture(uBloom,t).rgb;c+=b*(uP.y+uDrop.y*.18*e);
 if(le.b>.35){// a drop holds the whole view, small and upside down, and a bright rim below
  float in1=smoothstep(.36,.9,le.b),r=length(le.rg);vec2 q=mix(vT,vec2(.5,.62),.5)-le.rg*(.55+.45*r*r)*vec2(.27,.36);vec3 s=vec3(0.);
  for(int i=0;i<4;i++)s+=texture(uTex,clamp(q+(vec2(float(i&1),float(i>>1))-.5)*.012,.002,.998)).rgb;s=s*.25+texture(uBloom,q).rgb*uP.y;
  float rim=smoothstep(.62,.95,r)*sat(dot(le.rg/max(r,.01),vec2(.35,-.94)));s=s*1.08+(b*.8+s*.9+vec3(.05,.055,.07))*rim*1.5+vec3(.75,.8,.9)*smoothstep(.2,.08,length(le.rg-vec2(-.38,.46)))*.55;
  c=mix(c,s,in1);}
 else if(trk>0.){float k=dot(tl,vec2(.45,-.9));c=c*(1.+trk*.5*k)+(b*.8+c*.6+vec3(.09,.1,.12))*trk*smoothstep(.25,.8,k);}
 if(uG.w>0.)c+=texture(uRays,t).rgb*uG.w;
 // Lens ghosts while the sun is visible
 if(uSun.z>0.){vec2 a=vec2(res.x*res.w,1.),v=(.5-uSun.xy);vec3 g=vec3(0.);
  for(int i=0;i<4;i++){float k=i==0?.55:i==1?1.25:i==2?1.62:2.1;vec2 q=(vT-(uSun.xy+v*k))*a;float r=length(q)/(i==0?.05:i==1?.028:i==2?.09:.16);
   g+=(i==0?vec3(.5,.8,1.):i==1?vec3(1.,.5,.2):i==2?vec3(.2,.6,.9):vec3(.9,.5,.8))*smoothstep(1.,.75,r)*(.35+.65*smoothstep(.55,1.,r))*.05;}
  float st=exp(-abs((vT-uSun.xy).y)*70.)*exp(-abs((vT-uSun.xy).x)*2.6);c+=(g+uSun.w*vec3(.5,.7,1.)*st*.32)*uSun.z;}
 c*=uP.x;
#if T==0
 c=aces(c*1.18);c=pow(c,vec3(1.02,1.,.965));float l=dot(c,vec3(.25,.6,.15));c=mix(vec3(l),c,1.13);
 c+=vec3(.0008,.0011,.0042)*(1.-l);c*=mix(.90,1.,smoothstep(0.,.12,l));
#elif T==1
 c=film(c);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.16);c=mix(c,c*c*(3.-2.*c),.42);
#else
 c=aces(c*1.12);float l=dot(c,vec3(.25,.6,.15));c=mix(vec3(l),c,1.08);c*=mix(vec3(.93,.985,1.07),vec3(1.05,1.,.93),smoothstep(.05,.6,l));
 c+=vec3(.0005,.001,.003)*(1.-l);
#endif
 c=sat(c);
 float vg=smoothstep(1.05,.32,length((vT-.5)*vec2(1.06,.96)*1.25));c*=mix(1.-uP.z,1.,vg);
 c+=uG.y*vec3(.003,.018,.03)*(1.-vg);c=mix(c,vec3(1.),uG.z);
 c=pow(sat(c),vec3(1./2.2));
 float n=h21(gl_FragCoord.xy+fract(eye.w)*431.)-.5;c+=n*(uP.w*(1.-l*.7)+1./255.);
 o=vec4(c,dot(c,vec3(.299,.587,.114)));}`,
  };
  S.fxaa = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex;uniform vec4 uP;// texel, sharpen, 1 smooth at the drawn size, 2 only enlarge
void main(){vec2 p=uP.xy;vec4 m=texture(uTex,vT);
 float a=texture(uTex,vT+p*vec2(-1.,-1.)*.75).a,b=texture(uTex,vT+p*vec2(1.,-1.)*.75).a,c=texture(uTex,vT+p*vec2(-1.,1.)*.75).a,d=texture(uTex,vT+p*vec2(1.,1.)*.75).a;
 float lo=min(m.a,min(min(a,b),min(c,d))),hi=max(m.a,max(max(a,b),max(c,d)));
 vec3 r=m.rgb;
 if(uP.w<1.5&&hi-lo>max(.035,hi*.11)){vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d));float k=max((a+b+c+d)*.03,.0078);
  g=clamp(g/(min(abs(g.x),abs(g.y))+k),-7.,7.)*p;
  vec3 A=.5*(texture(uTex,vT+g*(1./3.-.5)).rgb+texture(uTex,vT+g*(2./3.-.5)).rgb),B=A*.5+.25*(texture(uTex,vT-g*.5).rgb+texture(uTex,vT+g*.5).rgb);
  float l=dot(B,vec3(.299,.587,.114));r=l<lo||l>hi?A:B;
  // Things one dot wide would break into dashes: the more a dot stands alone, the more it takes from its neighbours
  if(uP.w>.5){vec4 e=texture(uTex,vT+vec2(p.x,0.)),f=texture(uTex,vT-vec2(p.x,0.)),h=texture(uTex,vT+vec2(0.,p.y)),i=texture(uTex,vT-vec2(0.,p.y));
   float av=(e.a+f.a+h.a+i.a)*.25,k2=sat(abs(av-m.a)/max(max(hi,max(max(e.a,f.a),max(h.a,i.a)))-min(lo,min(min(e.a,f.a),min(h.a,i.a))),.01));k2=smoothstep(.25,1.,k2)*.8;r=mix(r,(e.rgb+f.rgb+h.rgb+i.rgb)*.25,k2);}}
 else if(uP.z>0.){vec3 s=texture(uTex,vT+vec2(p.x,0.)).rgb+texture(uTex,vT-vec2(p.x,0.)).rgb+texture(uTex,vT+vec2(0.,p.y)).rgb+texture(uTex,vT-vec2(0.,p.y)).rgb;
  r+=clamp(m.rgb*4.-s,-.12,.12)*uP.z;}
 o=vec4(r,1.);}`,
  };

  // ---- title picture and garage floor --------------------------------------
  S.title = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex,uOld;uniform vec4 uP,uV,uW;// uP: time blend from to; uV: scale offset; uW: pointer
vec3 pic(sampler2D s,vec2 t,float k){vec2 q=clamp(t,vec2(.002),vec2(.998));vec3 c=texture(s,q).rgb;return c;}
float body(vec2 t){vec2 q=(t-vec2(.66,.60))/vec2(.36,.27);return 1.-smoothstep(.62,1.1,length(q));}
vec3 view(sampler2D s,vec2 u,float id){
 float t=uP.x;vec2 par=uW.xy*.006;vec2 q=u*uV.xy+uV.zw;
 float m=body(q);vec2 drift=vec2(sin(t*.23),cos(t*.19))*.0032;q+=mix(par*-1.6+drift*2.,par+drift*.4,m);
 q=(q-.5)*(.985-.008*sin(t*.17))+.5;
 vec2 w=q;
 if(id<.5){// koi swims, road water ripples
  float k=smoothstep(.5,.62,q.x)*smoothstep(.4,.24,q.y);w+=vec2(sin(t*1.7-q.x*17.),sin(t*2.1-q.x*21.+q.y*8.))*vec2(.0022,.0058)*k;
  float r=smoothstep(.78,.96,q.y)+smoothstep(.55,.62,q.y)*smoothstep(.36,.2,q.x);w.x+=(texture(uNoise,vec2(q.x*2.,q.y*3.-t*.25)).r-.5)*.012*r;
 }else if(id<1.5){float r=smoothstep(.43,.6,q.y)*(1.-m);w+=(texture(uNorm,q*vec2(3.,7.)+t*.03).xy-.5)*.0045*r;
  float c=smoothstep(.4,.1,q.y);w.x+=c*sin(t*.12)*.004;}
 else{float r=smoothstep(.7,.95,q.y);w.x+=(texture(uNoise,vec2(q.x*1.4,q.y*2.-t*.5)).r-.5)*.007*r;}
 vec3 c=pic(s,w,0.);float l=max(c.r,max(c.g,c.b));
 float a=uV.x>0.?1.:1.;
 if(id<.5){// rain in two depths, lamp flicker, spray
  c+=c*c*1.1*(.5+.5*sin(t*2.3+q.x*9.))*smoothstep(.55,1.,l)*.5;
  for(int k=0;k<3;k++){float z=1.+float(k)*.8;vec2 p=vec2(u.x*res.x*res.w+u.y*.16,u.y)*vec2(26.,2.2)*z;p.y-=t*(5.5+z);p.x+=float(k)*5.;vec2 i=floor(p),f=fract(p)-.5;
   float h=h21(i);f.x+=(h-.5)*.7;c+=vec3(.55,.75,1.)*smoothstep(.06,.0,abs(f.x))*smoothstep(.5,.1,abs(f.y))*step(.66,h)*(.16/z)*(.6+l);}
 }else if(id<1.5){float g=texture(uNoise,q*9.+t*.05).b*texture(uNoise,q*7.-t*.06).b;c+=vec3(1.,.97,.85)*smoothstep(.5,.62,g)*smoothstep(.45,.62,q.y)*(1.-m)*step(q.x,.52+.3*q.y)*1.1;
  vec2 sn=vec2(1.,.02);c+=vec3(1.,.9,.7)*exp(-length((q-sn)*vec2(1.6,1.))*3.)*.18;}
 else{float g=length((q-vec2(.522,.155))*vec2(1.78,1.));c+=vec3(1.,.55,.22)*(.018/(g+.03))*(.8+.2*sin(t*3.));
  for(int k=0;k<14;k++){float h=h11(float(k)*3.1),f=fract(t*(.55+h*.7)+h*5.);vec2 p=vec2(.86+h*.05+f*(.16+.2*h),.63-.03*h-f*(.12*h11(h*77.))+f*f*.14);
   vec2 v=(q-p)*vec2(1.78,1.);float d=length(v*vec2(.35,1.)+v.yx*vec2(0.,.2));c+=vec3(1.,.5,.14)*smoothstep(.0042,.0,d)*(1.-f)*4.;}}
 // A soft light sweeps over the bodywork
 float sw=fract(t*.11)*2.2-.6;float gl=exp(-pow((q.x+q.y*.45-sw)*8.,2.))*m;c+=c*gl*.55;
 return c;}
void main(){vec2 u=vec2(vT.x,1.-vT.y);vec3 c=view(uTex,u,uP.w);
 if(uP.y<1.){float w=smoothstep(0.,1.,uP.y*1.5-u.x*.5);vec3 b=view(uOld,u,uP.z);c=mix(b,c,w)+vec3(.75,1.,.1)*exp(-pow((uP.y*1.5-u.x*.5-.5)*26.,2.))*.9*(1.-uP.y);}
 o=vec4(c,1.);}`,
  };
  S.titleOut = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex,uBloom;uniform vec4 uP;// portrait, time
void main(){vec3 c=texture(uTex,vT).rgb+texture(uBloom,vT).rgb*uP.z;c=pow(sat(c),vec3(1./2.2));
 float k=uP.x>.5?smoothstep(.36,.62,vT.y):1.;float l=uP.x>.5?1.:mix(.16,1.,smoothstep(.0,.52,vT.x));
 c*=mix(vec3(.10,.13,.2),vec3(1.),k*l);c=mix(c,vec3(.02,.035,.075),uP.x>.5?1.-k:(1.-l)*.62);
 c*=mix(.72,1.,smoothstep(.0,.2,vT.y))*mix(.7,1.,smoothstep(1.,.82,vT.y));
 c+=(h21(gl_FragCoord.xy+fract(uP.y)*97.)-.5)*.02;o=vec4(c,1.);}`,
  };
  S.studio = {
    vs: `out vec2 vT;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);vT=p;gl_Position=vec4(p,.9999,1.);}`,
    fs: `in vec2 vT;out vec4 o;uniform vec4 uP,uE;uniform vec3 uGlow;// uP: aspect, floor line, pass; uE: opening, height of the floor below the eye, 1 for a real car
${GLCars.road}
void main(){vec2 p=vec2(vT.x*uP.x,vT.y);float fl=uP.y;vec3 c;
 if(uP.z>.5){float k=smoothstep(fl,-1.,p.y);if(p.y>fl)discard;float a=.62+.36*k;vec3 g=uGlow*exp(-dot(p-vec2(0.,fl-.16),(p-vec2(0.,fl-.16))*vec2(.7,20.)))*.34;
  float gr=smoothstep(.985,1.,cos(p.x/(1.05-p.y)*34.))*.05;
  if(uE.z>.5){// a real car stands on it: shade below the floor and at every tyre
   float z=uE.y*uE.x/min(p.y-uE.w,-1e-3);vec2 q=shadeOf(z,p.x/uE.x*z,car[0],cm[0],true);float t=q.x*q.y;g=uGlow*exp(-pow(length(vec2(p.x/uE.x*z-car[0].y,z-car[0].x)*vec2(.9,.55)),2.)*.22)*.30*q.y;
   o=vec4((vec3(.012,.018,.03)*a+gr*k*uGlow+vec3(.02,.028,.04)*exp(-abs(z-car[0].x)*.12))*t+g*mix(.25,1.,q.x),1.-(1.-a)*mix(.25,1.,t));return;}
  o=vec4(vec3(.012,.018,.03)*a+g+gr*k*uGlow,a);return;}
 c=mix(vec3(.008,.013,.026),vec3(.035,.06,.11),exp(-dot(p-vec2(0.,.1),p-vec2(0.,.1))*.7));
 float st=0.;for(int i=0;i<5;i++){float x=(float(i)-2.)*.92;float d=abs(p.x-x-p.y*.22);st+=smoothstep(.035,.0,d)*smoothstep(-.5,.2,p.y)*smoothstep(1.05,.5,p.y);st+=exp(-d*7.)*.1;}
 c+=mix(vec3(.4,.7,1.),uGlow,.5)*st*.42;c+=uGlow*exp(-abs(p.y-fl)*9.)*.07;o=vec4(c,1.);}`,
  };
  // The garage is drawn larger than it is shown: tone first, then the mean
  S.studioOut = {
    plain: 1,
    vs: quad,
    fs: `in vec2 vT;out vec4 o;uniform sampler2D uTex,uBloom,uFar;uniform vec4 uP;
void main(){vec3 halo=texture(uBloom,vT).rgb*.10+texture(uFar,vT).rgb*.08,s=vec3(0.);
 for(int i=0;i<4;i++){vec3 c=texture(uTex,vT+uP.xy*vec2(float(i&1)*2.-1.,float(i>>1)*2.-1.)).rgb+halo;
  c=c*(1.+c*.3)/(1.+c*.72);c=sat(c*1.14);c=mix(c,c*c*(3.-2.*c),.35);float l=dot(c,vec3(.3,.59,.11));c=max(mix(vec3(l),c,1.2),0.);s+=pow(c,vec3(1./2.2))*.25;}
 o=vec4(s,1.);}`,
  };

  Object.assign(S, vtWet.shaders, GLCars.shaders);
  function source(name, t) {
    const p = S[name],
      d = `#define T ${t}\n`;
    const common = head + d + frameBlock;
    return [
      common + (p.plain ? '' : track) + p.vs,
      common + (p.plain ? 'uniform sampler2D uNoise,uNorm;float ign(vec2 p){p+=5.588238*mod(floor(eye.w*60.),64.);return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}\n' : shade) + p.fs,
    ];
  }
  return { source, names: Object.keys(S) };
})();
