import test from 'node:test'
import assert from 'node:assert/strict'
import { initial, step, pose, world, local, parts, length, sub, tuning as T } from '../physics.mjs'
import { clock } from '../clock.mjs'

function run(s, frames, keys) {
  for (let i=0;i<frames;i++) step(s, keys)
  return s
}

// Only signed key edges from a fresh start. This file isn't imported by the game.
function replay(fps, [spinStart,spinTime,tiltStart,tiltTime]=[8,32,56,56]) {
  const s=initial(), keys=[0,0,0]
  let peak=-1, slack=false, first=0
  const sim=clock(s, state=>{
    peak=Math.max(peak,s.ball[1])
    slack ||= !s.taut
    assert.ok(length(sub(s.ball,s.anchor))<=T.radius+T.string+1e-9)
    if (state.catches && !first) {
      first=state.ticks
      assert.equal(s.contact,'big')
      assert.equal(s.balance,720)
    }
  })
  const events=[[0,0,1],[96,0,0],[spinStart,2,-1],[spinStart+spinTime,2,0],
    [tiltStart,1,1],[tiltStart+tiltTime,1,0]].sort((a,b)=>a[0]-b[0])
  for (let i=0;i<=fps*5;i++) {
    while (events.length && events[0][0]*fps<=i*T.hz) {
      const [tick,axis,value]=events.shift()
      keys[axis]=value
      sim.input(tick*1000/T.hz,[...keys])
    }
    sim.advance(i*1000/fps)
  }
  assert.ok(slack && peak>.22 && first>720)
  assert.equal(s.ticks,1200)
  assert.equal(s.catches,1)
  assert.equal(s.balance,1200-first+720)
  return s
}

test('unassisted launch, 3s hold, continued contact, then a real spill', ()=>{
  const s=replay(60)
  const p=local(s.ken,s.ball)
  assert.ok(p[0]>parts[0].end && Math.hypot(p[1]-T.cross,p[2])<.01)
  const best=s.best
  run(s,200,[0,1,0])
  assert.equal(s.balance,0)
  assert.equal(s.catches,1)
  assert.ok(s.best>=best && length(sub(s.ball,s.ken.p))>.16)
})

test('same trajectory at 30/60/90/120 fps including input between frames', ()=>{
  const reference=replay(30)
  for (const fps of [60,90,120]) assert.deepEqual(replay(fps),reference)
})
test('nearby human-scale timing variations also score', ()=>{
  for (const timings of [[8,32,60,60],[12,36,56,56],[4,32,56,60]]) replay(60,timings)
})

test('independent axes, coasting, braking, limits and a clean reset', ()=>{
  const s=run(initial(),12,[1,1,-1])
  assert.ok(s.rise>0 && s.pitch>0 && s.turn<0)
  for (const [i,v] of ['rise','pitch','turn'].entries()) {
    const input=[0,0,0]
    input[i]=[1,1,-1][i]
    const isolated=run(initial(),12,input)
    assert.equal(isolated[v],s[v])
    const old=Math.abs(isolated[v])
    step(isolated)
    assert.ok(Math.abs(isolated[v])<old && Math.abs(isolated[v])>.8*old)
    run(isolated,15,input.map(n=>-n))
    assert.ok(isolated[v]*input[i]<0)
  }
  run(s,500,[1,1,1])
  assert.equal(s.height,T.height.max)
  assert.equal(s.tilt,T.tilt.max)
  assert.ok(s.turn<=T.spin.limit)
  const fresh=initial()
  assert.deepEqual(fresh.ball,run(initial(),1500).ball)
  assert.deepEqual(fresh.v,[0,0,0])
  assert.equal(fresh.best+fresh.ticks+fresh.catches,0)
})

test('the other cups support the ball but cannot score', ()=>{
  for (const [tilt,part] of [[-Math.PI/2,parts[1]],[Math.PI,parts[2]]]) {
    const s=initial()
    s.tilt=tilt===Math.PI ? T.tilt.max : tilt
    s.spin=0
    s.ken=pose(s.height,s.tilt,0)
    const x=part.end+T.radius-part.depth+.002
    s.ball=world(s.ken,part.name==='base'?[0,-x,0]:[-x,T.cross,0])
    run(s,900)
    assert.equal(s.contact,part.name)
    assert.equal(s.best,0)
  }
})
test('a near miss and a high speed rebound never count, lowering cushions impact', ()=>{
  function drop(moving) {
    const s=initial()
    s.tilt=Math.PI/2
    s.spin=0
    s.ken=pose(s.height,s.tilt,0)
    s.ball=world(s.ken,[.093,.045,0])
    s.v=[0,-4,0]
    s.rise=moving
    step(s)
    assert.equal(s.balance,0)
    assert.ok(s.hit>2)
    assert.ok(local(s.ken,s.ball)[0]>.083)
    return s.hit
  }
  assert.ok(drop(-1.5)<drop(0)-1)
  assert.equal(run(initial(),500,[1,0,0]).best,0)
})
test('pause discards time away and stops applying held controls', ()=>{
  const s=initial(),c=clock(s)
  c.input(0,[1,1,1])
  c.advance(50)
  c.pause()
  c.advance(10000)
  assert.equal(s.ticks,12)
  const rise=s.rise
  c.resume(10000)
  c.advance(10050)
  assert.equal(s.ticks,24)
  assert.ok(s.rise<rise)
})

test('sustained mixed input keeps motion finite and the line within its reach', ()=>{
  let seed=44727, impacts=0, slack=false
  function direction(){
    seed=(1664525*seed+1013904223)>>>0
    return Math.floor(seed*3/4294967296)-1
  }
  const s=initial()
  for (let i=0;i<5000;i++) {
    const input=[direction(),direction(),direction()]
    for (let j=0;j<60;j++) {
      step(s,input)
      assert.ok(length(sub(s.ball,s.anchor))<=T.string+T.radius+1e-9)
      assert.ok(Number.isFinite(length(s.v)+length(s.w)))
      assert.ok(Math.abs(length(s.attitude[0])-1)<1e-8)
      if (s.hit>.15) impacts++
      if (!s.taut) slack=true
    }
  }
  assert.ok(impacts>0 && slack)
})
