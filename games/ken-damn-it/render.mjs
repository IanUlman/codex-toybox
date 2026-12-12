// Small WebGL 2 renderer. Coordinates are metres in the simulation and meshes.
// Each turned piece carries its own local grain coordinates.
import { parts, profile, tuning as T, add, sub, scale, length, cross, unit, world, dot } from './physics.mjs'

const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 wood;
uniform mat3 rotation;
uniform vec3 offset, viewRight, viewUp, viewDir;
uniform float aspect;
uniform vec3 ball;
uniform int kind;
out vec3 p,n,uv;
vec2 project(vec3 v){
  return 1.58*vec2(dot(v,viewRight)*aspect,dot(v,viewUp))/(1.-dot(v,viewDir)*.41);
}
vec2 margin(vec2 q){
  float excess=max(0.,abs(q.x)-.34);
  q.x=sign(q.x)*(min(abs(q.x),.34)+excess/(1.+excess/.131));
  if(q.y>.329) q.y=.329+(q.y-.329)/(1.+(q.y-.329)/.049);
  if(q.y<-.445) q.y=-.445+(q.y+.445)/(1.-(q.y+.445)/.072);
  return q;
}
void main(){
  p=rotation*point+offset;
  n=rotation*normal;
  uv=wood*1000.;
  vec2 q=project(p);
  // The fixed wide-angle view compresses extreme swings at the margins.
  // Translate the sphere as a unit so that its silhouette stays round.
  if(kind==4) q+=margin(project(ball))-project(ball);
  else q=margin(q);
  gl_Position=vec4(2.*q.x,2.*q.y+.15,-dot(p,viewDir),1.);
}`
const fragment = `#version 300 es
precision highp float;
precision highp int;
in vec3 p,n,uv;
uniform int kind;
uniform vec3 ball,joint,grip,viewDir;
out vec4 color;
float hash(vec2 p){
  vec3 h=fract(p.xyx*vec3(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
             mix(hash(i+vec2(0,1)),hash(i+vec2(1)),f.x),f.y);
}
float line(float d,float width){
  float aa=clamp(fwidth(d)*.52,.08,1.);
  return 1.-smoothstep(width-aa,width+aa,abs(d));
}
vec3 maple(){
  float x=uv.x;
  vec2 yz=uv.yz+vec2(18.,-9.);
  float a=length(yz)+sin(x*.062+uv.z*.17)*.37+.65*noise(vec2(x*.08,uv.z*.1));
  float rings=sin(a*3.5+sin(a*.73));
  float pores=noise(vec2(x*.17,a*3.6));
  float variation=.12*(noise(vec2(x*.03,a*.69))-.5)+.034*rings
    -.068*pow(max(rings,0.),8.)+.113*(pores-.5);
  vec3 wood=vec3(.98,.72,.43)+variation*vec3(.84,1.,1.16);
  float cut=0.;
  if(kind==0 || kind==1){
    float rim=kind==0 ? 64. : 58.;
    cut=line(x-rim+10.,.5)+line(x-rim+8.5,.26);
    if(kind==0 && length(uv.yz)>24.){
      wood=mix(wood,vec3(.77,.19,.09)+variation*.41,line(x-59.,2.36));
      wood=mix(wood,vec3(1.,.80,.44),line(x-59.,.32));
    } else if(kind==1 && length(uv.yz)>18.5) cut+=line(x-53.,.66);
    wood*=1.-.37*exp(-max(0.,x-7.)*.24);
    if(x>rim-10. && length(uv.yz)<(kind==0?24.:18.5)){
      cut=0.;
      wood*=.64+.32*smoothstep(0.,23.,length(uv.yz));
    }
  } else {
    if(kind==2) {
      cut=line(x+28.,.65)+line(x-61.,.61)+line(x-75.,.64)+line(x-78.,.29);
      wood=mix(wood,vec3(.43,.16,.063),line(x-66.,1.4));
      wood*=1.-.47*exp(-abs(x+33.)*.14);
    } else {
      wood*=1.-.32*exp(-abs(x-55.)*.17);
      cut=line(x-61.,.32);
    }
  }
  return mix(wood,vec3(.34,.156,.073),min(1.,cut)*.82);
}
void main(){
  vec3 N=normalize(n);
  vec3 V=normalize(viewDir-p*.54);
  vec3 L=normalize(vec3(-.79,.68,.39));
  vec3 H=normalize(V+L);
  float l=dot(N,L);
  float key=smoothstep(-.36,.97,l);
  float sky=.5+.5*N.y;
  float spec=max(0.,dot(N,H));
  float edge=pow(1.-max(0.,dot(N,V)),3.);
  vec3 base;
  vec3 light=vec3(.48,.36,.32)+vec3(.56,.59,.59)*key+.18*sky;
  float shine=.093*pow(spec,14.)+.15*edge;
  if(kind==4){
    float grain=noise(uv.xy*.8)*.038;
    base=vec3(.912,.147,.079)+vec3(.05,.071,.026)*key+grain;
    float stripe=line(uv.x-12.,.8)+line(uv.x-14.,.24);
    base=mix(base,vec3(1.,.835,.55),min(1.,stripe));
    if(uv.x>17. && length(uv.yz)<9.4){
      base=mix(vec3(.10,.035,.018),vec3(1.,.735,.45),smoothstep(22.,29.,uv.x));
    }
    light=vec3(.46,.24,.23)+vec3(.55,.73,.8)*key+.13*sky;
    vec3 reflection=reflect(-V,N);
    vec2 windowUV=vec2(dot(reflection,vec3(.53,0.,.85)),reflection.y);
    float frame=smoothstep(.022,.055,abs(fract(windowUV.x*7.)-.5));
    float panes=frame*smoothstep(.025,.05,abs(fract(windowUV.y*5.)-.5));
    float windowLight=smoothstep(.16,.32,reflection.y)*(1.-smoothstep(.28,.44,abs(windowUV.x)))
      *smoothstep(.08,.4,-reflection.x)*(1.-smoothstep(.66,.82,reflection.y));
    shine=.25*pow(spec,22.)+.67*pow(spec,180.)+.24*edge
          +windowLight*(.095+.18*panes)+.12*smoothstep(.7,1.,reflection.y);
  } else if(kind==5){
    base=vec3(.43,.29,.155)+.075*sin(uv.x*3.);
    light+=.24;
    shine=.025;
  } else {
    base=maple();
    float gap=max(0.,length(p-ball)-.03);
    light*=1.-.62*exp(-gap*125.);
    // Soft occlusion cast across the wood by the moving ball.
    vec3 d=ball-p;
    light*=1.-.31*smoothstep(.0,.04,dot(d,L))*(1.-smoothstep(.018,.045,length(cross(L,d))));
  }
  vec3 rgb=base*light+shine*vec3(1.,.885,.69);
  if(kind==4){
    float ao=min(length(p-joint)-.018,length(p-grip)-.012);
    rgb*=1.-.44*exp(-max(0.,ao)*70.);
  }
  color=vec4(rgb,1.);
}`

function makeProgram(gl) {
  const program=gl.createProgram()
  for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader=gl.createShader(type)
    gl.shaderSource(shader,source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
    gl.attachShader(program,shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  return program
}

// Join neighboring rings into a lathed mesh. Smooth the normal along each
// curved section but keep the bevels sharp where the profile changes direction.
function lathe(rows,origin,axis) {
  const u=unit(cross(axis,Math.abs(axis[2])<.9?[0,0,1]:[0,1,0]))
  const v=cross(axis,u), data=[], indices=[], count=64
  for (let j=0;j<rows.length;j++) {
    const [x,r]=rows[j], prev=rows[Math.max(0,j-1)], next=rows[Math.min(rows.length-1,j+1)]
    const slope=unit(add(unit([x-prev[0],r-prev[1],0]),unit([next[0]-x,next[1]-r,0])))
    for (let i=0;i<count;i++) {
      const a=i*2*Math.PI/count, c=Math.cos(a), s=Math.sin(a)
      const radial=add(scale(u,c),scale(v,s))
      data.push(...add(origin,add(scale(axis,x),scale(radial,r))),
        ...sub(scale(radial,slope[0]),scale(axis,slope[1])),x,c*r,s*r)
      if (j) {
        const a=j*count+i,b=j*count+(i+1)%count
        indices.push(a-count,b-count,a,b-count,b,a)
      }
    }
  }
  return {data:new Float32Array(data),indices:new Uint16Array(indices)}
}

function ballMesh() {
  const rows=[]
  for (let i=0;i<=48;i++){
    const a=(Math.PI-Math.asin(.0094/T.radius))*i/48
    rows.push([-T.radius*Math.cos(a),T.radius*Math.sin(a)])
  }
  rows.push([.0284,.0085],[.0276,.0076],[.0258,.0066],[.009,.0066],[.008,0])
  return lathe(rows,[0,0,0],unit([.34,-.60,.72]))
}

// Solve a hanging quadratic for the available slack. A lateral bow keeps
// the loop readable when the anchor passes directly above or below the ball.
function cord(s) {
  const span=sub(s.ball,s.anchor), size=length(span)
  const rise=Math.max(0,Math.min(1,span[1]/.12))
  const bow=unit([.36-.91*rise,-1,-.37-.68*rise])
  const at=(t,d)=>add(add(s.anchor,scale(span,t)),scale(bow,4*t*(1-t)*d))
  let lo=0,hi=s.taut?0:T.string
  for (let i=0;i<9 && hi>0;i++) {
    const mid=(lo+hi)/2
    let len=0,last=s.anchor
    for (let j=1;j<=16;j++){
      const p=at(j/16,mid)
      len+=length(sub(p,last))
      last=p
    }
    if (len<T.string+T.radius) lo=mid
    else hi=mid
  }
  const data=[],indices=[],sides=7
  for (let j=0;j<=32;j++) {
    const t=j/32, point=at(t,lo)
    const axis=unit(add(span,scale(bow,4*(1-2*t)*lo)))
    const u=unit(cross(axis,Math.abs(axis[2])<.95?[0,0,1]:[1,0,0]))
    const v=cross(axis,u)
    for (let i=0;i<sides;i++) {
      const a=i*2*Math.PI/sides
      const normal=add(scale(u,Math.cos(a)),scale(v,Math.sin(a)))
      data.push(...add(point,scale(normal,.00095)),...normal,t*size,0,0)
      if (j) {
        const a=j*sides+i,b=j*sides+(i+1)%sides
        indices.push(a-sides,b-sides,a,b-sides,b,a)
      }
    }
  }
  return {data:new Float32Array(data),indices:new Uint16Array(indices)}
}

const viewDir=unit([-.19,.145,1]), viewRight=unit(cross([0,1,0],viewDir))
const viewUp=cross(viewDir,viewRight), identity=[[1,0,0],[0,1,0],[0,0,1]]
export function renderer(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true, premultipliedAlpha:true})
  if (!gl) throw Error('WebGL 2 unavailable')
  const program=makeProgram(gl)
  const loc=name=>gl.getUniformLocation(program,name)
  const kind=loc('kind'), rot=loc('rotation'), pos=loc('offset')
  const ball=loc('ball'), joint=loc('joint'), grip=loc('grip'), aspect=loc('aspect')
  gl.uniform3fv(loc('viewDir'),viewDir)
  gl.uniform3fv(loc('viewRight'),viewRight)
  gl.uniform3fv(loc('viewUp'),viewUp)
  gl.enable(gl.DEPTH_TEST)
  function mesh({data,indices}) {
    const vao=gl.createVertexArray(), vbo=gl.createBuffer()
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER,vbo)
    gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)
    for (let i=0;i<3;i++) {
      gl.enableVertexAttribArray(i)
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,36,12*i)
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW)
    return {vao,vbo,count:indices.length}
  }
  const models=parts.map(p=>mesh(lathe(profile(p),
    p.axis===0?[0,T.cross,0]:[0,0,0],p.axis===0?[p.sign,0,0]:[0,p.sign,0])))
  models.push(mesh(ballMesh()))
  let ratio=1
  function resize(){
    const w=canvas.clientWidth, h=canvas.clientHeight
    const density=Math.min(2,devicePixelRatio,Math.sqrt(2400000/(w*h)))
    canvas.width=Math.round(w*density)
    canvas.height=Math.round(h*density)
    gl.viewport(0,0,canvas.width,canvas.height)
    ratio=h/w
    gl.uniform1f(aspect,ratio)
  }
  resize()
  const shade=document.querySelector('#shadow')
  return {resize,draw(s){
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.uniform3fv(ball,s.ball)
    gl.uniform3fv(joint,world(s.ken,[0,T.cross,0]))
    gl.uniform3fv(grip,s.ken.p)
    const line=cord(s)
    if (!models[5]) models.push(mesh(line))
    else {
      gl.bindBuffer(gl.ARRAY_BUFFER,models[5].vbo)
      gl.bufferSubData(gl.ARRAY_BUFFER,0,line.data)
    }
    models.forEach(({vao,count},i)=>{
      if (i===0 || i>=4) {
        const [axes,origin]=i===0?[s.ken.axes,s.ken.p]:i===4?[s.attitude,s.ball]:[identity,[0,0,0]]
        gl.uniformMatrix3fv(rot,false,axes.flat())
        gl.uniform3fv(pos,origin)
      }
      gl.uniform1i(kind,i)
      gl.bindVertexArray(vao)
      gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0)
    })
    const depth=dot(s.ball,viewDir)
    const height=Math.max(0,s.ball[1]+.38)
    const x=dot(s.ball,viewRight)*ratio*1.58/(1-depth*.41)
    shade.style.left=(50+100*Math.max(-.43,Math.min(.43,x)))+'%'
    shade.style.transform='translate(-50%,'+depth*140+'%) scale('+(1+height*3)+')'
    shade.style.opacity=Math.max(.05,.51-height*.88)
  }}
}
