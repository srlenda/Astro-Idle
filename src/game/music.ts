// Música ambiente ESPACIAL procedural (Web Audio) — sem arquivos de áudio.
// Simples e misteriosa: um ciclo lento de 4 acordes em Lá menor
// (Am add9 → Fmaj7 → Dm add9 → Em7) com baixo profundo, colchão de pads
// destunados, arpejo chiptune cristalino com eco e "cintilações" raras.
// Durante a LUTA COM CHEFE entra o modo TENSO: acordes escuros com tritono
// (Am(maj7) → E7 → Bdim7 → E7(b9)), tempo ~28% mais rápido, baixo pulsante
// e percussão grave de batalha — e volta ao modo calmo na derrota/fuga.
// Autocontida: basta chamar init() no primeiro gesto do usuário e
// setEnabled() para ligar/desligar (fade suave, sem estalos).
const BPM = 72;
const STEP = 60 / BPM / 2;          // colcheia (~0,417 s)
const STEPS_PER_CHORD = 16;         // 2 compassos por acorde
const CHORD_COUNT = 4;             // ciclo completo ~26,7 s
const LOOKAHEAD = 1.4;               // agenda com antecedência p/ aba oculta
const TICK_MS = 250;

const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// 4 acordes melancólicos/misteriosos (notas MIDI)
interface Chord { bass: number; pad: number[]; arp: number[] }
const CHORDS: Chord[] = [
  { bass: 45, pad: [57, 64, 71], arp: [57, 60, 64, 71] }, // Am(add9): A3 E4 B4 / arp A3 C4 E4 B4
  { bass: 41, pad: [53, 60, 64], arp: [53, 57, 60, 64] }, // Fmaj7: F3 C4 E4 / arp F3 A3 C4 E4
  { bass: 38, pad: [50, 57, 64], arp: [50, 53, 57, 64] }, // Dm(add9): D3 A3 E4 / arp D3 F3 A3 E4
  { bass: 40, pad: [52, 59, 66], arp: [52, 55, 59, 62] }, // Em7: E3 B3 F#4 / arp E3 G3 B3 D4
];

// onda do arpejo: sobe, ondula, cruza e desfaz — hipnótico, nunca mecânico
const ARP_PATTERN = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 3, 1, 2];
const ARP_VEL = [1, .45, .7, .5, .6, .45, .75, .5, .8, .5, .6, .5, .6, .8, .45, .55];

const BOSS_TEMPO = 0.78; // colcheia encurta 28%: pulso de batalha

// modo CHEFE: progressão tensa — sétima maior cromática, dominante e
// diminuto com tritono (arrepio de batalha de SNES)
const BOSS_CHORDS: Chord[] = [
  { bass: 45, pad: [57, 64, 68], arp: [57, 60, 64, 68] }, // Am(maj7): G# contra Lá — tensão
  { bass: 40, pad: [56, 59, 62], arp: [52, 56, 59, 62] }, // E7: dominante ameaçador
  { bass: 47, pad: [59, 65, 68], arp: [59, 62, 65, 68] }, // Bdim7: tritono Si–Fá
  { bass: 40, pad: [56, 62, 68], arp: [52, 59, 62, 68] }, // E7(b9): clímax
];
// arpejo agitado da batalha: corre e tropeça — urgência, não hipnose
const BOSS_ARP_PATTERN = [0, 2, 1, 3, 0, 2, 3, 1, 0, 1, 2, 3, 2, 0, 3, 1];
const BOSS_VEL = [.9, .5, .7, .55, .85, .5, .75, .6, .95, .5, .7, .55, .7, .85, .6, .8];

export class Music {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;   // fade global (ligar/desligar sem estalo)
  private lp: BiquadFilterNode | null = null; // passa-baixa suave (remove aspereza)
  private echoIn: GainNode | null = null;   // barramento de eco (arpejo + cintilação)
  private delayNode: DelayNode | null = null; // nó do eco (tempo acompanha o modo)
  private noiseBuf: AudioBuffer | null = null; // ruído p/ percussão de batalha
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  boss = false;                              // true durante a luta com chefe
  enabled = true;                           // sincronizado com settings.music

  /** duração da colcheia no modo atual (chefe = mais rápido) */
  private stepDur() { return STEP * (this.boss ? BOSS_TEMPO : 1); }

  /** cria o contexto no primeiro gesto do usuário (política de autoplay) */
  init() {
    if (!this.enabled) return;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      if (this.master && this.master.gain.value < 0.1) this.fadeTo(0.9, 1.2);
      return;
    }
    const AC: typeof AudioContext =
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ??
      window.AudioContext;
    if (!AC) return;
    this.ctx = new AC();

    // grafo: [notas] → lp → master → saída; arpejo/cintilação também → eco → lp
    this.master = this.ctx.createGain();
    this.master.gain.value = 0;
    this.lp = this.ctx.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 3800;
    this.lp.Q.value = 0.4;
    this.lp.connect(this.master);
    this.master.connect(this.ctx.destination);

    const delay = this.ctx.createDelay(2);
    delay.delayTime.value = STEP * 1.5; // eco pontuado ~0,63 s
    this.delayNode = delay;
    const fb = this.ctx.createGain();
    fb.gain.value = 0.38;
    const wet = this.ctx.createGain();
    wet.gain.value = 0.5;
    this.echoIn = this.ctx.createGain();
    this.echoIn.gain.value = 1;
    this.echoIn.connect(delay);
    delay.connect(fb);
    fb.connect(delay);
    delay.connect(wet);
    wet.connect(this.lp);

