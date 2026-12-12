import { step, tuning } from './physics.mjs'

// Flush the previous input up to each input event as well as each frame.
// This keeps short presses and simultaneous transitions independent of paint rate.
export function clock(state, onTick = () => {}) {
  let last, remainder = 0, controls = [0, 0, 0]
  function advance(now) {
    if (last === undefined || now <= last) return
    remainder += Math.min(now - last, 250) * tuning.hz / 1000
    last = now
    while (remainder >= 1 - 1e-8) {
      step(state, controls)
      remainder--
      onTick(state)
    }
  }
  return {
    advance,
    input(now, next) {
      advance(now)
      if (last === undefined && next.some(Boolean)) last = now
      controls = next
    },
    pause() { last = undefined; controls = [0, 0, 0] },
    resume(now) { if (state.ticks) last = now }
  }
}
