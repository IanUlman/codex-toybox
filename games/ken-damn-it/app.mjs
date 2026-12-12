import { initial, tuning } from './physics.mjs'
import { clock } from './clock.mjs'
import { renderer } from './render.mjs'
import { Sound } from './sound.mjs'

const $ = selector => document.querySelector(selector)
const canvas=$('canvas'), dialog=$('dialog'), message=$('#message')
const buttons=[...document.querySelectorAll('[data-key]')]
const names=buttons.map(button=>button.dataset.key)
const pointers=new Map(), keys=new Set()
const storeKey='toybox.ken-damn-it.v1'
let best=0,catches=0,muted=false,attempt=1
try {
  const record=JSON.parse(localStorage.getItem(storeKey))
  if (Number.isSafeInteger(record?.best) && record.best>0) best=record.best
  if (Number.isSafeInteger(record?.catches) && record.catches>0) catches=record.catches
  muted=record?.muted===true
} catch { /* Private browsing can disable storage. */ }
function save() {
  try { localStorage.setItem(storeKey,JSON.stringify({best,catches,muted})) } catch {}
}

const sound=new Sound(muted)
let state, simulation, view, paused=false, dirty=true, noticeUntil=0
const fmt=ticks=>(Math.floor(ticks*100/tuning.hz)/100).toFixed(2)
function tick(s) {
  if (s.hit>.15) sound.hit(s.hit)
  if (s.tug>.45) sound.tug(s.tug)
  if (s.balance>best) {
    best=s.balance
    if (best%60===0) save()
  }
  if (s.balance===tuning.hz*tuning.target) {
    catches++
    save()
    sound.win()
    message.innerHTML='<strong>Big cup mastered.</strong>A remarkable achievement, considering the circumstances.'
    noticeUntil=s.ticks+3*tuning.hz
  }
  if (noticeUntil===s.ticks) message.textContent=''
  dirty=true
}

function text(node,value) {
  if (node.textContent!==String(value)) node.textContent=value
}
function paint(){
  if (!dirty) return
  view?.draw(state)
  const t=Math.floor(state.ticks/tuning.hz)
  text($('#time'),Math.floor(t/60)+':'+String(t%60).padStart(2,'0'))
  text($('#attempt'),attempt)
  text($('#hold'),fmt(state.balance))
  text($('#best'),fmt(best)+' s')
  text($('#catches'),catches)
  $('#fill').style.transform='scaleX('+Math.min(1,state.balance/(tuning.hz*tuning.target))+')'
  dirty=false
}

function clearInputs(){
  pointers.clear()
  keys.clear()
  buttons.forEach(button=>button.classList.remove('pressed'))
}
function reset(){
  if (state) {
    save()
    attempt++
  }
  clearInputs()
  noticeUntil=0
  message.textContent=''
  state=initial()
  simulation=clock(state,tick)
  dirty=true
  paint()
}
function updateInput(now) {
  const down=new Set([...keys,...pointers.values()])
  buttons.forEach(b=>b.classList.toggle('pressed',down.has(b.dataset.key)))
  const pair=(up,downKey)=>Number(down.has(up))-Number(down.has(downKey))
  simulation.input(now,[pair('q','a'),pair('w','s'),pair('e','d')])
}
function pause(){
  if (paused) return
  paused=true
  clearInputs()
  simulation.pause()
  sound.setHidden(true)
  save()
}
function resume(){
  if (!paused || document.hidden || dialog.open) return
  paused=false
  simulation.resume(performance.now())
  sound.setHidden(false)
}

window.addEventListener('keydown',event=>{
  if (paused || event.altKey || event.metaKey || event.ctrlKey) return
  const key=event.key.toLowerCase()
  if (!names.includes(key) && key!=='r') return
  event.preventDefault()
  if (event.repeat) return
  sound.unlock()
  if (key==='r') return reset()
  keys.add(key)
  updateInput(event.timeStamp)
})
window.addEventListener('keyup',event=>{
  if (keys.delete(event.key.toLowerCase())) updateInput(event.timeStamp)
})
function release(event) {
  if (pointers.delete(event.pointerId)) updateInput(event.timeStamp)
}
for (const button of buttons) {
  button.addEventListener('pointerdown',event=>{
    if (event.button!==0 || paused) return
    event.preventDefault()
    button.setPointerCapture(event.pointerId)
    sound.unlock()
    pointers.set(event.pointerId,button.dataset.key)
    updateInput(event.timeStamp)
  })
  for (const event of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(event,release)
}
$('.controls').addEventListener('contextmenu',e=>e.preventDefault())
$('#restart').addEventListener('click',()=>{ sound.unlock(); reset() })
$('#sound').setAttribute('aria-pressed',String(!muted))
$('#sound').addEventListener('click',()=>{
  muted=!muted
  sound.setMuted(muted)
  $('#sound').setAttribute('aria-pressed',String(!muted))
  save()
})
$('#info').addEventListener('click',()=>{
  pause()
  dialog.showModal()
})
dialog.addEventListener('close',resume)
window.addEventListener('blur',pause)
window.addEventListener('focus',resume)
document.addEventListener('visibilitychange',()=>document.hidden?pause():resume())
window.addEventListener('pagehide',pause)
window.addEventListener('pageshow',resume)

function loadView(){
  try { view=renderer(canvas) }
  catch(error){
    console.error(error)
    message.textContent='This game needs WebGL 2. Please enable graphics acceleration or try another browser.'
  }
  dirty=true
}
canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault(); pause() })
canvas.addEventListener('webglcontextrestored',()=>{ loadView(); resume() })
new ResizeObserver(()=>{ view?.resize(); dirty=true }).observe(canvas)
function frame(now){
  if (!paused) simulation.advance(now)
  paint()
  requestAnimationFrame(frame)
}
reset()
loadView()
requestAnimationFrame(frame)