    // buffer de ruído único para a percussão da batalha
    const nlen = Math.floor(this.ctx.sampleRate * 0.2);
    this.noiseBuf = this.ctx.createBuffer(1, nlen, this.ctx.sampleRate);
    const ndata = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < nlen; i++) ndata[i] = Math.random() * 2 - 1;

    this.nextTime = this.ctx.currentTime + 0.12;
    this.step = 0;
    this.fadeTo(0.9, 1.6);
    this.timer = setInterval(this.pump, TICK_MS) as unknown as number;
  }

  /** alterna modo batalha: o motor chama a cada tick conforme há chefe em tela */
  setBoss(v: boolean) {
    if (this.boss === v) return;
    this.boss = v;
    // o eco acompanha o novo tempo (transição suave, sem salto)
    if (this.ctx && this.delayNode) {
      const t = this.ctx.currentTime;
      try {
        this.delayNode.delayTime.cancelScheduledValues(t);
        this.delayNode.delayTime.setValueAtTime(this.delayNode.delayTime.value, t);
        this.delayNode.delayTime.linearRampToValueAtTime(STEP * 1.5 * (v ? BOSS_TEMPO : 1), t + 0.8);
      } catch { /* noop */ }
    }
  }

  /** liga/desliga (chamado pelo botão/tecla M — sempre dentro de um gesto) */
  setEnabled(v: boolean) {
    this.enabled = v;
    if (v) this.init();
    else this.stop();
  }

  private stop() {
    this.fadeTo(0, 0.9);
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private fadeTo(v: number, dur: number) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    try {
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setValueAtTime(Math.max(0.0001, this.master.gain.value), t);
      this.master.gain.exponentialRampToValueAtTime(Math.max(0.0001, v), t + dur);
    } catch { /* noop */ }
  }

  // agenda as notas com antecedência (funciona mesmo com aba em segundo plano,
  // onde os timers do navegador são relaxados — o áudio continua tocando)
  private pump = () => {
    if (!this.ctx) return;
    const horizon = this.ctx.currentTime + LOOKAHEAD;
    const dur = this.stepDur();
    while (this.nextTime < horizon) {
      this.playStep(this.step, this.nextTime);
      this.step = (this.step + 1) % (STEPS_PER_CHORD * CHORD_COUNT);
      this.nextTime += dur;
    }
  };

  private playStep(step: number, t: number) {
    const chords = this.boss ? BOSS_CHORDS : CHORDS;
    const chord = chords[Math.floor(step / STEPS_PER_CHORD)];
    const s = step % STEPS_PER_CHORD;

    if (this.boss) {
      // ------- modo BATALHA: pulso de baixo a cada 4 passos + percussão grave
      if (s % 4 === 0) this.note('triangle', midi(chord.bass), t, 0.85, 0.085);
      if (s % 8 === 0) this.perc(t, 200, 0.16, 0.12);  // bumbo surdo
      if (s % 8 === 4) this.perc(t, 460, 0.09, 0.06);   // tick de caixa abafado
      if (s === 0) this.pad(chord, t, 0.03);            // colchão escuro
      const idx = BOSS_ARP_PATTERN[s];
      this.note('square', midi(chord.arp[idx]), t, 0.5, 0.055 * BOSS_VEL[s], true);
      return;
    }

    // ------- modo CALMO
    // baixo: nota longa no início do acorde + rearticulação suave no meio
    if (s === 0) {
      this.note('triangle', midi(chord.bass), t, 5.4, 0.06);
      this.pad(chord, t);
    }
    if (s === 8) this.note('triangle', midi(chord.bass), t, 3.4, 0.045);

    // arpejo: onda contínua e cristalina (square bem suave + eco)
    const idx = ARP_PATTERN[s];
    this.note('square', midi(chord.arp[idx]), t, 0.55, 0.045 * ARP_VEL[s], true);

    // cintilação rara e aguda — estrelas distantes piscando
    if ((s === 3 || s === 6 || s === 11 || s === 14) && Math.random() < 0.26) {
      const hi = chord.arp[Math.floor(Math.random() * chord.arp.length)] + (Math.random() < 0.5 ? 12 : 24);
      this.note('sine', midi(hi), t, 1.3, 0.028, true);
    }
  }

  // percussão de batalha: rajada curta de ruído filtrado (bumbo/tick)
  private perc(t: number, freq: number, dur: number, vol: number) {
    if (!this.ctx || !this.lp || !this.noiseBuf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f);
    f.connect(g);
    g.connect(this.lp);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  // uma nota com envelope de "dedilhado" chiptune; echo=true manda para o eco
  private note(type: OscillatorType, f: number, t: number, dur: number, vol: number, echo = false) {
    if (!this.ctx || !this.lp) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(0.05, dur * 0.08));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.lp);
    if (echo && this.echoIn) g.connect(this.echoIn);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // colchão: 3 notas, cada uma com 2 senos destunados (±3 cents) — corpo etéreo
  private pad(chord: Chord, t: number, vol = 0.018) {
    if (!this.ctx || !this.lp) return;
    const dur = STEPS_PER_CHORD * this.stepDur() + 1.2; // atravessa o acorde inteiro
    for (const m of chord.pad) {
      for (const det of [-3, 3]) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        o.frequency.value = midi(m);
        o.detune.value = det;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vol, t + dur * 0.28);
        g.gain.setValueAtTime(vol, t + dur * 0.7);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g);
        g.connect(this.lp);
        o.start(t);
        o.stop(t + dur + 0.1);
      }
    }
  }
}
