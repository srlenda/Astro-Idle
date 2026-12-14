// Teste do motor de música: mocka o AudioContext e valida a composição
// (notas dos acordes, camadas, fade e ciclo on/off).
// Executar: bun scripts/test-music.ts
import { Music } from '../src/game/music';

// ---- mock mínimo de Web Audio -------------------------------------------
class MockParam {
  value = 0;
  events: { t: number; v: number }[] = [];
  setValueAtTime(v: number, t: number) { this.events.push({ t, v }); this.value = v; }
  linearRampToValueAtTime(v: number, t: number) { this.events.push({ t, v }); this.value = v; }
  exponentialRampToValueAtTime(v: number, t: number) { this.events.push({ t, v }); this.value = v; }
  cancelScheduledValues() { this.events = this.events.slice(-1); }
}
class MockNode {
  gain = new MockParam();
  frequency = new MockParam();
  delayTime = new MockParam();
  Q = new MockParam();
  type = '';
  connect(n: unknown) { return n; }
}
interface OscRec {
  type: string; freq: number; detune: number;
  startedAt: number; stopAt: number; gainEvents: { t: number; v: number }[];
}
const created: OscRec[] = [];
const now = 0;

// a ferramenta de tempo é o nowRef abaixo (propriedade de protótipo precisa
// de um getter vivendo fora da classe para não ser encoberta por campo)


class MockCtx {
  state = 'running';
  destination = new MockNode();
  noiseSources = 0;
  createGain() { return new MockNode(); }
  createBiquadFilter() { return new MockNode(); }
  createDelay() { return new MockNode(); }
  createBuffer(_ch: number, len: number, _sr: number) {
    return { getChannelData: () => new Float32Array(len) };
  }
  createBufferSource() {
    this.noiseSources++;
    return { buffer: null, connect: () => {}, start: () => {}, stop: () => {} };
  }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  createOscillator() {
    const gainParam = new MockParam();
    const rec: OscRec = { type: '', freq: 0, detune: 0, startedAt: 0, stopAt: 0, gainEvents: gainParam.events };
    const osc = {
      type: '',
      frequency: new MockParam(),
      detune: new MockParam(),
      gain: gainParam,
      _rec: rec,
      connect: (dest: unknown) => dest,
      start: (t: number) => {
        rec.type = osc.type;
        rec.freq = osc.frequency.value;
        rec.detune = osc.detune.value;
        rec.startedAt = t;
      },
      stop: (t: number) => { rec.stopAt = t; },
    };
    created.push(rec);
    return osc as unknown as OscillatorNode;
  }
}

// o Music conecta gain de envelope ao lp/echo; ganho do envelope criado via
// createGain é compartilhado: rastreamos por oscilador via prop _rec acima.
const nowRef = { v: 0 };
Object.defineProperty(MockCtx.prototype, 'currentTime', {
  get() { return nowRef.v; },
});
void now;

(globalThis as unknown as { window: { AudioContext: typeof AudioContext } }).window = {
  AudioContext: MockCtx as unknown as typeof AudioContext,
};

// ---- validação ------------------------------------------------------------
const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
// todas as notas dos 4 acordes, incluindo cintilações (+12/+24)
const CHORD_MIDI = [
  { bass: 45, pad: [57, 64, 71], arp: [57, 60, 64, 71] }, // Am(add9)
  { bass: 41, pad: [53, 60, 64], arp: [53, 57, 60, 64] }, // Fmaj7
  { bass: 38, pad: [50, 57, 64], arp: [50, 53, 57, 64] }, // Dm(add9)
  { bass: 40, pad: [52, 59, 66], arp: [52, 55, 59, 62] }, // Em7
];
const expectedHz = new Set<number>();
for (const c of CHORD_MIDI) {
  for (const m of [c.bass, ...c.pad, ...c.arp]) {
    expectedHz.add(Math.round(midi(m) * 100) / 100);
    for (const up of [12, 24]) expectedHz.add(Math.round(midi(m + up) * 100) / 100);
  }
}

