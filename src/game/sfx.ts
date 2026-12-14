// SFX chiptune procedural (Web Audio) — sem arquivos de áudio, estilo 16-bit.
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  enabled = true;
  private lastShot = 0;

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC: typeof AudioContext =
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ??
      window.AudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.16;
    this.master.connect(this.ctx.destination);
  }

  private tone(
    type: OscillatorType,
    f0: number,
    f1: number,
    dur: number,
    vol: number,
    delay = 0,
  ) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private noise(dur: number, vol: number, freq = 800) {
    if (!this.enabled || !this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq * 2, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * 0.3), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  shoot() {
    const now = performance.now();
    if (now - this.lastShot < 90) return; // limita spam
    this.lastShot = now;
    this.tone('square', 740, 240, 0.07, 0.18);
  }
  hit() {
    this.tone('square', 180, 120, 0.04, 0.1);
  }
  boom(big = false) {
    this.noise(big ? 0.5 : 0.22, big ? 0.5 : 0.32, big ? 300 : 700);
    if (big) this.tone('sawtooth', 120, 40, 0.4, 0.25);
  }
  hurt() {
    this.tone('sawtooth', 200, 60, 0.15, 0.22);
  }
  coin() {
    this.tone('square', 660, 660, 0.05, 0.16);
    this.tone('square', 990, 990, 0.07, 0.16, 0.05);
  }
  buy() {
    this.tone('square', 523, 523, 0.06, 0.18);
    this.tone('square', 784, 784, 0.09, 0.18, 0.06);
  }
  error() {
    this.tone('square', 130, 110, 0.16, 0.2);
  }
  research() {
    this.tone('triangle', 523, 523, 0.09, 0.3);
    this.tone('triangle', 659, 659, 0.09, 0.3, 0.09);
    this.tone('triangle', 784, 784, 0.16, 0.3, 0.18);
  }
  supply() {
    this.tone('square', 392, 392, 0.08, 0.2);
    this.tone('square', 523, 523, 0.08, 0.2, 0.08);
    this.tone('square', 659, 659, 0.08, 0.2, 0.16);
    this.tone('square', 1046, 1046, 0.18, 0.2, 0.24);
  }
  bossAlarm() {
    this.tone('sawtooth', 96, 96, 0.22, 0.3);
    this.tone('sawtooth', 96, 96, 0.22, 0.3, 0.28);
  }
  specialAlarm() {
    this.tone('square', 988, 494, 0.16, 0.26);
    this.tone('square', 988, 494, 0.16, 0.26, 0.18);
    this.tone('sawtooth', 1976, 659, 0.2, 0.22, 0.36);
  }
  beam() {
    this.tone('sawtooth', 1400, 220, 0.9, 0.2);
    this.noise(0.5, 0.18, 2200);
  }
  // ESPECIAL da nave: feixe varredor (canhão de laser)
  laser() {
    this.tone('sawtooth', 160, 1600, 0.55, 0.24);
    this.tone('sawtooth', 80, 800, 0.55, 0.16);
    this.noise(0.5, 0.14, 2600);
  }
  // ESPECIAL da nave: torpedo de fótons
  torpedo() {
    this.noise(0.28, 0.3, 500);
    this.tone('triangle', 340, 90, 0.34, 0.24);
    this.tone('triangle', 510, 140, 0.3, 0.16, 0.12);
  }
  // Escudo Anulador: especial do chefe anulado
  deflect() {
    this.tone('square', 1240, 320, 0.14, 0.26);
    this.tone('triangle', 420, 940, 0.24, 0.22, 0.05);
  }
  prestige() {
    this.tone('triangle', 262, 262, 0.12, 0.3);
    this.tone('triangle', 392, 392, 0.12, 0.3, 0.12);
    this.tone('triangle', 523, 523, 0.12, 0.3, 0.24);
    this.tone('triangle', 784, 784, 0.3, 0.3, 0.36);
  }
}
