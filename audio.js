const AudioEngine = {
  ctx: null, volume: 0.5,
  init() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  setVolume(v) { this.volume = v; },
  playShot() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const bs = Math.floor(this.ctx.sampleRate * 0.15);
    const buf = this.ctx.createBuffer(1, bs, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i=0;i<bs;i++) d[i] = (Math.random()*2-1)*Math.pow(1-i/bs,2);
    const noise = this.ctx.createBufferSource(); noise.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type='lowpass';
    f.frequency.setValueAtTime(1400,t); f.frequency.exponentialRampToValueAtTime(200,t+0.15);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.5*this.volume,t);
    g.gain.exponentialRampToValueAtTime(0.001,t+0.15);
    noise.connect(f).connect(g).connect(this.ctx.destination); noise.start(t);
  },
  playBoom() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const bs = Math.floor(this.ctx.sampleRate*0.6);
    const buf = this.ctx.createBuffer(1,bs,this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i=0;i<bs;i++) d[i] = (Math.random()*2-1)*Math.pow(1-i/bs,3);
    const noise = this.ctx.createBufferSource(); noise.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type='lowpass';
    f.frequency.setValueAtTime(800,t); f.frequency.exponentialRampToValueAtTime(60,t+0.5);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(1*this.volume,t);
    g.gain.exponentialRampToValueAtTime(0.001,t+0.6);
    noise.connect(f).connect(g).connect(this.ctx.destination); noise.start(t);
  }
};
