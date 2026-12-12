// Cache short, reusable samples on the first gesture. Decay times are in seconds.
const RATE = 24000;
const noise = () => 2 * Math.random() - 1;

function strike(ctx, length, attack, click, modes) {
  const sample = ctx.createBuffer(1, RATE * length, RATE);
  const data = sample.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE;
    let value = click * noise() * Math.exp(-t / 0.0016);
    for (const [hz, amplitude, decay] of modes) {
      value += amplitude * Math.sin(2 * Math.PI * hz * t) * Math.exp(-t / decay);
    }
    data[i] = value * Math.min(1, t / attack);
    // Two quiet reflections give the impact a little space.
    if (i >= 408) data[i] += 0.095 * data[i - 408];
    if (i >= 744) data[i] += 0.045 * data[i - 744];
  }
  return sample;
}

function room(ctx, output) {
  const air = ctx.createBuffer(2, RATE * 7, RATE);
  for (let channel = 0; channel < 2; channel++) {
    const samples = air.getChannelData(channel);
    let breeze = 0, low = 0;
    for (let i = 0; i < samples.length; i++) {
      const white = noise();
      breeze += 0.065 * (white - breeze);
      low += 0.01 * (breeze - low);
      const swell = 0.027 + 0.006 * Math.sin(channel + 2 * Math.PI * i / samples.length);
      const fade = Math.min(1, i / 900, (samples.length - i) / 900);
      samples[i] = (breeze - low + 0.018 * white) * swell * fade;
    }
  }
  const source = ctx.createBufferSource();
  source.buffer = air;
  source.loop = true;
  source.connect(output);
  source.start();
}

export class Sound {
  constructor(muted = false) {
    this.muted = muted;
    this.hidden = false;
    this.lastHit = this.lastTug = -Infinity;
  }

  unlock() {
    if (this.hidden || this.muted || this.unavailable) return;
    try {
      if (!this.ctx) {
        const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
        this.ctx = new Audio();
        this.master = this.ctx.createGain();
        this.master.connect(this.ctx.destination);
        this.wood = strike(this.ctx, 0.16, 0.00025, 0.28, [
          [604, 0.38, 0.018], [1270, 0.29, 0.012], [2193, 0.2, 0.007], [3460, 0.14, 0.005],
        ]);
        this.thread = strike(this.ctx, 0.13, 0.001, 0.35, [
          [1080, 0.32, 0.013], [2220, 0.15, 0.008],
        ]);
        this.bell = strike(this.ctx, 1.8, 0.005, 0.04, [
          [440, 0.42, 0.28], [442, 0.13, 0.22], [1311, 0.1, 0.13], [2430, 0.065, 0.06],
        ]);
        room(this.ctx, this.master);
      }
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch {
      // Some embedded browsers disable audio. The game remains playable.
      this.unavailable = true;
      this.ctx?.close().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (!muted) this.unlock();
    this.updateVolume();
  }

  setHidden(hidden) {
    this.hidden = hidden;
    this.updateVolume();
  }

  updateVolume() {
    if (!this.master || this.unavailable) return;
    const level = this.hidden || this.muted ? 0 : 1;
    this.master.gain.setTargetAtTime(level, this.ctx.currentTime, 0.008);
  }

  get active() {
    return !this.unavailable && !this.hidden && !this.muted && this.ctx?.state === 'running';
  }

  play(buffer, volume, rate, delay = 0) {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(this.master);
    source.start(this.ctx.currentTime + delay);
  }

  hit(speed) {
    if (!this.active || !(speed >= 0.15) || this.ctx.currentTime - this.lastHit < 0.045) return;
    this.lastHit = this.ctx.currentTime;
    const force = Math.min(1, speed / 4);
    this.play(this.wood, 0.75 * force ** 0.72, 0.93 + 0.12 * force + 0.055 * noise());
  }

  tug(speed) {
    if (!this.active || !(speed >= 0.45) || this.ctx.currentTime - this.lastTug < 0.18) return;
    this.lastTug = this.ctx.currentTime;
    const force = Math.min(1, speed / 3);
    this.play(this.thread, 0.1 * force, 0.83 + 0.32 * force);
  }

  win() {
    if (!this.active) return;
    this.play(this.bell, 0.27, 1);
    this.play(this.bell, 0.21, 1.5, 0.125);
  }
}
