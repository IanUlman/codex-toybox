// SI units. The grip is an acceleration-driven kinematic body. All dimensions
// also feed the renderer, including the profiles used for narrow-phase contact.
export const tuning = {
  hz: 240, gravity: 5.2, radius: .03, mass: .074, string: .255,
  cross: .045, eye: [-.055, .034, -.019],
  height: { start: -.05, min: -.125, max: .102, acceleration: 26, drag: 5.9, limit: 2.12 },
  tilt: { start: .32, min: -2.75, max: 2.75, acceleration: 46, drag: 7.5, limit: 6.5 },
  spin: { start: .65, acceleration: 60, drag: 8, limit: 8 },
  friction: .42, restitution: .24, rolling: .038, air: .12, angularDrag: .55,
  stableSpeed: .135, target: 3
}
const T = tuning
export const dt = 1/T.hz
export const add = (a,b) => [a[0]+b[0], a[1]+b[1], a[2]+b[2]]
export const sub = (a,b) => [a[0]-b[0], a[1]-b[1], a[2]-b[2]]
export const scale = (a,s) => [a[0]*s, a[1]*s, a[2]*s]
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
export const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
export const length = a => Math.sqrt(dot(a,a))
export const unit = a => scale(a,1/(length(a)||1))
export const clamp = (v,lo,hi) => Math.min(hi,Math.max(lo,v))

// Each lathe profile runs along its local axis toward the mouth. The final
// circular arc is an exact spherical dish, smooth even at very low velocities.
function part(name, axis, sign, profile, depth=0) {
  const shape = profile.map(([x,r])=>[x/1000,r/1000])
  const [end,mouth] = shape.at(-1)
  const curve = depth ? (mouth**2 + depth**2)/(2*depth) : 0
  return {name, axis, sign, shape, end, mouth, curve, center:end-depth+curve, depth}
}
export const parts = [
  part('big', 0, 1, [[0,12.7],[16,12.4],[25,13],[34,14.7],[41,17],[47,20.5],
    [52,24.5],[54,25.4],[61,26],[63,25.7],[64,25.1],[64,24]], .009),
  part('small', 0,-1, [[0,12.7],[18,12.2],[29,13],[38,15.5],[45,19],[49,21.2],
    [56,21.6],[57.5,21.2],[58,20.4],[58,18.5]], .0057),
  part('base', 1,-1, [[-47,10],[-32,11],[-30,12.8],[-28,12.8],[-26,11.3],
    [-22,10.6],[14,9],[29,8.8],[38,9.6],[48,11.4],[55,14],[58,15.5],
    [59,18.8],[60,19.7],[62,19.7],[64,17.6],[68,17.8],[75,20.3],[81,21.6],
    [83,21.2],[84,20.3],[84,18.6]], .006),
  part('spike',1,1, [[45,10],[58,10],[59,10.3],[61,10.3],[62,8.2],[72,7],
    [94,3.6],[103,2],[104,1.4],[104.5,0]])
]
export function profile(part) {
  const out = [...part.shape]
  if (part.depth) for (let i=15;i>=0;i--) {
    const r = i*part.mouth/16
    out.push([part.center - Math.sqrt(part.curve**2-r*r),r])
  }
  return out
}

export function pose(height, tilt, spin) {
  const c=Math.cos(tilt), s=Math.sin(tilt), a=Math.cos(spin), b=Math.sin(spin)
  return {p:[0,height,0], axes:[[c*a,s*a,b],[-s,c,0],[-c*b,-s*b,a]]}
}
export function rotate(axes,v) {
  return add(add(scale(axes[0],v[0]),scale(axes[1],v[1])),scale(axes[2],v[2]))
}
export const world = (ken,v) => add(ken.p,rotate(ken.axes,v))
export const local = (ken,p) => {
  const d=sub(p,ken.p)
  return [dot(d,ken.axes[0]),dot(d,ken.axes[1]),dot(d,ken.axes[2])]
}
const origin = () => [0,0,0]
export function initial() {
  const ken = pose(T.height.start,T.tilt.start,T.spin.start)
  const anchor = world(ken,T.eye)
  return {
    ken, anchor, height:T.height.start, tilt:T.tilt.start, spin:T.spin.start,
    rise:0, pitch:0, turn:0, velocity:origin(), omega:origin(),
    ball:add(anchor,[0,-T.string-T.radius,0]), v:origin(), w:origin(),
    attitude:[[1,0,0],[0,1,0],[0,0,1]], taut:true,
    ticks:0, balance:0, best:0, catches:0, counted:false, hit:0, tug:0, contact:null
  }
}

function drive(x,v,input,axis) {
  v=clamp(v+(input*axis.acceleration-axis.drag*v)*dt,-axis.limit,axis.limit)
  x+=v*dt
  if (x<axis.min) return [axis.min,0]
  if (x>axis.max) return [axis.max,0]
  return [x,v]
}
function grip(s,controls,steps) {
  // Integrate each axis once per fixed tick. Collision refinements must not
  // change the grip trajectory when the ball or another axis moves faster.
  const prev=s.height, angle=s.tilt, spin=s.spin
  ;[s.height,s.rise]=drive(prev,s.rise,controls[0],T.height)
  ;[s.tilt,s.pitch]=drive(angle,s.pitch,controls[1],T.tilt)
  ;[s.spin,s.turn]=drive(spin,s.turn,controls[2],T.spin)
  const dy=s.height-prev, da=s.tilt-angle, db=s.spin-spin
  s.velocity=[0,dy/dt,0]
  for(let i=1;i<=steps;i++){
    const t=i/steps
    s.ken=pose(prev+dy*t,angle+da*t,spin+db*t)
    s.anchor=world(s.ken,T.eye)
    s.omega=add([0,0,da/dt],scale(s.ken.axes[1],-db/dt))
    advance(s,dt/steps)
  }
}
const movingAt = (s,p) => add(s.velocity,cross(s.omega,sub(p,s.ken.p)))

