// ASTRO IDLE — motor do jogo (idle engine)
// O progresso é calculado por RELÓGIO DE PAREDE (timestamps), não por quadros.
// Por isso o jogo continua avançando com a aba minimizada: ao voltar,
// tick(dt) simula tudo o que aconteceu durante o tempo ausente.
import { Sfx } from './sfx';
import { Music } from './music';
import { fmt } from './format';

export const W = 320;
export const H = 180;
export const SHIP_Y = H - 30; // centro da nave (acima da faixa do HUD)
export const DRONE_Y = H - 34; // drones escoltam ao lado da nave
export const SAVE_KEY = 'astro-idle-save-v1';
export const PRESTIGE_WAVE = 25;
export const SUPPLY_MS = 15 * 60 * 1000; // suprimento a cada 15 min reais
const APPROX_THRESHOLD_MS = 90 * 1000; // acima disso, simula 90s + aproximação
const AUTO_BUY_INTERVAL = 2.5; // intervalo entre compras automáticas de melhoria (s)
// PATRULHA OFFLINE desligada (modo presença): gaps acima disso não rendem
// progresso — o relógio interno (pesquisas, suprimentos) congela junto.
const PATROL_GRACE_MS = 10 * 1000;
// ESCUDO ANULADOR: cada carga anula um ATAQUE ESPECIAL de chefe inteiro.
// Especiais saem a cada ~12 s de luta, então a carga base (1, grátis) com
// recarga de 45 s bloqueia ~1 em 3 ataques — proteção que se sente, sem
// tornar os 10 especiais inofensivos. A melhoria soma cargas (até 4 no total).
const NULLIFIER_RECHARGE_S = 45;

// ---------------------------------------------------------------------------
// Tipos
export type UpgradeId =
  | 'damage' | 'fireRate' | 'multishot' | 'crit'
  | 'specialDmg' | 'specialCd'
  | 'hull' | 'shield' | 'nullifier' | 'regen'
  | 'drones' | 'droneDmg' | 'salvage';

export interface UpgradeDef {
  id: UpgradeId; name: string; desc: string; base: number; growth: number; max: number;
}

export const UPGRADES: UpgradeDef[] = [
  { id: 'damage',   name: 'Canhão de Íons',   desc: '+32% de dano por nível',            base: 12,  growth: 1.38, max: 999 },
  { id: 'fireRate', name: 'Autoloader',       desc: '+9% de cadência de tiro por nível', base: 25,  growth: 1.45, max: 60 },
  { id: 'multishot',name: 'Multicanhão',      desc: '+1 tiro paralelo por nível (máx. 8)', base: 60, growth: 1.9,  max: 7 },
  { id: 'crit',     name: 'Mira Fractal',     desc: '+2% de chance crítica (dano ×2,5)',  base: 50,  growth: 1.5,  max: 35 },
  { id: 'specialDmg', name: 'Núcleo de Fase',  desc: '+30% de dano do ESPECIAL por nível', base: 90,  growth: 1.5,  max: 999 },
  { id: 'specialCd',  name: 'Capacitor de Fluxo', desc: 'Recarga do ESPECIAL -4% por nível (12s -> ~5s)', base: 140, growth: 1.6, max: 22 },
  { id: 'hull',     name: 'Placas de Casco', desc: '+25% de HP máximo por nível',       base: 20,  growth: 1.3,  max: 999 },
  { id: 'shield',   name: 'Escudo Defletor', desc: '+30% de escudo por nível',          base: 40,  growth: 1.4,  max: 999 },
  { id: 'nullifier', name: 'Escudo Anulador', desc: '+1 carga que anula o ESPECIAL do chefe (base 1 grátis, recarga 45s)', base: 400, growth: 3.2, max: 3 },
  { id: 'regen',    name: 'Drones de Reparo', desc: '+2 HP/s de regeneração por nível',  base: 30,  growth: 1.5,  max: 999 },
  { id: 'drones',   name: 'Drone de Escolta', desc: '+1 drone de combate por nível',     base: 120, growth: 1.75, max: 12 },
  { id: 'droneDmg', name: 'Módulo Tático',    desc: '+15% de dano dos drones por nível',  base: 80,  growth: 1.35, max: 999 },
  { id: 'salvage',  name: 'Sucata de Valor',  desc: '+8% de créditos por nível',          base: 45,  growth: 1.4,  max: 999 },
];

// ---------------------------------------------------------------------------
// PRIORIDADE DA COMPRA AUTOMÁTICA — o "Oficial de Suprimentos" decide sozinho
// qual melhoria comprar: a MAIS BARATA (padrão — custos geométricos se
// equilibram sozinhos), ou prioriza os módulos de DANO ou de DEFESA antes de
// gastar com o resto.
export type AutoPriority = 'cheapest' | 'damage' | 'defense';

export const AUTO_PRIORITY_LABELS: Record<AutoPriority, string> = {
  cheapest: 'Mais barata',
  damage: 'Dano primeiro',
  defense: 'Defesa primeiro',
};

const ALL_UPGS: Set<UpgradeId> = new Set(UPGRADES.map((u) => u.id));
// módulos de ATAQUE (o DPS da nave: canhão, cadência, crítico, ESPECIAL, drones)
const OFFENSE_UPGS: Set<UpgradeId> = new Set([
  'damage', 'fireRate', 'multishot', 'crit', 'specialDmg', 'specialCd', 'drones', 'droneDmg',
]);
// módulos de SOBREVIVÊNCIA (casco, escudo, anulador, reparo)
const DEFENSE_UPGS: Set<UpgradeId> = new Set(['hull', 'shield', 'nullifier', 'regen']);
// ('salvage' é economia: fica fora das filas prioritárias, entra no fallback)

// ---------------------------------------------------------------------------
// CHEFES — 10 chefes nomeados, um a cada 5 ondas, ciclando e escalando.
// Cada um tem um ATAQUE ESPECIAL devastador que pune cascos fracos.
export type SpecialKind = 'radial' | 'missiles' | 'mega' | 'beam' | 'nova' | 'web' | 'tide' | 'serpent' | 'rain' | 'spiral';

export const BOSSES: { name: string; title: string; special: SpecialKind; specialName: string }[] = [
  { name: 'Vesparum',   title: 'Colmeia-Mãe',       special: 'radial',  specialName: 'Enxame Orbital' },
  { name: 'Ossarion',   title: 'Caveira Estelar',   special: 'missiles', specialName: 'Ossos Caçadores' },
  { name: 'Dreadnought', title: 'Encouraçado Vivo', special: 'mega',    specialName: 'Canhão Devastador' },
  { name: 'Solarion',   title: 'Devorador de Sóis', special: 'nova',     specialName: 'Supernova' },
  { name: 'Aracnys',    title: 'Aranha Cósmica',    special: 'web',      specialName: 'Teia Teleguiada' },
  { name: 'Nyxarion',   title: 'Olho do Vazio',    special: 'beam',     specialName: 'Olhar Aniquilador' },
  { name: 'Krillowatt', title: 'Caranguejo Nebular', special: 'tide',   specialName: 'Fúria das Marés' },
  { name: 'Ouroboros',  title: 'Serpente Quântica', special: 'serpent', specialName: 'Presas Perseguidoras' },
  { name: 'Bastion',    title: 'Fortaleza Blindada', special: 'rain',    specialName: 'Cerco Orbital' },
  { name: 'Singularis', title: 'Buraco Negro Vivo', special: 'spiral', specialName: 'Horizonte de Eventos' },
];

// Os 10 ATAQUES ESPECIAIS são ÚNICOS por chefe: anel de orbes (Vesparum),
// mísseis teleguiados (Ossarion), projétil colossal (Dreadnought), duplo
// anel atrasado (Solarion), muralha com vão + aranhas (Aracnys), feixe
// contínuo (Nyxarion), ondas cruzando o céu (Krillowatt), investida em fila
// + presas (Ouroboros), bombardeio carpete (Bastion) e espiral + núcleo
// mega (Singularis). Um ESCUDO ANULADOR com carga anula o ataque inteiro.

export function bossIndexOf(wave: number): number {
  return (Math.floor(wave / 5) - 1) % BOSSES.length;
}

// ---------------------------------------------------------------------------
// ESPECIAL DA NAVE — a barra ESPECIAL (ex-RAJADA) carrega sozinha; quando
// cheia, um clique na tela ou a tecla ESPAÇO lança o tipo equipado.
export type ShipSpecialKind = 'burst' | 'laser' | 'torpedo' | 'proton';

export interface ShipSpecialDef {
  kind: ShipSpecialKind; name: string; desc: string; tag?: string;
}

export const SHIP_SPECIALS: ShipSpecialDef[] = [
  { kind: 'burst',   name: 'Rajada de Tiros',   desc: '18 tiros energizados que perseguem todos os alvos em tela' },
  { kind: 'laser',   name: 'Canhão de Laser',   desc: 'feixe varredor que carboniza tudo no caminho' },
  { kind: 'torpedo', name: 'Torpedo de Fótons', desc: '3 torpedos teleguiados de alto impacto', tag: 'homenagem a Star Trek' },
  { kind: 'proton',  name: 'Bomba de Prótons',  desc: 'detonação que atinge TODOS os inimigos em tela', tag: 'homenagem a Star Wars' },
];

// ARMAMENTO PROGRESSIVO: a Rajada de Tiros já vem instalada; os demais são
// desbloqueados em sequência com SUCATA de chefes (aba Melhorias). O índice
// aqui é o tier a desbloquear: 0=laser, 1=torpedo, 2=proton.
export const SPECIAL_SCRAP_COSTS = [3, 8, 15];
export const specialUnlockedAt = (tier: number): ShipSpecialKind[] =>
  SHIP_SPECIALS.slice(0, tier + 1).map((s) => s.kind);

// ESCUDO ANTI-ESPECIAL DO CHEFE: todo chefe carrega um gerador de campo que
// absorve 60% do dano causado pelo ESPECIAL da nave (os 4 tipos). Tiros
// normais, drones e críticos passam direto — o ESPECIAL continua ótimo para
// limpar ondas comuns, mas não derrete chefes: para derrubar um chefe, o DPS
// das melhorias é o que decide.
export const BOSS_ANTI_SPECIAL = 0.6;

// ---------------------------------------------------------------------------
// CASCOS (Hangar) — naves desbloqueadas por progresso (melhor onda) e
// compradas com créditos; mostram o desenvolvimento da nave. Sobrevivem
// ao Salto Quântico.
export interface HullDef {
  id: number; name: string; cls: string; desc: string;
  cost: number; wave: number;
  dmg: number; rate: number; hp: number; shield: number;
  regen: number; crit: number; creds: number; droneDmg: number;
}