const music = new Music();
music.init();
const ctxRef = (music as unknown as { ctx: MockCtx }).ctx;
if (!ctxRef) { console.error('FALHO: contexto não criado'); throw new Error("abort"); }

// avança o tempo simulado e bombeia o agendador por ~2 ciclos (53 s)
for (let t = 0; t < 53; t += 0.25) {
  nowRef.v = t;
  (music as unknown as { pump: () => void }).pump();
}
console.error(`osciladores criados: ${created.length}`);

// 1) todas as frequências pertencem aos acordes
let bad = 0, padCount = 0, bassCount = 0, arpCount = 0, twinkleCount = 0;
for (const o of created) {
  const f = Math.round(o.freq * 100) / 100;
  if (!expectedHz.has(f)) { bad++; console.error(`  fora do acorde: ${f}Hz (${o.type})`); }
  if (o.type === 'sine' && o.detune !== 0) padCount++;
  else if (o.type === 'triangle') bassCount++;
  else if (o.type === 'square') arpCount++;
  else if (o.type === 'sine' && o.detune === 0) twinkleCount++;
}
console.error(`composição: ${bassCount} baixo, ${arpCount} arpejo, ${padCount} pads, ${twinkleCount} cintilações`);
if (bad > 0) { console.error(`FALHO: ${bad} notas fora dos acordes`); throw new Error("abort"); }
if (arpCount < 100) { console.error('FALHO: arpejo não toca em todos os passos'); throw new Error("abort"); }
if (bassCount < 8) { console.error('FALHO: baixo não articula nos 4 acordes'); throw new Error("abort"); }
if (padCount < 12) { console.error('FALHO: pads insuficientes (3 notas x2 senos x4 acordes)'); throw new Error("abort"); }

// 2) envelope do arpejo: pico baixo e agradável (nunca acima de 0,09)
for (const o of created) {
  const peak = Math.max(0, ...o.gainEvents.map((e) => e.v));
  if (o.type === 'square' && peak > 0.09) { console.error(`FALHO: arpejo alto demais (${peak})`); throw new Error("abort"); }
  if (o.type === 'sine' && o.detune !== 0 && peak > 0.03) { console.error(`FALHO: pad alto demais (${peak})`); throw new Error("abort"); }
}
console.error('envelopes: picos dentro do limite suave');

// 3) o passo avança dentro do ciclo de 64 (130 passos agendados -> volta a 2)
const stepNow = (music as unknown as { step: number }).step;
console.error(`passo atual: ${stepNow}/64 (após 2 ciclos)`);
if (stepNow < 0 || stepNow >= 64) { console.error('FALHO: passo fora do ciclo'); throw new Error("abort"); }

// 4) desligar: fade + timer limpo
music.setEnabled(false);
const timerAfterOff = (music as unknown as { timer: number | null }).timer;
if (timerAfterOff !== null) { console.error('FALHO: timer não foi limpo ao desligar'); throw new Error("abort"); }
const masterOff = (music as unknown as { master: { gain: MockParam } }).master.gain.events.at(-1);
console.error(`fade ao desligar: master -> ${masterOff?.v} em +${Math.round((masterOff!.t - nowRef.v) * 10) / 10}s`);
if ((masterOff?.v ?? 1) > 0.001) { console.error('FALHO: fade de desligar não vai a zero'); throw new Error("abort"); }

// 5) religar: retoma o agendamento
const before = created.length;
music.setEnabled(true);
for (let t = 54; t < 58; t += 0.25) {
  nowRef.v = t;
  (music as unknown as { pump: () => void }).pump();
}
if (created.length <= before) { console.error('FALHO: não retoma ao religar'); throw new Error("abort"); }
console.error(`retomou ao religar (+${created.length - before} notas)`);