// A freely swivelling line pulls through the center of the spherical ball.
// Project only extension and outward relative speed. Never push a slack line.
function tether(s) {
  const d=sub(s.ball,s.anchor), distance=length(d)
  s.taut=distance>=T.string+T.radius
  if (!s.taut) return
  const n=scale(d,1/distance)
  s.ball=add(s.anchor,scale(n,T.string+T.radius))
  const speed=dot(sub(s.v,movingAt(s,s.anchor)),n)
  if (speed>0) {
    s.v=sub(s.v,scale(n,speed))
    s.tug=Math.max(s.tug,speed)
  }
}

// A sphere vs a surface of revolution reduces to closest point in a 2D
// meridian. Test the true bowl separately from the bevel and outer wall.
function nearest(p,part) {
  const {axis,sign,shape,curve,center,end,mouth}=part
  const d=axis===0 ? [0,p[1]-T.cross,p[2]] : [p[0],0,p[2]]
  const x=p[axis]*sign, r=length(d)
  if (r>.057 || x<shape[0][0]-T.radius || x>end+T.radius) return
  let best=T.radius**2, dx=0, dr=0, inside=false
  for (let i=1;i<shape.length;i++) {
    const [a,b]=shape[i-1], u=shape[i][0]-a, v=shape[i][1]-b
    const t=clamp(((x-a)*u+(r-b)*v)/(u*u+v*v),0,1)
    const lx=x-a-u*t, lr=r-b-v*t, sq=lx*lx+lr*lr
    if (sq<best) { best=sq; dx=lx; dr=lr }
  }
  if (curve && x<center) {
    const dist=Math.sqrt((x-center)**2+r*r), k=curve/dist
    if (r*k<=mouth && (curve-dist)**2<best) {
      dx=(center-x)*(k-1)
      dr=r*(1-k)
      best=(curve-dist)**2
      inside=true
    }
  }
  if (best>=T.radius**2) return
  const n=scale(d,dr/(r||1))
  n[axis]=sign*dx
  return {normal:unit(n), overlap:T.radius-Math.sqrt(best),inside, name:part.name}
}

function collide(s,contact) {
  const n=rotate(s.ken.axes,contact.normal)
  s.ball=add(s.ball,scale(n,contact.overlap))
  const arm=scale(n,-T.radius), surface=movingAt(s,add(s.ball,arm))
  const rel=sub(s.v,surface), closing=-dot(rel,n)
  if (closing<=0) return
  s.hit=Math.max(s.hit,closing)
  const impulse=T.mass*closing*(closing>.16 ? 1+T.restitution : 1)
  const inertia=.4*T.mass*T.radius**2
  const slip=add(add(rel,scale(n,closing)),cross(s.w,arm))
  const friction=scale(slip,-Math.min(T.mass/3.5,T.friction*impulse/(length(slip)||1)))
  s.v=add(s.v,scale(add(scale(n,impulse),friction),1/T.mass))
  s.w=add(s.w,scale(cross(arm,friction),1/inertia))
  // Rolling resistance is a torque bounded by the load on the wood.
  const dw=sub(s.w,s.omega)
  s.w=sub(s.w,scale(dw,Math.min(1,T.rolling*T.radius*impulse/(inertia*(length(dw)||1)))))
  s.contact=contact.name
  if (contact.inside && contact.name==='big' && length(sub(s.v,movingAt(s,s.ball)))<T.stableSpeed)
    s.supported=true
}
function orient(s,h) {
  const [x,y]=s.attitude
  const a=unit(add(x,scale(cross(s.w,x),h)))
  const c=unit(cross(a,add(y,scale(cross(s.w,y),h))))
  s.attitude=[a,cross(c,a),c]
}

function advance(s,h) {
  s.v=scale(s.v,1-T.air*h)
  s.v[1]-=T.gravity*h
  s.w=scale(s.w,1-T.angularDrag*h)
  s.ball=add(s.ball,scale(s.v,h))
  tether(s)
  s.supported=false
  s.contact=null
  if (length(sub(s.ball,s.ken.p))<.154) {
    for (const part of parts) {
      const contact=nearest(local(s.ken,s.ball),part)
      if (contact) collide(s,contact)
    }
  }
  orient(s,h)
}

// controls = signed [height, tilt, spin]. There is no catch mode in the solver.
export function step(s,controls=[0,0,0]) {
  s.hit=s.tug=0
  const travel=(length(s.v)+Math.abs(s.rise)+.12*(Math.abs(s.pitch)+Math.abs(s.turn)))*dt
  const steps=Math.max(1,Math.ceil(travel/(T.radius*.16)))
  grip(s,controls,steps)
  s.ticks++
  const p=local(s.ken,s.ball), big=parts[0]
  const seated=s.supported && p[0]>big.end && p[0]<big.end+T.radius &&
    (p[1]-T.cross)**2+p[2]**2 < big.mouth**2
  s.balance=seated ? s.balance+1 : 0
  s.best=Math.max(s.best,s.balance)
  if (!seated) s.counted=false
  else if (!s.counted && s.balance>=T.hz*T.target) {
    s.counted=true
    s.catches++
  }
}