export const HULLS: HullDef[] = [
  { id: 0, name: 'CT-9 Andarilho', cls: 'Caça de patrulha',
    desc: 'O caça confiável que começou tudo. Sem bônus, mas nunca deixa na mão.',
    cost: 0, wave: 1, dmg: 1, rate: 1, hp: 1, shield: 1, regen: 0, crit: 0, creds: 1, droneDmg: 1 },
  { id: 1, name: 'VX-2 Falcão', cls: 'Interceptador',
    desc: 'Fino e rápido: +30% de dano e +12% de cadência.',
    cost: 5000, wave: 10, dmg: 1.3, rate: 1.12, hp: 1, shield: 1, regen: 0, crit: 0, creds: 1, droneDmg: 1 },
  { id: 2, name: 'BL-7 Sentinela', cls: 'Corveta de suporte',
    desc: 'Especialista em sobreviver: +50% de escudo e +3 HP/s de reparo.',
    cost: 80000, wave: 20, dmg: 1, rate: 1, hp: 1, shield: 1.5, regen: 3, crit: 0, creds: 1, droneDmg: 1 },
  { id: 3, name: 'DG-4 Titã', cls: 'Fragata pesada',
    desc: 'Casco reforçado: +90% de HP e +25% de dano dos drones.',
    cost: 2500000, wave: 35, dmg: 1, rate: 1, hp: 1.9, shield: 1, regen: 0, crit: 0, creds: 1, droneDmg: 1.25 },
  { id: 4, name: 'KR-8 Vingador', cls: 'Cruzador de ataque',
    desc: 'Punho de aço: +45% de dano, +6% de crítico e +15% de créditos.',
    cost: 60000000, wave: 50, dmg: 1.45, rate: 1, hp: 1, shield: 1, regen: 0, crit: 0.06, creds: 1.15, droneDmg: 1 },
  { id: 5, name: 'QX-0 Eclipse', cls: 'Nave-capital',
    desc: 'A obra-prima: +35% de dano, +60% de HP, +40% de escudo, +10% de créditos.',
    cost: 2000000000, wave: 75, dmg: 1.35, rate: 1, hp: 1.6, shield: 1.4, regen: 2, crit: 0.02, creds: 1.1, droneDmg: 1.15 },
];

export type ResearchId = 'ammo' | 'cooler' | 'armor' | 'magnet' | 'tactical' | 'reactive';
export interface ResearchDef { id: ResearchId; name: string; desc: string; dur: number }

export const RESEARCHES: ResearchDef[] = [
  { id: 'ammo',     name: 'Munição Perfurante', desc: '+12% de dano (acumulável)',        dur: 180 },
  { id: 'cooler',   name: 'Cooler Quântico',    desc: '+8% de cadência (acumulável)',      dur: 240 },
  { id: 'armor',    name: 'Blindagem Ablativa', desc: '+20% de HP máximo (acumulável)',   dur: 360 },
  { id: 'magnet',   name: 'Ímã de Sucata',      desc: '+15% de créditos (acumulável)',     dur: 480 },
  { id: 'tactical', name: 'Drone Tático',       desc: '+15% de dano de drones (acumulável)', dur: 300 },
  { id: 'reactive', name: 'Escudo Reativo',    desc: '+20% de escudo (acumulável)',       dur: 420 },
];

export type ScrapId = 'core' | 'offline' | 'slot' | 'startDrone' | 'luck' | 'insurance';
export interface ScrapDef { id: ScrapId; name: string; desc: string; base: number; growth: number; max: number }

export const SCRAP_UPGRADES: ScrapDef[] = [
  { id: 'core',      name: 'Núcleo Vetado',    desc: '+3% de dano permanente por nível',           base: 8,  growth: 1.6, max: 999 },
  { id: 'offline',   name: 'Piloto Automático', desc: '+10% de eficiência offline por nível (máx. 100%)', base: 6, growth: 1.8, max: 5 },
  { id: 'slot',      name: 'Slot de Pesquisa', desc: '+1 pesquisa simultânea (máx. 3 slots)',       base: 15, growth: 2.7, max: 2 },
  { id: 'startDrone',name: 'Drone de Fábrica', desc: 'Começa cada salto com +1 drone (máx. 3)',      base: 12, growth: 2.0, max: 3 },
  { id: 'luck',      name: 'Sorte de Chefão',  desc: '+10% de sucata de chefes por nível',          base: 5,  growth: 1.7, max: 999 },
  { id: 'insurance', name: 'Seguro de Casco',  desc: '-3% de perda de créditos ao ser destruída (máx. 5)', base: 10, growth: 1.9, max: 5 },
];

export interface ResearchRun { id: ResearchId; endsAt: number }

export interface SupplyBuffs { dmg: number; creds: number; rate: number; hp: number; shield: number }

export interface GameState {
  version: number;
  credits: number; scraps: number;
  wave: number;
  upg: Record<UpgradeId, number>;
  researchDone: Record<ResearchId, number>;
  researchActive: ResearchRun[];
  scrapUpg: Record<ScrapId, number>;
  hangar: { owned: number[]; current: number };
  special: { kind: ShipSpecialKind; tier: number }; // tier 0..3 = quantos armamentos liberados
  bossHpLeft: number; // dano persistente do chefe da onda atual (0 = intacto/morto)
  supply: { lastAt: number; buffs: SupplyBuffs };
  stats: { kills: number; bossKills: number; bossKillsRun: number; totalCredits: number; playMs: number; bestWave: number; matterEarned: number; prestiges: number; deaths: number };
  settings: { sfx: boolean; music: boolean; autoSpecial: boolean; autoBuy: boolean; autoPriority: AutoPriority; scanlines: boolean; dmgNums: boolean; patrolOffline: boolean };
  pilotName: string; // '' = ainda não registrado (mostra o Registro de Piloto)
  lastSeen: number;
}

export interface Enemy {
  x: number; y: number; hp: number; maxHp: number; kind: number;
  baseX: number; amp: number; freq: number; phase: number; targetY: number;
  fireCd: number; flash: number; shieldFx: number; isBoss: boolean; bossTimer: number; dropSC: number;
  special: SpecialKind; specialCd: number; charge: number; chargeX: number;
}

export interface Bullet {
  x: number; y: number; vx: number; vy: number; dmg: number;
  player: boolean; drone?: boolean; crit?: boolean; life: number;
  tgt?: Enemy; // alvo do guiamento (garante que o DPS do idle conecte)
  sp?: boolean; // tiro do ESPECIAL da nave (render maior)
  kind?: 'big' | 'missile' | 'mega' | 'torpedo'; // balas especiais de chefe / torpedos
}

// Feixe varredor do ESPECIAL da nave (canhão de laser)
export interface PlayerBeam {
  x: number; vx: number; life: number; maxLife: number; dps: number; w: number;
}

// Feixe contínuo (especial do tipo 'beam')
export interface Beam {
  x: number; y: number; life: number; maxLife: number; dps: number; w: number;
}

export interface Particle {
  x: number; y: number; vx: number; vy: number; life: number; maxLife: number;
  color: string; size: number; ring?: boolean;
}

export interface FloatText { x: number; y: number; vy: number; life: number; text: string; color: string }

export type GameEvent =
  | { type: 'toast'; msg: string; color?: string }
  | { type: 'report'; report: OfflineReport };

export interface OfflineReport {
  ms: number; credits: number; kills: number; supplies: number; researches: string[];
}

export interface Derived {
  dmg: number; fireRate: number; bullets: number; crit: number; critMult: number;
  dps: number; droneCount: number; droneDmg: number; droneDps: number;
  maxHp: number; maxShield: number; regen: number; credMult: number;
  offlineEff: number; matterMult: number;
  specialMult: number; specialCdMax: number; nullifierMax: number;
}

// ---------------------------------------------------------------------------
// Estado inicial
function freshState(): GameState {
  return {
    version: 1,
    credits: 0, scraps: 0,
    wave: 1,
    upg: { damage: 0, fireRate: 0, multishot: 0, crit: 0, specialDmg: 0, specialCd: 0, hull: 0, shield: 0, nullifier: 0, regen: 0, drones: 0, droneDmg: 0, salvage: 0 },
    special: { kind: 'burst', tier: 0 },
    bossHpLeft: 0,
    researchDone: { ammo: 0, cooler: 0, armor: 0, magnet: 0, tactical: 0, reactive: 0 },
    researchActive: [],
    scrapUpg: { core: 0, offline: 0, slot: 0, startDrone: 0, luck: 0, insurance: 0 },
    hangar: { owned: [0], current: 0 },
    supply: { lastAt: Date.now(), buffs: { dmg: 0, creds: 0, rate: 0, hp: 0, shield: 0 } },
    stats: { kills: 0, bossKills: 0, bossKillsRun: 0, totalCredits: 0, playMs: 0, bestWave: 1, matterEarned: 0, prestiges: 0, deaths: 0 },
    settings: { sfx: true, music: true, autoSpecial: true, autoBuy: true, autoPriority: 'cheapest', scanlines: true, dmgNums: true, patrolOffline: true },
    pilotName: '',
    lastSeen: Date.now(),
  };
}

// normaliza um save antigo/externo para o formato atual (merge defensivo)
function migrate(s: GameState): GameState {
  const def = freshState();
  const owned = Array.from(new Set([...(s.hangar?.owned ?? []), 0]));
  const cur = s.hangar?.current ?? 0;
  return {
    ...def, ...s,
    upg: { ...def.upg, ...s.upg },
    researchDone: { ...def.researchDone, ...s.researchDone },
    scrapUpg: { ...def.scrapUpg, ...s.scrapUpg },
    hangar: { owned, current: owned.includes(cur) ? cur : 0 },
    // MIGRAÇÃO DE ARMAMENTO: save antigo não tinha tier — o ESPECIAL equipado
    // (e tudo antes dele na sequência) é liberado de graça, o resto fica
    // trancado até comprar com sucata.
    special: (() => {
      const idx = SHIP_SPECIALS.findIndex((x) => x.kind === s.special?.kind);
      const kind = idx >= 0 ? s.special.kind : 'burst';
      const tier = Math.max(0, Math.min(SPECIAL_SCRAP_COSTS.length, s.special?.tier ?? Math.max(0, idx)));
      return { kind: specialUnlockedAt(tier).includes(kind) ? kind : 'burst', tier };
    })(),
    bossHpLeft: Math.max(0, s.bossHpLeft ?? 0),
    supply: { ...def.supply, ...s.supply, buffs: { ...def.supply.buffs, ...s.supply?.buffs } },
    stats: { ...def.stats, ...s.stats },
    settings: { ...def.settings, ...s.settings },
    pilotName: (s.pilotName ?? '').trim().replace(/\s+/g, ' ').slice(0, 14),
  };
}