// 6) init() com enabled=false não cria contexto
const m2 = new Music();
m2.enabled = false;
m2.init();
if ((m2 as unknown as { ctx: MockCtx | null }).ctx) { console.error('FALHO: criou áudio com música desligada'); throw new Error("abort"); }

// 7) MODO BATALHA (chefe): acordes escuros, tempo ~28% mais rápido, baixo
//    pulsante e percussão grave — sem cintilações calmas
music.setEnabled(false); // para o timer da primeira instância
nowRef.v = 0;
const mb = new Music();
mb.init();
const ctxB = (mb as unknown as { ctx: MockCtx }).ctx!;
mb.setBoss(true);
const bossStart = created.length;
const noiseStart = ctxB.noiseSources;
for (let t = 0.5; t < 30; t += 0.25) {
  nowRef.v = t;
  (mb as unknown as { pump: () => void }).pump();
}
const bossOsc = created.slice(bossStart);
const BOSS_CHORDS_TEST = [
  { bass: 45, pad: [57, 64, 68], arp: [57, 60, 64, 68] },
  { bass: 40, pad: [56, 59, 62], arp: [52, 56, 59, 62] },
  { bass: 47, pad: [59, 65, 68], arp: [59, 62, 65, 68] },
  { bass: 40, pad: [56, 62, 68], arp: [52, 59, 62, 68] },
];
const bossHz = new Set<number>();
for (const c of BOSS_CHORDS_TEST) for (const m of [c.bass, ...c.pad, ...c.arp]) bossHz.add(Math.round(midi(m) * 100) / 100);
let bossBad = 0, bossBass = 0, bossArp = 0, bossPad = 0, bossTwinkle = 0;
for (const o of bossOsc) {
  const f = Math.round(o.freq * 100) / 100;
  if (!bossHz.has(f)) { bossBad++; console.error(`  fora dos acordes de batalha: ${f}Hz (${o.type})`); }
  if (o.type === 'triangle') bossBass++;
  else if (o.type === 'square') bossArp++;
  else if (o.type === 'sine') o.detune !== 0 ? bossPad++ : bossTwinkle++;
}
const bossNoise = ctxB.noiseSources - noiseStart;
console.error(`batalha: ${bossOsc.length} notas (${bossBass} pulsos de baixo, ${bossArp} arpejos, ${bossPad} pads, ${bossTwinkle} cintilações) + ${bossNoise} percussões`);
if (bossBad > 0) { console.error('FALHO: notas fora dos acordes de batalha'); throw new Error("abort"); }
if (bossBass < 16) { console.error('FALHO: baixo não pulsa a cada 4 passos'); throw new Error("abort"); }
if (bossArp < 60) { console.error('FALHO: arpejo de batalha insuficiente'); throw new Error("abort"); }
if (bossTwinkle > 0) { console.error('FALHO: cintilação calma não deve tocar na batalha'); throw new Error("abort"); }
if (bossNoise < 6) { console.error('FALHO: sem percussão de batalha'); throw new Error("abort"); }
// tempo do eco acompanhou o modo batalha (~0,4875 s)
const delayNode = (mb as unknown as { delayNode: { delayTime: MockParam } | null }).delayNode;
const delayLast = delayNode!.delayTime.events.at(-1);
console.error(`eco da batalha: ${Math.round(delayLast!.v * 10000) / 10000}s (esperado ~0.4875s)`);
if (Math.abs(delayLast!.v - 0.416666 * 1.5 * 0.78) > 0.01) { console.error('FALHO: eco não acelerou no modo batalha'); throw new Error("abort"); }
// voltar ao calmo restaura o tempo do eco
mb.setBoss(false);
const delayBack = delayNode!.delayTime.events.at(-1);
if (Math.abs(delayBack!.v - 0.416666 * 1.5) > 0.01) { console.error('FALHO: eco não voltou ao tempo calmo'); throw new Error("abort"); }

console.error('OK: música valida — calma (Lá menor) + batalha (tritono, pulso, percussão), fade, on/off');