// teste de interseção segmento x retângulo (Liang-Barsky) — evita que balas
// rápidas "atravessem" alvos em passos longos da simulação offline
function segHitsRect(x0: number, y0: number, x1: number, y1: number,
  rx0: number, ry0: number, rx1: number, ry1: number): boolean {
  const dx = x1 - x0, dy = y1 - y0;
  let t0 = 0, t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x0 - rx0, rx1 - x0, y0 - ry0, ry1 - y0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
export class Engine {
  state: GameState;
  sfx = new Sfx();
  music = new Music();
  events: GameEvent[] = [];
  offlineReport: OfflineReport | null = null;

  // runtime (não salvo)
  now = Date.now();
  private lastTick = Date.now();
  enemies: Enemy[] = [];
  pBullets: Bullet[] = [];
  eBullets: Bullet[] = [];
  beams: Beam[] = [];
  pBeams: PlayerBeam[] = [];
  particles: Particle[] = [];
  texts: FloatText[] = [];
  lastDeathLoss = 0;
  ship = { hp: 60, shield: 25, dead: false, respawnCd: 0, invuln: 0, fireCd: 0, droneCd: 0, shieldCd: 0, specialCd: 0, nullifier: 1, nullifierCd: NULLIFIER_RECHARGE_S, deflectFx: 0, sway: 0 };
  waveQueue = 0;
  spawnCd = 0;
  bossRespawnCd = 0;
  banner: { text: string; t: number; danger: boolean } | null = null;
  shake = 0;
  autoBuyCd = AUTO_BUY_INTERVAL; // cronômetro da compra automática de melhorias
  private catchSummary = { credits: 0, kills: 0, supplies: 0, researches: [] as string[] };

  constructor() {
    this.state = this.load() ?? freshState();
    this.sfx.enabled = this.state.settings.sfx;
    this.music.enabled = this.state.settings.music;
    this.now = Date.now();
    this.lastTick = this.now;
    this.ship.nullifier = this.derived().nullifierMax; // começa a sessão com cargas cheias (base 1 + níveis)
    this.startWave(this.state.wave, true);
    // progresso offline ao abrir o jogo (usa o lastSeen do save)
    const gap = Date.now() - this.state.lastSeen;
    if (gap > 5000) {
      this.lastTick = Date.now() - gap;
      this.tick(Date.now());
    }
  }

  // ------------------------------------------------------------------ save
  save() {
    this.state.lastSeen = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.state)); } catch { /* storage cheio/indisponível */ }
  }

  load(): GameState | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const s = JSON.parse(raw) as GameState;
      if (!s || s.version !== 1) return null;
      return migrate(s);
    } catch { return null; }
  }

  exportSave(): string { this.state.lastSeen = Date.now(); return btoa(unescape(encodeURIComponent(JSON.stringify(this.state)))); }
  importSave(code: string): boolean {
    try {
      const s = JSON.parse(decodeURIComponent(escape(atob(code.trim())))) as GameState;
      if (!s || s.version !== 1) return false;
      this.state = migrate(s);
      this.enemies = []; this.pBullets = []; this.eBullets = []; this.particles = []; this.texts = []; this.pBeams = []; this.beams = [];
      this.ship.nullifier = this.derived().nullifierMax;
      this.ship.dead = false; this.ship.hp = this.derived().maxHp; this.ship.shield = this.derived().maxShield;
      this.startWave(this.state.wave, true);
      this.push({ type: 'toast', msg: 'Save importado com sucesso!' });
      this.save();
      return true;
    } catch { return false; }
  }

  hardReset() {
    localStorage.removeItem(SAVE_KEY);
    this.state = freshState();
    this.enemies = []; this.pBullets = []; this.eBullets = []; this.particles = []; this.texts = []; this.pBeams = []; this.beams = [];
    this.waveQueue = 0; this.bossRespawnCd = 0;
    this.ship.nullifier = 1; // carga base do Escudo Anulador
    this.startWave(1, true);
    this.push({ type: 'toast', msg: 'Universo reiniciado. Boa sorte, piloto!' });
  }

  private push(e: GameEvent) { this.events.push(e); }

  // ------------------------------------------------------------- derivados
  derived(): Derived {
    const { upg: u, researchDone: r, scrapUpg: su, supply: sup, stats: st, hangar } = this.state;
    const hull = HULLS[hangar.current] ?? HULLS[0];

    const matterMult = 1 + st.matterEarned * 0.02;
    const dmg = 3
      * Math.pow(1.32, u.damage)
      * Math.pow(1.12, r.ammo)
      * (1 + 0.03 * su.core)
      * (1 + 0.02 * sup.buffs.dmg)
      * matterMult
      * hull.dmg;
    const fireRate = Math.min(12,
      1.5 * (1 + 0.09 * u.fireRate) * Math.pow(1.08, r.cooler) * (1 + 0.01 * sup.buffs.rate) * hull.rate);
    const bullets = 1 + u.multishot;
    const crit = Math.min(0.8, 0.05 + 0.02 * u.crit + hull.crit);
    const critMult = 2.5;
    const droneCount = u.drones;
    const droneDmg = dmg * 0.35 * (1 + 0.15 * u.droneDmg) * Math.pow(1.15, r.tactical) * hull.droneDmg;
    const droneDps = droneCount * droneDmg * 1.0; // cada drone atira 1x/s
    const dps = dmg * fireRate * bullets * (1 + crit * (critMult - 1)) + droneDps;
    const maxHp = 60 * (1 + 0.25 * u.hull) * Math.pow(1.2, r.armor) * (1 + 0.03 * sup.buffs.hp) * hull.hp;
    const maxShield = 25 * (1 + 0.3 * u.shield) * Math.pow(1.2, r.reactive) * (1 + 0.02 * sup.buffs.shield) * hull.shield;
    const regen = 2 + 2 * u.regen + hull.regen;
    const credMult = (1 + 0.08 * u.salvage) * Math.pow(1.15, r.magnet) * (1 + 0.02 * sup.buffs.creds) * matterMult * hull.creds;
    const offlineEff = Math.min(1, 0.5 + 0.1 * su.offline);
    const specialMult = 1 + 0.3 * u.specialDmg;
    const specialCdMax = Math.max(5, 12 * Math.pow(0.96, u.specialCd));
    const nullifierMax = 1 + u.nullifier; // 1 carga de base + níveis da melhoria (máx. 4)
    return { dmg, fireRate, bullets, crit, critMult, dps, droneCount, droneDmg, droneDps, maxHp, maxShield, regen, credMult, offlineEff, matterMult, specialMult, specialCdMax, nullifierMax };
  }

  enemyHp(w = this.state.wave) { return 8 * Math.pow(1.22, w - 1); }

  // texto descritivo do valor atual de cada melhoria (para a UI)
  upgDisplay(id: UpgradeId): string {
    const d = this.derived();
    const dec = (n: number) => n.toFixed(2).replace('.', ',');
    switch (id) {
      case 'damage': return `Dano por tiro: ${fmt(d.dmg)}`;
      case 'fireRate': return `Cadência: ${dec(d.fireRate)} tiros/s`;
      case 'multishot': return `Tiros paralelos: ${d.bullets}`;
      case 'crit': return `Crítico: ${Math.round(d.crit * 100)}% (dano x${dec(d.critMult)})`;
      case 'specialDmg': return `Dano do ESPECIAL: x${dec(d.specialMult)}`;
      case 'specialCd': return `Recarga do ESPECIAL: ${dec(d.specialCdMax)}s`;
      case 'hull': return `Casco: ${fmt(d.maxHp)} HP`;
      case 'shield': return `Escudo: ${fmt(d.maxShield)} pontos`;
      case 'nullifier': return `Cargas: ${this.ship.nullifier}/${d.nullifierMax} (recarga ${NULLIFIER_RECHARGE_S}s)`;
      case 'regen': return `Reparo: ${fmt(d.regen)} HP/s`;
      case 'drones': return `Drones ativos: ${d.droneCount} (${fmt(d.droneDmg)} de dano cada)`;
      case 'droneDmg': return `Dano por drone: ${fmt(d.droneDmg)}`;
      case 'salvage': return `Multiplicador de créditos: x${dec(d.credMult)}`;
    }
  }
  enemyReward(w = this.state.wave) { return 3 * Math.pow(1.17, w - 1); }
  enemyDmg(w = this.state.wave) { return 2 * Math.pow(1.045, w - 1); }
  spawnInterval(w = this.state.wave) { return Math.max(0.5, 1.35 - w * 0.008); }
  waveSize(w = this.state.wave) { return 6 + Math.min(6, Math.floor(w / 4)); }

  upgCost(id: UpgradeId): number {
    const def = UPGRADES.find((u) => u.id === id)!;
    return Math.ceil(def.base * Math.pow(def.growth, this.state.upg[id]));
  }
  scrapCost(id: ScrapId): number {
    const def = SCRAP_UPGRADES.find((u) => u.id === id)!;
    return Math.ceil(def.base * Math.pow(def.growth, this.state.scrapUpg[id]));
  }
  researchSlots(): number { return 1 + this.state.scrapUpg.slot; }

  prestigeGain(): number {
    const w = this.state.wave;
    if (w < PRESTIGE_WAVE) return 0;
    return Math.floor(Math.pow((w - 20) / 4, 1.3) + this.state.stats.bossKillsRun * 0.15);
  }

  // --------------------------------------------------------------- ondas
  startWave(w: number, silent = false) {
    this.state.wave = w;
    this.state.stats.bestWave = Math.max(this.state.stats.bestWave, w);
    if (w % 5 === 0) {
      this.spawnBoss();
      const bd = BOSSES[bossIndexOf(w)];
      if (!silent) this.banner = { text: `!! ${bd.name.toUpperCase()} SE APROXIMA !!`, t: 2.4, danger: true };
      if (!silent) this.sfx.bossAlarm();
    } else {
      this.state.bossHpLeft = 0; // onda comum: sem chefe para lembrar dano
      this.waveQueue = this.waveSize(w);
      if (!silent) this.banner = { text: `ONDA ${w}`, t: 1.4, danger: false };
    }
  }

  spawnBoss() {
    const w = this.state.wave;
    const kind = bossIndexOf(w);
    const def = BOSSES[kind];
    // cada ciclo completo pelos 10 chefes os deixa mais fortes
    const cycle = Math.floor((Math.floor(w / 5) - 1) / BOSSES.length);
    const fullHp = this.enemyHp(w) * (7 + cycle * 3);
    // FIX do "loop do chefe": o dano causado persiste. Se ele foge (ou a nave
    // é destruída e ele volta depois), NUNCA recupera o HP perdido.
    const hp = this.state.bossHpLeft > 0 ? Math.min(this.state.bossHpLeft, fullHp) : fullHp;
    this.state.bossHpLeft = hp;
    const dropSC = Math.max(1, Math.floor((1 + Math.floor(w / 40)) * (1 + 0.1 * this.state.scrapUpg.luck)));
    this.enemies.push({
      x: W / 2, y: 46, hp, maxHp: fullHp, kind,
      baseX: W / 2, amp: 56, freq: 0.35, phase: Math.random() * Math.PI * 2, targetY: 46,
      fireCd: 1.5, flash: 0, shieldFx: 0, isBoss: true, bossTimer: 30, dropSC,
      special: def.special, specialCd: 9 + Math.random() * 3, charge: 0, chargeX: W / 2,
    });
  }

  spawnEnemy() {
    const w = this.state.wave;
    const kind = (w + this.enemies.length + Math.floor(Math.random() * 6)) % 6;
    const hp = this.enemyHp(w);
    this.enemies.push({
      x: 24 + Math.random() * (W - 48), y: -14, hp, maxHp: hp, kind,
      baseX: 0, amp: 10 + Math.random() * 22, freq: 0.6 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      targetY: 28 + Math.random() * 52,
      fireCd: 2 + Math.random() * 2.4, flash: 0, shieldFx: 0, isBoss: false, bossTimer: 0, dropSC: 0,
      special: 'radial', specialCd: 0, charge: 0, chargeX: 0,
    });
    const e = this.enemies[this.enemies.length - 1];
    e.baseX = e.x;
  }

  // a melhoria mais barata DENTRO do pool que os créditos atuais pagam
  private cheapestAffordable(pool: Set<UpgradeId>): { id: UpgradeId; cost: number } | null {
    const st = this.state;
    let best: { id: UpgradeId; cost: number } | null = null;
    for (const u of UPGRADES) {
      if (!pool.has(u.id) || st.upg[u.id] >= u.max) continue;
      const c = this.upgCost(u.id);
      if (c <= st.credits && (!best || c < best.cost)) best = { id: u.id, cost: c };
    }
    return best;
  }

  // compra automática silenciosa: 1 nível conforme a PRIORIDADE escolhida
  // (mais barata / dano primeiro / defesa primeiro). Se nada da fila prioritária
  // couber no bolso, compra a mais barata de qualquer categoria para o dinheiro
  // não parar. Sem som/save para não spammar — o save periódico de 5 s leva.
  private autoBuyOnce(): boolean {
    const st = this.state;
    const pref = st.settings.autoPriority === 'damage' ? OFFENSE_UPGS
      : st.settings.autoPriority === 'defense' ? DEFENSE_UPGS : null;
    const pick = (pref ? this.cheapestAffordable(pref) : null) ?? this.cheapestAffordable(ALL_UPGS);
    if (!pick) return false;
    st.credits -= pick.cost;
    st.upg[pick.id]++;
    // efeitos imediatos, iguais aos da compra manual
    if (pick.id === 'hull') this.ship.hp = this.derived().maxHp;
    if (pick.id === 'shield') this.ship.shield = this.derived().maxShield;
    if (pick.id === 'nullifier') this.ship.nullifier = Math.min(this.ship.nullifier + 1, this.derived().nullifierMax);
    return true;
  }

  // ------------------------------------------------------------- ações UI
  buyUpgrade(id: UpgradeId, max = false): boolean {
    let bought = false;
    const def = UPGRADES.find((u) => u.id === id)!;
    for (let i = 0; i < (max ? 100 : 1); i++) {
      if (this.state.upg[id] >= def.max) break;
      const cost = this.upgCost(id);
      if (this.state.credits < cost) break;
      this.state.credits -= cost;
      this.state.upg[id]++;
      bought = true;
    }
    if (bought) {
      if (id === 'hull') this.ship.hp = this.derived().maxHp;
      if (id === 'shield') this.ship.shield = this.derived().maxShield;
      if (id === 'nullifier') this.ship.nullifier = Math.min(this.ship.nullifier + 1, this.derived().nullifierMax);
      this.sfx.buy();
      this.save();
    } else {
      this.sfx.error();
    }
    return bought;
  }

  startResearch(id: ResearchId): boolean {
    if (this.state.researchActive.some((r) => r.id === id)) return false;
    if (this.state.researchActive.length >= this.researchSlots()) return false;
    const def = RESEARCHES.find((r) => r.id === id)!;
    this.state.researchActive.push({ id, endsAt: Date.now() + def.dur * 1000 });
    this.sfx.buy();
    this.save();
    return true;
  }

  buyScrap(id: ScrapId): boolean {
    const def = SCRAP_UPGRADES.find((u) => u.id === id)!;
    if (this.state.scrapUpg[id] >= def.max) return false;
    const cost = this.scrapCost(id);
    if (this.state.scraps < cost) { this.sfx.error(); return false; }
    this.state.scraps -= cost;
    this.state.scrapUpg[id]++;
    this.sfx.buy();
    this.save();
    return true;
  }

  // ------------------------------------------------------------- hangar
  hullUnlocked(id: number): boolean {
    return this.state.stats.bestWave >= HULLS[id].wave;
  }

  buyHull(id: number): boolean {
    const h = HULLS[id];
    if (!h) return false;
    if (this.state.hangar.owned.includes(id)) return false;
    if (!this.hullUnlocked(id)) { this.sfx.error(); return false; }
    if (this.state.credits < h.cost) { this.sfx.error(); return false; }
    this.state.credits -= h.cost;
    this.state.hangar.owned.push(id);
    this.sfx.buy();
    this.selectHull(id);
    this.push({ type: 'toast', msg: `${h.name} adquirido e equipado!`, color: '#ffd94a' });
    return true;
  }

  selectHull(id: number): boolean {
    if (!this.state.hangar.owned.includes(id)) return false;
    this.state.hangar.current = id;
    // casco novo, fully restaurado
    const d = this.derived();
    this.ship.hp = d.maxHp;
    this.ship.shield = d.maxShield;
    this.ship.dead = false;
    this.ship.invuln = 1;
    if (this.sfx.enabled) this.sfx.buy();
    this.save();
    return true;
  }

  // equipa um tipo de ESPECIAL (troca livre — decisão tática do piloto)
  selectSpecial(kind: ShipSpecialKind) {
    if (this.state.special.kind === kind) return;
    if (!this.specialUnlocked(kind)) {
      this.sfx.error();
      const def = SHIP_SPECIALS.find((x) => x.kind === kind)!;
      this.push({ type: 'toast', msg: `${def.name} ainda está trancado — desbloqueie com sucata na aba Melhorias.`, color: '#ff8c1e' });
      return;
    }
    this.state.special.kind = kind;
    const def = SHIP_SPECIALS.find((x) => x.kind === kind)!;
    this.sfx.buy();
    this.push({ type: 'toast', msg: `ESPECIAL equipado: ${def.name}!`, color: '#ffd94a' });
    this.save();
  }

  specialUnlocked(kind: ShipSpecialKind): boolean {
    const idx = SHIP_SPECIALS.findIndex((x) => x.kind === kind);
    return idx >= 0 && idx <= this.state.special.tier;
  }

  // custo em sucata para desbloquear o próximo armamento da sequência
  specialUnlockCost(): number {
    return this.state.special.tier < SPECIAL_SCRAP_COSTS.length
      ? SPECIAL_SCRAP_COSTS[this.state.special.tier]
      : 0;
  }

  // desbloqueia um armamento trancado com sucata de chefes (sequencial:
  // laser → torpedo → proton). Clique no botão trancado da aba Melhorias.
  buySpecialUnlock(kind: ShipSpecialKind): boolean {
    const idx = SHIP_SPECIALS.findIndex((x) => x.kind === kind);
    if (idx < 1 || this.specialUnlocked(kind)) return false;
    if (idx !== this.state.special.tier + 1) {
      const prev = SHIP_SPECIALS[idx - 1];
      this.push({ type: 'toast', msg: `Desbloqueie ${prev.name} primeiro.`, color: '#ff8c1e' });
      return false;
    }
    const cost = this.specialUnlockCost();
    if (this.state.scraps < cost) {
      this.sfx.error();
      this.push({ type: 'toast', msg: `Sucata insuficiente: precisa de ${cost}, tem ${Math.floor(this.state.scraps)}. Derrube chefes!`, color: '#ff8c1e' });
      return false;
    }
    this.state.scraps -= cost;
    this.state.special.tier = idx;
    const def = SHIP_SPECIALS[idx];
    this.sfx.research();
    this.push({ type: 'toast', msg: `${def.name} instalado no hangar! Já pode equipar.`, color: '#52ff7d' });
    this.save();
    return true;
  }

  prestige(): boolean {
    const gain = this.prestigeGain();
    if (gain <= 0) { this.sfx.error(); return false; }
    const st = this.state;
    st.stats.matterEarned += gain;
    st.stats.prestiges++;
    st.credits = 0;
    for (const k of Object.keys(st.upg) as UpgradeId[]) st.upg[k] = 0;
    st.upg.drones = st.scrapUpg.startDrone;
    st.wave = 1;
    st.stats.bossKillsRun = 0;
    this.enemies = []; this.pBullets = []; this.eBullets = []; this.particles = []; this.texts = []; this.pBeams = []; this.beams = [];
    this.waveQueue = 0; this.bossRespawnCd = 0;
    this.ship.dead = false;
    this.ship.nullifier = 1; // carga base (os níveis zeraram no salto)
    const d = this.derived();
    this.ship.hp = d.maxHp; this.ship.shield = d.maxShield;
    this.startWave(1, true);
    this.sfx.prestige();
    this.push({ type: 'toast', msg: `Salto Quântico! +${fmt(gain)} de Matéria Escura`, color: '#9a5cff' });
    this.save();
    return true;
  }

  toggleSetting(k: 'sfx' | 'music' | 'autoSpecial' | 'autoBuy' | 'scanlines' | 'dmgNums' | 'patrolOffline') {
    this.state.settings[k] = !this.state.settings[k];
    if (k === 'sfx') this.sfx.enabled = this.state.settings.sfx;
    if (k === 'music') this.music.setEnabled(this.state.settings.music);
    this.save();
    if (k === 'patrolOffline') {
      this.push({
        type: 'toast',
        msg: this.state.settings.patrolOffline
          ? 'Patrulha offline LIGADA: a nave patrulha mesmo com o jogo fechado.'
          : 'Patrulha offline DESLIGADA: o jogo só progride com a página aberta.',
        color: this.state.settings.patrolOffline ? '#52ff7d' : '#ff8c1e',
      });
    }
  }

  // registra/renomeia o piloto (Registro de Piloto na 1ª vez ou aba CONFIG)
  setPilotName(name: string) {
    const clean = name.trim().replace(/\s+/g, ' ').slice(0, 14);
    const wasRegistered = this.state.pilotName !== '';
    this.state.pilotName = clean || 'Piloto';
    this.save();
    this.push({
      type: 'toast',
      msg: wasRegistered
        ? `Registro atualizado. Boa patrulha, ${this.state.pilotName}!`
        : `Bem-vindo(a) à patrulha, ${this.state.pilotName}!`,
      color: '#46d8ff',
    });
  }

  // prioridade da compra automática: mais barata / dano primeiro / defesa primeiro
  setAutoPriority(p: AutoPriority) {
    if (!AUTO_PRIORITY_LABELS[p]) return;
    this.state.settings.autoPriority = p;
    this.save();
  }

  // ------------------------------------------------------------- ESPECIAL
  // Lança o ataque ESPECIAL equipado (clique na tela ou tecla ESPAÇO).
  // silent=true na ativação automática durante o catch-up offline (sem som/efeito).
  fireSpecial(silent = false): boolean {
    if (this.ship.specialCd > 0 || this.ship.dead) return false;
    if (!this.enemies.length) return false;
    const d = this.derived();
    const mult = d.specialMult;
    const kind = this.state.special.kind;
    const def = SHIP_SPECIALS.find((x) => x.kind === kind)!;
    this.ship.specialCd = d.specialCdMax;
    if (!silent) {
      this.addText(W / 2, H - 86, `${def.name.toUpperCase()}!`, '#ffd94a', 1.1);
      this.shake = Math.max(this.shake, 2);
      // aviso: chefe em tela tem Escudo Anti-Especial (absorve parte do dano)
      const bossNow = this.enemies.find((e) => e.isBoss);
      if (bossNow) this.addText(bossNow.x, Math.max(16, bossNow.y - 22), 'ESCUDO ANTI-ESPECIAL', '#9a5cff', 1.0);
    }

    if (kind === 'burst') {
      // RAJADA DE TIROS: leque de 18 tiros energizados que perseguem os alvos
      const n = 18;
      const per = d.dps * 0.55 * mult;
      for (let i = 0; i < n; i++) {
        const tgt = this.enemies[i % this.enemies.length];
        const sx = Math.max(10, Math.min(W - 10, W / 2 + (i - (n - 1) / 2) * 2.4));
        const ang = Math.atan2(tgt.y - SHIP_Y, tgt.x - sx) + (Math.random() - 0.5) * 0.12;
        this.pBullets.push({ x: sx, y: SHIP_Y - 10, vx: Math.cos(ang) * 270, vy: Math.sin(ang) * 270, dmg: per, player: true, life: 3, tgt, sp: true });
      }
      if (!silent) { this.sfx.shoot(); this.sfx.boom(false); }
    } else if (kind === 'laser') {
      // CANHÃO DE LASER: feixe varredor da esquerda para a direita
      this.pBeams.push({ x: 36, vx: (W - 72) / 2.4, life: 2.4, maxLife: 2.4, dps: d.dps * 6 * mult, w: 46 });
      if (!silent) this.sfx.laser();
    } else if (kind === 'torpedo') {
      // TORPEDO DE FÓTONS (homenagem a Star Trek): 3 torpedos teleguiados
      const tgt = this.enemies.find((e) => e.isBoss) ?? this.enemies.reduce((a, b) => (a.y > b.y ? a : b));
      for (let i = 0; i < 3; i++) {
        this.pBullets.push({
          x: W / 2 + (i - 1) * 9, y: SHIP_Y - 12 - i * 4, vx: 0, vy: -95,
          dmg: d.dps * 3.5 * mult, player: true, life: 4.5, tgt, kind: 'torpedo', sp: true,
        });
      }
      if (!silent) this.sfx.torpedo();
    } else {
      // BOMBA DE PRÓTONS (homenagem a Star Wars): detonação que atinge todos
      const raw = d.dps * 5 * mult;
      for (const e of [...this.enemies]) {
        const each = e.isBoss ? raw * (1 - BOSS_ANTI_SPECIAL) : raw;
        if (e.isBoss) e.shieldFx = 0.5;
        e.hp -= each;
        e.flash = 0.16;
        if (this.state.settings.dmgNums) this.addText(e.x, e.y - 8, `-${fmt(each)}`, e.isBoss ? '#9a5cff' : '#ff8c1e', 0.9);
        if (e.isBoss) this.state.bossHpLeft = Math.max(0, e.hp);
        if (e.hp <= 0) this.killEnemy(e);
      }
      this.burst(W / 2, 44, '#ff8c1e', 26, true);
      this.burst(W / 2, 44, '#ffd94a', 18, true);
      this.particles.push({ x: W / 2, y: 44, vx: 0, vy: 0, life: 0.55, maxLife: 0.55, color: '#fff6a8', size: 60, ring: true });
      this.shake = Math.max(this.shake, 6);
      if (!silent) this.sfx.boom(true);
    }
    return true;
  }

  // -------------------------------------------------------------- efeitos
  addText(x: number, y: number, text: string, color: string, life = 0.8) {
    if (this.texts.length > 40) return;
    y = Math.max(16, y); // não invade a barra do chefe
    this.texts.push({ x, y, vy: -22, life, text, color });
  }
  burst(x: number, y: number, color: string, n: number, big = false) {
    if (this.particles.length > 240) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (big ? 30 : 18) + Math.random() * (big ? 70 : 45);
      this.particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: 0.35 + Math.random() * 0.4, maxLife: 0.75,
        color, size: 1 + Math.floor(Math.random() * 2),
      });
    }
    this.particles.push({ x, y, vx: 0, vy: 0, life: 0.3, maxLife: 0.3, color, size: big ? 12 : 5, ring: true });
  }

  // ----------------------------------------------------------- loop principal
  tick(nowMs: number) {
    let dt = nowMs - this.lastTick;
    this.lastTick = nowMs;
    this.now = nowMs;
    if (dt < 0) dt = 0;

    // MODO PRESENÇA (PATRULHA OFFLINE desligada): tempo ausente não rende
    // progresso. Simula só a tolerância curta, congela o relógio interno
    // (pesquisas e suprimentos avançam só pelo tempo assistido) e segue.
    if (!this.state.settings.patrolOffline && dt > PATROL_GRACE_MS) {
      const frozen = dt - PATROL_GRACE_MS;
      this.now = nowMs - frozen;
      this.simulate(PATROL_GRACE_MS / 1000, PATROL_GRACE_MS > 3000);
      this.checkTimers(this.now, true);
      for (const run of this.state.researchActive) run.endsAt += frozen;
      this.state.supply.lastAt += frozen;
      this.state.stats.playMs += PATROL_GRACE_MS;
      this.now = nowMs;
      this.save();
      return;
    }

    this.state.stats.playMs += Math.min(dt, 60_000);

    if (dt > APPROX_THRESHOLD_MS) {
      this.catchUp(dt);
    } else {
      this.simulate(dt / 1000, dt > 3000);
      this.checkTimers(nowMs, dt > 3000);
    }
    // trilha sonora de BATALHA: entra quando há chefe em tela, sai na derrota/fuga
    this.music.setBoss(this.enemies.some((e) => e.isBoss));
    if (dt > 60_000) {
      const rep: OfflineReport = {
        ms: dt,
        credits: this.catchSummary.credits,
        kills: this.catchSummary.kills,
        supplies: this.catchSummary.supplies,
        researches: [...this.catchSummary.researches],
      };
      this.offlineReport = rep;
      this.catchSummary = { credits: 0, kills: 0, supplies: 0, researches: [] };
      this.save();
    } else if (dt > 5000) {
      this.save();
    }
  }

  // tempo ausente grande: simula 90s com precisão + aproxima o resto
  private catchUp(dtMs: number) {
    const preciseSec = APPROX_THRESHOLD_MS / 1000;
    this.simulate(preciseSec, true);
    const restMs = dtMs - APPROX_THRESHOLD_MS;
    this.now += restMs;
    this.checkTimers(this.now, true);

    const d = this.derived();
    const w = this.state.wave;
    const farmWave = w % 5 === 0 ? Math.max(1, w - 1) : w; // em onda de chefe, farma onda anterior
    const hp = this.enemyHp(farmWave);
    const ttk = hp / Math.max(d.dps, 0.001);
    const eps = Math.min(1 / this.spawnInterval(farmWave), 1 / ttk); // abates por segundo
    const sec = restMs / 1000;
    const kills = eps * sec;
    const credits = kills * this.enemyReward(farmWave) * d.credMult * d.offlineEff;
    this.state.credits += credits;
    this.state.stats.kills += Math.floor(kills);
    this.state.stats.totalCredits += credits;
    this.catchSummary.credits += credits;
    this.catchSummary.kills += Math.floor(kills);
    // O Oficial de Suprimentos também trabalha na ausência longa: além dos 90 s
    // simulados com precisão, gasta os créditos aproximados em melhorias (uma
    // compra a cada 2,5 s de tempo ausente), na prioridade escolhida — ou seja,
    // as compras automáticas continuam acontecendo mesmo com o jogo fechado.
    if (this.state.settings.autoBuy) {
      let buys = Math.min(20000, Math.floor(sec / AUTO_BUY_INTERVAL));
      while (buys-- > 0) {
        if (!this.autoBuyOnce()) break; // nada mais cabe no bolso: para
      }
    }
    // restaura a nave já com os stats pós-compras (casco/escudo podem ter subido)
    const dAfter = this.derived();
    this.ship.hp = dAfter.maxHp;
    this.ship.shield = dAfter.maxShield;
    this.ship.dead = false;
  }

  // verifica pesquisas e suprimentos (baseado em timestamps reais)
  private checkTimers(nowMs: number, silent: boolean) {
    const done: ResearchRun[] = [];
    for (const run of this.state.researchActive) {
      if (nowMs >= run.endsAt) done.push(run);
    }
    for (const run of done) {
      this.state.researchActive = this.state.researchActive.filter((r) => r !== run);
      this.state.researchDone[run.id]++;
      const def = RESEARCHES.find((r) => r.id === run.id)!;
      if (run.id === 'armor') this.ship.hp = this.derived().maxHp;
      if (run.id === 'reactive') this.ship.shield = this.derived().maxShield;
      this.catchSummary.researches.push(def.name);
      if (!silent) {
        this.sfx.research();
        this.push({ type: 'toast', msg: `Pesquisa concluída: ${def.name} (nível ${this.state.researchDone[run.id]})`, color: '#52ff7d' });
      }
    }
    let newSupplies = 0;
    while (nowMs - this.state.supply.lastAt >= SUPPLY_MS) {
      this.state.supply.lastAt += SUPPLY_MS;
      this.applySupplyBuff();
      newSupplies++;
    }
    if (newSupplies > 0) {
      this.catchSummary.supplies += newSupplies;
      if (!silent) {
        this.sfx.supply();
        this.push({ type: 'toast', msg: `Suprimento recebido! +${newSupplies} melhoria(ns) automática(s)`, color: '#ffd94a' });
      }
    }
  }

  private applySupplyBuff() {
    const b = this.state.supply.buffs;
    const pool: [keyof SupplyBuffs, number, string][] = [
      ['dmg', 2, 'dano'],
      ['creds', 2, 'créditos'],
      ['rate', 1, 'cadência'],
      ['hp', 3, 'casco'],
      ['shield', 2, 'escudo'],
    ];
    const [k, v] = pool[Math.floor(Math.random() * pool.length)];
    b[k] += v;
  }

  // ------------------------------------------------------------- simulação
  simulate(dt: number, fast: boolean) {
    let remaining = Math.min(dt, 3600);
    const step = 0.25;
    while (remaining > 0) {
      const h = Math.min(step, remaining);
      remaining -= h;
      this.simStep(h, fast);
    }
  }

  private simStep(dt: number, fast: boolean) {
    const st = this.state;
    const d = this.derived();
    const ship = this.ship;
    const t = this.now / 1000;

    // timers da nave
    ship.fireCd -= dt; ship.droneCd -= dt; ship.specialCd -= dt; ship.shieldCd -= dt;
    ship.deflectFx = Math.max(0, ship.deflectFx - dt);
    // recarga do Escudo Anulador (uma carga a cada 45s, até o máximo)
    if (d.nullifierMax > 0 && ship.nullifier < d.nullifierMax) {
      ship.nullifierCd -= dt;
      if (ship.nullifierCd <= 0) { ship.nullifier++; ship.nullifierCd = NULLIFIER_RECHARGE_S; }
    } else {
      ship.nullifierCd = Math.min(ship.nullifierCd, NULLIFIER_RECHARGE_S);
    }
    if (this.banner) { this.banner.t -= dt; if (this.banner.t <= 0) this.banner = null; }
    this.shake = Math.max(0, this.shake - dt * 18);

    if (ship.dead) {
      ship.respawnCd -= dt;
      if (ship.respawnCd <= 0) {
        ship.dead = false; ship.hp = d.maxHp; ship.shield = d.maxShield;
        ship.invuln = 2;
      }
      return;
    }
    if (ship.invuln > 0) ship.invuln -= dt;

    // PILOTO DE COMBATE: solta o ESPECIAL sozinho assim que a barra enche
    if (st.settings.autoSpecial && ship.specialCd <= 0 && this.enemies.length) {
      this.fireSpecial(fast);
    }

    // OFICIAL DE SUPRIMENTOS: compra sozinho a melhoria mais barata disponível
    // a cada 2,5 s — o progresso continua mesmo longe do teclado
    if (st.settings.autoBuy) {
      this.autoBuyCd -= dt;
      if (this.autoBuyCd <= 0) {
        this.autoBuyCd = AUTO_BUY_INTERVAL;
        this.autoBuyOnce();
      }
    }

    // regeneração
    ship.hp = Math.min(d.maxHp, ship.hp + d.regen * dt);
    if (ship.shieldCd <= 0) ship.shield = Math.min(d.maxShield, ship.shield + 6 * dt);

    // ------------------------------------------------------------- ondas
    if (!this.enemies.length && this.bossRespawnCd > 0) {
      this.bossRespawnCd -= dt;
      if (this.bossRespawnCd <= 0) this.spawnBoss();
    }
    if (!this.enemies.length && this.waveQueue <= 0 && this.bossRespawnCd <= 0) {
      this.startWave(st.wave + 1);
    }
    if (this.waveQueue > 0 && !this.enemies.some((e) => e.isBoss)) {
      this.spawnCd -= dt;
      if (this.spawnCd <= 0 && this.enemies.length < 12) {
        this.spawnCd = this.spawnInterval();
        this.spawnEnemy();
        this.waveQueue--;
      }
    }

    // ------------------------------------------------------- tiro da nave
    const hasTarget = this.enemies.length > 0;
    if (hasTarget && ship.fireCd <= 0) {
      ship.fireCd = 1 / d.fireRate;
      const sx = W / 2 + Math.sin(t * 0.9) * 6;
      const sy = SHIP_Y;
      const tgt = this.nearestEnemy(sx, sy);
      if (tgt) {
        // cada tiro paralelo mira um inimigo (garante DPS consistente de um idle)
        const n = d.bullets;
        for (let i = 0; i < n; i++) {
          const te = this.enemies.length > 1 ? this.enemies[(this.enemies.indexOf(tgt) + i) % this.enemies.length] : tgt;
          const jitter = (Math.random() - 0.5) * 0.08;
          const ang = Math.atan2(te.y - sy, te.x - sx) + jitter;
          if (this.pBullets.length < 60) {
            this.pBullets.push({ x: sx, y: sy - 8, vx: Math.cos(ang) * 250, vy: Math.sin(ang) * 250, dmg: d.dmg, player: true, life: 3, tgt: te });
          }
        }
        if (!fast) this.sfx.shoot();
      }
    }
    // drones de escolta atiram 1x/s
    if (hasTarget && d.droneCount > 0 && ship.droneCd <= 0) {
      ship.droneCd = 1;
      for (let i = 0; i < d.droneCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const rank = Math.floor(i / 2);
        const dx = W / 2 + side * (14 + rank * 24) + Math.sin(t * 2 + i) * 3;
        const dy = DRONE_Y;
        const tgt = this.nearestEnemy(dx, dy);
        if (tgt && this.pBullets.length < 60) {
          const ang = Math.atan2(tgt.y - dy, tgt.x - dx);
          this.pBullets.push({ x: dx, y: dy, vx: Math.cos(ang) * 200, vy: Math.sin(ang) * 200, dmg: d.droneDmg, player: true, drone: true, life: 3, tgt });
        }
      }
    }

    // ------------------------------------------------------- inimigos
    for (const e of this.enemies) {
      e.flash = Math.max(0, e.flash - dt);
      e.shieldFx = Math.max(0, e.shieldFx - dt);
      // movimento
      const target = e.targetY;
      if (e.y < target) e.y += (e.isBoss ? 14 : 26) * dt;
      e.x = e.baseX + Math.sin(t * e.freq + e.phase) * e.amp;
      e.x = Math.max(14, Math.min(W - 14, e.x));

      // timer do chefe + ATAQUE ESPECIAL
      if (e.isBoss) {
        e.bossTimer -= dt;
        if (e.charge > 0) {
          // telegrafando o ataque especial (1,6 s de aviso)
          e.charge -= dt;
          e.flash = Math.max(e.flash, 0.05);
          e.fireCd = Math.max(e.fireCd, 0.6);
          if (e.charge <= 0) this.fireBossSpecial(e, fast);
        } else {
          e.specialCd -= dt;
          if (e.specialCd <= 0 && e.bossTimer > 3.5) {
            e.charge = 1.6;
            e.chargeX = W / 2 + Math.sin(t * 0.9) * 6; // onde a nave está agora
            if (!fast) {
              this.sfx.specialAlarm();
              const bd = BOSSES[e.kind];
              this.addText(W / 2, 30, `!! ${bd.specialName.toUpperCase()} !!`, '#ff3b47', 1.4);
            }
          }
          e.fireCd -= dt;
          if (e.fireCd <= 0) {
            e.fireCd = 2.1;
            const shots = 3 + Math.min(4, Math.floor(st.wave / 30));
            for (let i = 0; i < shots; i++) {
              const ang = Math.PI / 2 + (i - (shots - 1) / 2) * 0.28;
              const sp = 80 + st.wave * 0.2;
              if (this.eBullets.length < 50) {
                this.eBullets.push({ x: e.x, y: e.y + 14, vx: Math.cos(ang) * sp, vy: Math.abs(Math.sin(ang)) * sp, dmg: this.enemyDmg(), player: false, life: 8 });
              }
            }
          }
        }
        if (e.bossTimer <= 0) {
          // chefe foge FERIDO; o dano causado é salvo — ele volta SEM recuperar HP
          this.state.bossHpLeft = Math.max(1, e.hp);
          this.enemies = this.enemies.filter((x) => x !== e);
          this.bossRespawnCd = 2.5;
          if (!fast) {
            this.push({ type: 'toast', msg: 'O chefe fugiu ferido! O dano causado permanece quando ele voltar...', color: '#ff8c1e' });
            this.burst(e.x, e.y, '#9a5cff', 16, true);
          }
        }
      } else {
        e.fireCd -= dt;
        if (e.fireCd <= 0 && e.y > 0) {
          e.fireCd = 2.4 + Math.random() * 2;
          const sx = W / 2 + Math.sin(t * 0.9) * 6;
          const sy = SHIP_Y;
          const ang = Math.atan2(sy - e.y, sx - e.x);
          const sp = 75 + st.wave * 0.15;
          if (this.eBullets.length < 50) {
            this.eBullets.push({ x: e.x, y: e.y + 6, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, dmg: this.enemyDmg(), player: false, life: 8 });
          }
        }
      }
    }

    // ------------------------------------------------------- balas jogador
    for (const b of this.pBullets) {
      // guiamento leve em direção ao alvo (dps de idle precisa conectar)
      if (b.tgt && b.tgt.hp > 0) {
        const speed = Math.hypot(b.vx, b.vy) || 250;
        const want = Math.atan2(b.tgt.y - b.y, b.tgt.x - b.x);
        const cur = Math.atan2(b.vy, b.vx);
        let diff = want - cur;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const maxTurn = 9 * dt;
        const ang = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
        b.vx = Math.cos(ang) * speed;
        b.vy = Math.sin(ang) * speed;
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.y < -12 || b.life <= 0 || b.x < -6 || b.x > W + 6) { b.life = -1; continue; }
      const ox = b.x - b.vx * dt, oy = b.y - b.vy * dt; // posição anterior (colisão por segmento)
      for (const e of this.enemies) {
        const ew = e.isBoss ? 24 : 7;
        const eh = e.isBoss ? 20 : 7;
        if (segHitsRect(ox, oy, b.x, b.y, e.x - ew, e.y - eh, e.x + ew, e.y + eh)) {
          b.life = -1;
          const isCrit = !b.drone && Math.random() < d.crit;
          // Escudo Anti-Especial do chefe: tiros do ESPECIAL (sp) são absorvidos em 60%
          const absorbed = e.isBoss && !!b.sp;
          let amount = b.dmg * (isCrit ? d.critMult : 1);
          if (absorbed) {
            amount *= 1 - BOSS_ANTI_SPECIAL;
            e.shieldFx = 0.4;
          }
          e.hp -= amount;
          e.flash = 0.08;
          if (e.isBoss) st.bossHpLeft = Math.max(0, e.hp); // dano persiste no chefe
          if (!fast) {
            this.burst(b.x, b.y, absorbed ? '#9a5cff' : isCrit ? '#ffd94a' : '#46d8ff', absorbed ? 4 : isCrit ? 5 : 2);
            if (st.settings.dmgNums) this.addText(e.x + (Math.random() * 10 - 5), e.y - 8, fmt(amount) + (isCrit ? '!' : ''), absorbed ? '#9a5cff' : isCrit ? '#ffd94a' : '#f2f7ff');
            if (isCrit) this.sfx.hit();
          }
          if (e.hp <= 0) this.killEnemy(e);
          break;
        }
      }
    }
    this.pBullets = this.pBullets.filter((b) => b.life > 0);

    // ------------------------------------- feixe varredor do ESPECIAL (laser)
    for (const bm of this.pBeams) {
      bm.x += bm.vx * dt;
      bm.life -= dt;
      for (const e of this.enemies) {
        const ew = e.isBoss ? 24 : 7;
        if (Math.abs(e.x - bm.x) < bm.w / 2 + ew) {
          // Escudo Anti-Especial: chefe absorve 60% do feixe varredor
          const dps = e.isBoss ? bm.dps * (1 - BOSS_ANTI_SPECIAL) : bm.dps;
          if (e.isBoss) e.shieldFx = 0.35;
          e.hp -= dps * dt;
          e.flash = 0.06;
          if (e.isBoss) st.bossHpLeft = Math.max(0, e.hp);
          if (!fast) {
            if (Math.random() < dt * 10) this.burst(bm.x + (Math.random() * 10 - 5), e.y + (Math.random() * 10 - 5), e.isBoss ? '#9a5cff' : '#46d8ff', 2);
            if (st.settings.dmgNums && Math.random() < dt * 2) this.addText(e.x, e.y - 8, fmt(dps * 0.3), e.isBoss ? '#9a5cff' : '#9fe8ff');
          }
          if (e.hp <= 0) this.killEnemy(e);
        }
      }
    }
    this.pBeams = this.pBeams.filter((b) => b.life > 0);

    // ------------------------------------------------------- balas inimigas
    if (ship.invuln <= 0) {
      for (const b of this.eBullets) {
        const ox = b.x, oy = b.y;
        // mísseis teleguiados perseguem a nave
        if (b.kind === 'missile') {
          const sx = W / 2 + Math.sin(t * 0.9) * 6;
          const want = Math.atan2(SHIP_Y - b.y, sx - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          let diff = want - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const turn = 1.9 * dt;
          const ang = cur + Math.max(-turn, Math.min(turn, diff));
          const sp = Math.hypot(b.vx, b.vy) || 46;
          b.vx = Math.cos(ang) * sp;
          b.vy = Math.sin(ang) * sp;
        }
        b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
        if (b.y > H + 14 || b.life <= 0 || b.x < -14 || b.x > W + 14) { b.life = -1; continue; }
        const sx = W / 2 + Math.sin(t * 0.9) * 6;
        const hw = b.kind === 'mega' ? 12 : b.kind === 'big' ? 7 : b.kind === 'missile' ? 6 : 7;
        if (segHitsRect(ox, oy, b.x, b.y, sx - hw, SHIP_Y - 9, sx + hw, SHIP_Y + 8)) {
          b.life = -1;
          // Escudo Anulador absorve projéteis especiais do chefe (big/missile/mega)
          if (b.kind && b.kind !== 'torpedo' && ship.nullifier > 0) {
            this.deflect(fast);
          } else {
            this.hitShip(b.dmg, fast);
          }
        }
      }
    }
    this.eBullets = this.eBullets.filter((b) => b.life > 0);

    // ------------------------------------------------------- feixes (beam)
    for (const bm of this.beams) {
      bm.life -= dt;
      if (ship.invuln <= 0 && !ship.dead) {
        const sx = W / 2 + Math.sin(t * 0.9) * 6;
        if (Math.abs(sx - bm.x) < bm.w / 2) {
          // Escudo Anulador desliga o feixe especial do chefe por completo
          if (ship.nullifier > 0) {
            bm.life = 0;
            this.deflect(fast);
          } else {
            this.hitShip(bm.dps * dt, fast, true);
            if (!fast && Math.random() < dt * 14) this.burst(sx + (Math.random() * 20 - 10), SHIP_Y + (Math.random() * 14 - 7), '#ff4fa8', 2);
          }
        }
      }
    }
    this.beams = this.beams.filter((b) => b.life > 0);

    // ------------------------------------------------------- partículas
    for (const p of this.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const tx of this.texts) { tx.y += tx.vy * dt; tx.life -= dt; }
    this.texts = this.texts.filter((tx) => tx.life > 0);
  }

  private nearestEnemy(x: number, y: number): Enemy | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    for (const e of this.enemies) {
      const d2 = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }

  // executa o ataque especial do chefe (após a telegrafia de 1,6 s)
  private fireBossSpecial(e: Enemy, fast: boolean) {
    const w = this.state.wave;
    const base = this.enemyDmg(w);
    const t = this.now / 1000;
    e.specialCd = 11 + Math.random() * 3;
    if (!fast) {
      this.shake = Math.max(this.shake, 3);
      this.burst(e.x, e.y, '#ff3b47', 12, true);
    }
    // Escudo Anulador: consome 1 carga e anula o especial inteiro no nascedouro
    if (this.ship.nullifier > 0 && !this.ship.dead) {
      this.deflect(fast);
      return;
    }
    switch (e.special) {
      case 'radial': {
        // anel de orbes em todas as direções — escudo/casco absorvem os hits
        const n = 16, sp = 60 + w * 0.25;
        for (let i = 0; i < n; i++) {
          if (this.eBullets.length >= 50) break;
          const a = (i / n) * Math.PI * 2;
          this.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: base * 6, player: false, life: 9, kind: 'big' });
        }
        break;
      }
      case 'missiles': {
        // 4 mísseis teleguiados que perseguem a nave
        for (let i = 0; i < 4; i++) {
          if (this.eBullets.length >= 50) break;
          const a = Math.PI / 2 + (i - 1.5) * 0.35;
          this.eBullets.push({ x: e.x, y: e.y + 10, vx: Math.cos(a) * 46, vy: Math.sin(a) * 46, dmg: base * 8, player: false, life: 7, kind: 'missile' });
        }
        break;
      }
      case 'mega': {
        // um único projétil colossal mirado na nave
        const sx = W / 2 + Math.sin(t * 0.9) * 6;
        const a = Math.atan2(SHIP_Y - e.y, sx - e.x);
        this.eBullets.push({ x: e.x, y: e.y + 12, vx: Math.cos(a) * 52, vy: Math.sin(a) * 52, dmg: base * 15, player: false, life: 10, kind: 'mega' });
        break;
      }
      case 'beam': {
        // feixe contínuo travado na posição da nave
        this.beams.push({ x: e.chargeX, y: e.y + 14, life: 1.3, maxLife: 1.3, dps: base * 9, w: 30 });
        if (!fast) this.sfx.beam();
        break;
      }
      case 'nova': {
        // SUPERNOVA (Solarion): dois anéis concêntricos — o segundo, mais
        // lento, chega depois como a segunda onda da explosão estelar
        for (let ring = 0; ring < 2; ring++) {
          const n = 12, sp = (58 + w * 0.22) * (ring ? 0.55 : 1);
          for (let i = 0; i < n; i++) {
            if (this.eBullets.length >= 50) break;
            const a = (i / n) * Math.PI * 2 + ring * (Math.PI / 12);
            this.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: base * 3, player: false, life: 9, kind: 'big' });
          }
        }
        break;
      }
      case 'web': {
        // TEIA TELEGUIADA (Aracnys): muralha de fios com UM vão (a sorte do
        // vão cair na coluna da nave salva a muralha) + 2 aranhas teleguiadas
        const gap = Math.floor(Math.random() * 9);
        for (let i = 0; i < 9; i++) {
          if (i === gap || i === gap + 1) continue;
          if (this.eBullets.length >= 50) break;
          const x = 16 + (W - 32) * (i / 8);
          this.eBullets.push({ x, y: e.y + 6, vx: 0, vy: 46 + w * 0.2, dmg: base * 3.5, player: false, life: 9, kind: 'big' });
        }
        for (let i = 0; i < 2; i++) {
          if (this.eBullets.length >= 50) break;
          const a = Math.PI / 2 + (i - 0.5) * 0.5;
          this.eBullets.push({ x: e.x, y: e.y + 10, vx: Math.cos(a) * 50, vy: Math.sin(a) * 50, dmg: base * 8, player: false, life: 7, kind: 'missile' });
        }
        break;
      }
      case 'tide': {
        // FÚRIA DAS MARÉS (Krillowatt): duas ondas diagonais que cruzam o
        // céu de lados opostos e convergem na nave
        for (let s = 0; s < 2; s++) {
          for (let i = 0; i < 8; i++) {
            if (this.eBullets.length >= 50) break;
            const y = 18 + i * 11;
            const x = s === 0 ? -8 : W + 8;
            const aim = Math.atan2(SHIP_Y - y, W / 2 + (Math.random() * 44 - 22) - x);
            const sp = 55 + w * 0.2 + i * 2;
            this.eBullets.push({ x, y, vx: Math.cos(aim) * sp, vy: Math.sin(aim) * sp, dmg: base * 4, player: false, life: 9, kind: 'big' });
          }
        }
        break;
      }
      case 'serpent': {
        // PRESAS PERSEGUIDORAS (Ouroboros): investida em leque — a "boca"
        // da serpente varre a coluna da nave — + 2 presas teleguiadas
        const sx = W / 2 + Math.sin(t * 0.9) * 6;
        const a = Math.atan2(SHIP_Y - e.y, sx - e.x);
        const sp = 62 + w * 0.22;
        for (let i = 0; i < 8; i++) {
          if (this.eBullets.length >= 50) break;
          const off = (i - 3.5) * 9; // leque: some alinhado, nem tudo acerta
          this.eBullets.push({ x: e.x - Math.cos(a) * i * 10, y: e.y - Math.sin(a) * i * 10, vx: Math.cos(a) * sp + off, vy: Math.sin(a) * sp, dmg: base * 4, player: false, life: 9, kind: 'big' });
        }
        for (let i = 0; i < 2; i++) {
          if (this.eBullets.length >= 50) break;
          const am = Math.PI / 2 + (i - 0.5) * 0.6;
          this.eBullets.push({ x: e.x, y: e.y + 10, vx: Math.cos(am) * 48, vy: Math.sin(am) * 48, dmg: base * 7, player: false, life: 7, kind: 'missile' });
        }
        break;
      }
      case 'rain': {
        // CERCO ORBITAL (Bastion): bombardeio carpete — colunas espalhadas
        // caindo em velocidades variadas + 3 bombas miradas na nave
        for (let i = 0; i < 11; i++) {
          if (this.eBullets.length >= 50) break;
          const x = 10 + ((i * 61) % (W - 20)) + Math.random() * 8;
          const sp = 42 + w * 0.18 + (i % 4) * 10;
          this.eBullets.push({ x, y: -6 - i * 3, vx: 0, vy: sp, dmg: base * 3.5, player: false, life: 9, kind: 'big' });
        }
        const sx2 = W / 2 + Math.sin(t * 0.9) * 6;
        for (let i = 0; i < 3; i++) {
          if (this.eBullets.length >= 50) break;
          this.eBullets.push({ x: sx2 + (Math.random() * 30 - 15), y: -4, vx: 0, vy: 50 + w * 0.2, dmg: base * 5, player: false, life: 9, kind: 'big' });
        }
        break;
      }
      case 'spiral': {
        // HORIZONTE DE EVENTOS (Singularis): disco de acreção — braços em
        // espiral pelo ângulo áureo — + um núcleo mega colapsando na nave
        const n = 24;
        for (let i = 0; i < n; i++) {
          if (this.eBullets.length >= 50) break;
          const a = i * 2.39996; // ângulo áureo: espiral girando
          const sp = 50 + w * 0.18 + (i % 3) * 12;
          this.eBullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: base * 2.5, player: false, life: 9, kind: 'big' });
        }
        const sx3 = W / 2 + Math.sin(t * 0.9) * 6;
        const am = Math.atan2(SHIP_Y - e.y, sx3 - e.x);
        this.eBullets.push({ x: e.x, y: e.y + 12, vx: Math.cos(am) * 55, vy: Math.sin(am) * 55, dmg: base * 8, player: false, life: 10, kind: 'mega' });
        break;
      }
    }
  }

  private hitShip(dmg: number, fast: boolean, quiet = false) {
    const ship = this.ship;
    if (ship.shield > 0) {
      const absorbed = Math.min(ship.shield, dmg);
      ship.shield -= absorbed;
      dmg -= absorbed;
      if (!fast) this.burst(W / 2, SHIP_Y + 2, '#46d8ff', 3);
    }
    ship.shieldCd = 3.5;
    if (dmg > 0) {
      ship.hp -= dmg;
      if (!fast) {
        if (!quiet) {
          this.burst(W / 2 + (Math.random() * 12 - 6), SHIP_Y + 2, '#ff3b47', 4);
          this.sfx.hurt();
        }
        this.shake = Math.max(this.shake, quiet ? 1 : 2);
      }
      if (ship.hp <= 0) {
        // DRAWBACK da destruição: reparos de emergência consomem créditos
        ship.dead = true;
        ship.respawnCd = 8;
        const st = this.state;
        const lossFrac = Math.max(0, 0.15 - 0.03 * st.scrapUpg.insurance);
        const loss = st.credits * lossFrac;
        st.credits -= loss;
        st.stats.deaths++;
        this.lastDeathLoss = loss;
        this.beams = [];
        if (!fast) {
          this.burst(W / 2, SHIP_Y + 2, '#ff8c1e', 26, true);
          this.burst(W / 2, SHIP_Y + 2, '#ff3b47', 18, true);
          this.shake = 7;
          this.sfx.boom(true);
          this.addText(W / 2, H - 62, 'NAVE DESTRUÍDA!', '#ff3b47', 1.6);
          if (loss > 0) this.addText(W / 2, H - 52, `REPAROS: -${fmt(loss)} CR`, '#ff8c1e', 1.6);
          const bd = this.enemies.find((x) => x.isBoss);
          const quem = bd ? ` pelo chefe ${BOSSES[bd.kind].name}` : '';
          this.push({
            type: 'toast',
            msg: `Nave destruída${quem}! Reparos de emergência: -${fmt(loss)} créditos (${Math.round(lossFrac * 100)}%)`,
            color: '#ff3b47',
          });
        }
      }
    }
  }

  // consome 1 carga do Escudo Anulador e anula o especial do chefe
  private deflect(fast: boolean) {
    this.ship.nullifier--;
    this.ship.deflectFx = 0.6;
    if (!fast) {
      this.burst(W / 2, SHIP_Y + 2, '#46d8ff', 12, true);
      this.burst(W / 2, SHIP_Y + 2, '#f2f7ff', 6);
      this.addText(W / 2, H - 84, 'ESPECIAL ANULADO!', '#46d8ff', 1.4);
      this.sfx.deflect();
    }
  }

  private killEnemy(e: Enemy) {
    const st = this.state;
    const d = this.derived();
    this.enemies = this.enemies.filter((x) => x !== e);
    const reward = this.enemyReward(st.wave) * (e.isBoss ? 15 : 1) * d.credMult;
    st.credits += reward;
    st.stats.totalCredits += reward;
    st.stats.kills++;
    this.catchSummary.credits += reward;
    this.catchSummary.kills++;
    if (e.isBoss) {
      st.stats.bossKills++;
      st.stats.bossKillsRun++;
      st.scraps += e.dropSC;
      st.bossHpLeft = 0; // chefe derrotado — o próximo vem com HP cheio
      this.shake = Math.max(this.shake, 5);
      this.burst(e.x, e.y, '#ff8c1e', 40, true);
      this.burst(e.x, e.y, '#ffd94a', 30, true);
      const bd = BOSSES[e.kind];
      this.addText(e.x, e.y, `+${fmt(e.dropSC)} SUCATA`, '#ffd94a', 1.6);
      this.sfx.boom(true);
      this.sfx.coin();
      this.push({ type: 'toast', msg: `Chefe ${bd.name} (${bd.title}) derrotado! +${fmt(e.dropSC)} de sucata`, color: '#ffd94a' });
    } else {
      this.burst(e.x, e.y, '#ff8c1e', 8);
      this.addText(e.x, e.y - 4, `+${fmt(reward)}`, '#ffd94a', 0.7);
      this.sfx.boom(false);
      this.sfx.coin();
    }
  }

  // --------------------------------------------------- snapshot para a UI
  snapshot() {
    const st = this.state;
    const d = this.derived();
    const now = Date.now();
    return {
      credits: st.credits,
      scraps: st.scraps,
      pilotName: st.pilotName,
      matter: st.stats.matterEarned,
      wave: st.wave,
      bestWave: st.stats.bestWave,
      dps: d.dps,
      hp: this.ship.hp,
      maxHp: d.maxHp,
      shield: this.ship.shield,
      maxShield: d.maxShield,
      dead: this.ship.dead,
      specialKind: st.special.kind,
      specialTier: st.special.tier,
      specialUnlockCost: this.specialUnlockCost(),
      specialReady: this.ship.specialCd <= 0 && !this.ship.dead,
      specialCdMax: d.specialCdMax,
      nullifier: this.ship.nullifier,
      nullifierMax: d.nullifierMax,
      upgradeLevels: { ...st.upg },
      upgradeCosts: Object.fromEntries(UPGRADES.map((u) => [u.id, this.upgCost(u.id)])) as Record<UpgradeId, number>,
      researchActive: st.researchActive.map((r) => ({ id: r.id, remain: Math.max(0, r.endsAt - now), dur: RESEARCHES.find((x) => x.id === r.id)!.dur })),
      researchDone: { ...st.researchDone },
      researchSlots: this.researchSlots(),
      scrapLevels: { ...st.scrapUpg },
      scrapCosts: Object.fromEntries(SCRAP_UPGRADES.map((u) => [u.id, this.scrapCost(u.id)])) as Record<ScrapId, number>,
      supplyNext: Math.max(0, SUPPLY_MS - (now - st.supply.lastAt)),
      supplyBuffs: { ...st.supply.buffs },
      prestigeGain: this.prestigeGain(),
      canPrestige: this.prestigeGain() > 0,
      prestigeWave: PRESTIGE_WAVE,
      stats: { ...st.stats },
      settings: { ...st.settings },
      bossActive: this.enemies.some((e) => e.isBoss),
      bossTimer: this.enemies.find((e) => e.isBoss)?.bossTimer ?? 0,
      bossName: (() => { const b = this.enemies.find((e) => e.isBoss); return b ? BOSSES[b.kind].name : null; })(),
      hullCurrent: st.hangar.current,
      hullName: HULLS[st.hangar.current]?.name ?? HULLS[0].name,
      hullOwned: [...st.hangar.owned],
      hullUnlocked: HULLS.map((h) => st.stats.bestWave >= h.wave),
      deaths: st.stats.deaths,
      deathPenaltyPct: Math.round(Math.max(0, 0.15 - 0.03 * st.scrapUpg.insurance) * 100),
    };
  }
}

export type Snapshot = ReturnType<Engine['snapshot']>;
