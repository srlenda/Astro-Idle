// Sprites pixel-art desenhados à mão, estilo 16-bit (SNES).
// Cada sprite é uma matriz de strings; cada caractere mapeia uma cor da paleta.
import type { Ctx } from './render';

export const PAL: Record<string, string> = {
  W: '#f2f7ff', // branco
  w: '#aab8d0', // cinza claro
  C: '#46d8ff', // ciano
  c: '#1e7aa8', // ciano escuro
  B: '#3d6bff', // azul
  M: '#ff4fa8', // magenta
  m: '#9c2670', // magenta escuro
  R: '#ff3b47', // vermelho
  r: '#99182a', // vermelho escuro
  Y: '#ffd94a', // amarelo
  O: '#ff8c1e', // laranja
  G: '#52ff7d', // verde
  g: '#1e9a4a', // verde escuro
  P: '#9a5cff', // roxo
  p: '#5a2ea8', // roxo escuro
  K: '#0d0f1a', // quase preto
  k: '#2a3050', // cinza-azulado
  D: '#4a5a78', // cinza médio
  F: '#fff6a8', // chama clara
};

export type Sprite = { w: number; h: number; cv: HTMLCanvasElement };

export function makeSprite(rows: string[]): Sprite {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const g = cv.getContext('2d')!;
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const col = PAL[ch];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  }
  return { w, h, cv };
}

export function drawSprite(g: Ctx, s: Sprite, x: number, y: number, scale = 1) {
  if (scale === 1) {
    g.drawImage(s.cv, x | 0, y | 0);
  } else {
    g.imageSmoothingEnabled = false;
    g.drawImage(s.cv, 0, 0, s.w, s.h, x | 0, y | 0, s.w * scale, s.h * scale);
  }
}

// ---------------------------------------------------------------------------
// NAVE DO JOGADOR (13 x 13) — caça estelar ciano
export const SHIP_MAP: string[] = [
  '......C......',
  '......W......',
  '.....cWc.....',
  '.....cWc.....',
  '....cCWCc....',
  '....cCWCc....',
  '...cCCWCCc...',
  '..cCWWWCCc...',
  '.cCWwKKKwWCc.',
  'cCCWWKKKWWCCc',
  'cC.WwKKKwW.Cc',
  'c..WW.C.WW..c',
  '....C...C....',
];

// Chama do motor (2 quadros de animação, 3 x 3)
export const FLAME_A: string[] = ['.Y.', 'YOY', '.O.'];
export const FLAME_B: string[] = ['F.Y', 'YOF', 'O.Y'];

// Drones de escolta (5 x 5)
export const DRONE_MAP: string[] = [
  '..C..',
  '.CWC.',
  'CWgWC',
  '.CwC.',
  '..O..',
];

// ---------------------------------------------------------------------------
// INIMIGOS (11 largura máx.)
export const SAUCER: string[] = [
  '...WWWWW...',
  '..WCCCCCW..',
  '.WCCWKWCCW.',
  'WWWCCCCCWWW',
  'WCkWCCCWkCW',
  'Wk.WWCWW.kW',
  '...M...M...',
];

export const POD: string[] = [
  '...GGGGG...',
  '..GGGGGGG..',
  '.GgWKGKWgG.',
  '.GGgKKKgGG.',
  'GGgGGGGGgGG',
  'GGgGGGGGgGG',
  '.g.GG.GG.g.',
];

export const CRAB: string[] = [
  'R...R.R...R',
  '.R.RRRRR.R.',
  '..RRwWwRR..',
  '.rRWWWWWwR.',
  'rRRWYKYWRRr',
  'rRWWWWWWWwr',
  '.R.W.W.W.R.',
];

export const INTERCEPTOR: string[] = [
  'P...p...p..P',
  'PP..P...PP..',
  '.PPPPPPPPP..',
  '..PWwKWwP...',
  '..PWwKWwP...',
  '.PPPPPPPPP..',
  '..P..P..P...',
];

export const ORB: string[] = [
  '...MMMMM...',
  '..MmMMMmM..',
  '.MmMWKWmM..',
  '.MmWWWWWmM.',
  '.MmMWKWmM..',
  '..MmMMMmM..',
  '...MMMMM...',
];

export const SPIKE: string[] = [
  'Y....Y....Y',
  '.Y..YYY..Y.',
  '..YYyYyYY..',
  '.YYyWKWyYY.',
  'YYYyWWWyYYY',
  'YyY.WWW.YyY',
  '.Y..W.W..Y.',
];

export const ENEMY_SETS: string[][] = [SAUCER, POD, CRAB, INTERCEPTOR, ORB, SPIKE];

// ---------------------------------------------------------------------------
// CHEFES (desenhados em escala 2x)
export const BOSS_MOTHERSHIP: string[] = [
  '......WWWWWWWWWW......',
  '....WWCCCCCCCCCCWW....',
  '...WCCCWWWWWWWWCCcW...',
  '..WCCWWCCCCCCCCWWcCW..',
  '.WCCWCCkkkkkkkkCCWcCW.',
  'WCWWCCkWYWWYWWYkCCWWCW',
  'WCWCCkkkWkkkkWkkkCCWCW',
  'WCWCkCkkkkkkkkkkkCkWCW',
  'WWCCCkkkkKKKKkkkkCCCWW',
  'WCCkkkkkkKKKKkkkkkkCCW',
  'WCkkRRkkkkKKkkkkRRkkCW',
  'WCkkRRkkkkkkkkkkRRkkCW',
  'WCCkkkkkkkkkkkkkkkkCCW',
  '.WCCkkkkkkkkkkkkkkCCW.',
  '..WCCCkkkkkkkkkkCCCW..',
  '...WWCCCkkkkkkCCCWW...',
  '.....WWWCCCCCCWWW.....',
  '......W.W.W.W.W.......',
];

export const BOSS_SKULL: string[] = [
  '.....WWWWWWWWWWW......',
  '...WWWWWWWWWWWWWWW....',
  '..WWWwwwwwwwwwwwWWW...',
  '.WWwWWWWWWWWWWWWWwWW..',
  '.WwWWWWWWWWWWWWWWwWW..',
  'WWwWWrrrrWWWrrrrWWwWW.',
  'WWwWrRRRRrWrRRRRrWwWWW',
  'WWwWrRRRRrWrRRRRrWwWWW',
  'WWwWWrrrrWWWrrrrWWwWWW',
  '.WwWWWWwWWWWWwWWWwWWW.',
  '.WwwWWWWWWWWWWWWWwWW..',
  '..WwWWWWWWWWWWWWwWW...',
  '...WWwWWWWWWWWwWWW....',
  '....WWWWwWWwWWWWW.....',
  '.....WWWWWWWWWW......',
  '......W.W.W.W.W......',
];

export const BOSS_DREADNOUGHT: string[] = [
  '....DkkkkkkkkkkkkkkD..',
  '..DkkkkkkkkkkkkkkkkkD.',
  '.DkkWWWWWWWWWWWWkkkkD.',
  'DkkWCCWCCWCCWCCWWkkkkD',
  'DkkkkkkkkkkkkkkkkkkkkkD',
  'DkWWWWWWWWWWWWWWWWkkkD',
  'DkWCCWCCWCCWCCWCCWWkkD',
  'DkkkkkkkkkkkkkkkkkkkkkD',
  'DkWCCCCCCCCCCCCCCCWkkD',
  'DkkWCCWCCWCCWCCWCCkkkD',
  '.DkkkkkkkkkkkkkkkkkkD.',
  '..DDkkDDkkDDkkDDkkDD..',
  '....R..R..R..R..R.....',
];

// --- Novos chefes (3-9): a ordem segue BOSSES no engine.ts ---

// 3: SOLARION — Devorador de Sóis (sol furioso com mordida)
export const BOSS_SOLARION: string[] = [
  '......YYYYYYYYY.......',
  '....YYOOOOOOOOOYY.....',
  '...YOOOOOOOOOOOOOY....',
  '..YOOOOOOOOOOOOOOOY...',
  '.YOOYYYYYYYYYYYYYOOY..',
  '.YOOrRrOOOOOOOOOrROY..',
  'YOOrRRrOOOOOOOOrRRrOY.',
  'YOOrRRrOOOOOOOOrRRrOY.',
  'YOOOYrYOOOOOOOOOYrYOOY',
  'YOOOOOOOOOOOOOOOOOOOY.',
  '.YOOOOOOOROOOOROOOOY..',
  '..YOOOOOORRRRRROOOY...',
  '...YOOOOOOOOOOOOOY....',
  '.....YYOOOYYOOOY......',
  '.......Y..Y..Y........',
];

// 4: ARACNYS — Aranha Cósmica
export const BOSS_ARACNYS: string[] = [
  'P....p.......p....P..',
  '.P...p.PPPPP.p...P...',
  '..P.pPPPPPPPPPp.P....',
  '...pPPPPPPPPPPPp.....',
  '...PPPpWWWWWpPPP.....',
  '...PPpWRRWRRWpPP.....',
  '...PPpWRKWKRWpPP.....',
  '...PPPpWWWWWpPPP.....',
  '...pPPPPPPPPPPp......',
  '..pPP.PPP.PPP.PPp....',
  '.pP.p..p...p..p.Pp...',
  '.p......p.p......p...',
];

// 5: NYXARION — Olho do Vazio
export const BOSS_NYXARION: string[] = [
  '..M....M....M....M...',
  '...M.MMMMMMMMMM.M....',
  '..MMMMMMMMMMMMMMM....',
  '.MMMmmMMMMMMMmmMMM...',
  '.MMmmWWWWWWWWWmmMM...',
  'MMmmWWRRWWWRRWWmmMM..',
  'MMmWWRKKKWKKKRWmMM...',
  'MMmWWRKKKKKKKRWmMM...',
  'MMmmWWRKKKKRRWWmmMM..',
  '.MMmmWWRRRWWWWmmMM...',
  '.MMMmmWWWWWWWmmMMM...',
  '..MMMMMMMMMMMMMM.....',
  '...M.M..M..M.M.......',
  '..M...M....M...M.....',
];

// 6: KRILLOWATT — Caranguejo Nebular
export const BOSS_KRILLOWATT: string[] = [
  '.Y....Y.......Y....Y.',
  '.RY..RRY.....YRR..YR.',
  '..RRYRRRRRRRRRRYRR...',
  '...RRRRRRRRRRRRRR....',
  '..RRRRWWWWWWWRRRR....',
  '..RRRWWrWrWrWWWRRR...',
  '..RRRWWWWWWWWWRRR...',
  '..RRRRWYWWWYWWRRRR...',
  '...RRRRWWWWWWRRRR....',
  '....RRRRRRRRRRR......',
  '....R.RR.RR.RR.R.....',
  '...R.R..R...R..R.R...',
];

// 7: OUROBOROS — Serpente Quântica
export const BOSS_OUROBOROS: string[] = [
  '.....GGGGGGGGGG......',
  '....GGGGGGGGGGGG.....',
  '...GGgGGGGGGGGgGG....',
  '...GGgYYGGGGYYgGG....',
  '..GGgggggggggggGG....',
  '..GGggKKKKKKKggGG....',
  '..GGggKWKWKWKggGG....',
  '..GGggKKKKKKKggGG....',
  '...GGgggggggggGG.....',
  '...GGGGGGGGGGGGG.....',
  '....GGGGGGGGGGG......',
  '.....GG.GG.GG.G......',
  '......G..G..G........',
];

// 8: BASTION — Fortaleza Blindada
export const BOSS_BASTION: string[] = [
  '......DDDDDDDD.......',
  '....DDkkkkkkkkDD.....',
  '...DkkkkkkkkkkkkD....',
  '..DkWCCWCCWCCWCCkD...',
  '..DkkkkkkkkkkkkkkD...',
  '.DkWWWWWKYKWWWWWkD...',
  '.DkWWWWWKYKWWWWWkD...',
  '.DkkkkkkkkkkkkkkkD...',
  '.DkWCCWCCWCCWCCWkD...',
  '..DkkRRkkRRRkkRRkD...',
  '...D..D...D...D.D....',
];

// 9: SINGULARIS — Buraco Negro Vivo
export const BOSS_SINGULARIS: string[] = [
  '.....pPPPPPPPPPPp.....',
  '...PPFFOOOOOOFFPP.....',
  '..PPFOOOOOOOOOOFPP....',
  '..PFOOOOOOOOOOOOFP....',
  '.PFOOOppppppppOOOFP...',
  '.PFOOppKKKKKKppOOFp...',
  'PFOopKKKKKKKKKKpoOFP..',
  'PFOpKKKKWWKKKKKpOFP...',
  'PFOpKKKKKKKKWKKpOFP...',
  'PFOopKKKKKKKKKKpoOFP..',
  '.PFOOppKKKKKKppOOFp...',
  '.PFOOOppppppppOOOFP...',
  '..PFOOOOOOOOOOOOFp....',
  '..PPFOOOOOOOOOFFPP....',
  '...PPFFOOOOOOFFPP.....',
  '.....pPPPPPPPPPPp.....',
];

// Ordem = BOSSES no engine.ts:
// 0 Vesparum · 1 Ossarion · 2 Dreadnought · 3 Solarion · 4 Aracnys
// 5 Nyxarion · 6 Krillowatt · 7 Ouroboros · 8 Bastion · 9 Singularis
export const BOSS_MAPS: string[][] = [
  BOSS_MOTHERSHIP, BOSS_SKULL, BOSS_DREADNOUGHT,
  BOSS_SOLARION, BOSS_ARACNYS, BOSS_NYXARION,
  BOSS_KRILLOWATT, BOSS_OUROBOROS, BOSS_BASTION, BOSS_SINGULARIS,
];

// ---------------------------------------------------------------------------
// CASCOS DE NAVE (Hangar) — a ordem segue HULLS no engine.ts.
// 0: CT-9 Andarilho (nave inicial, ciano)
export const HULL_FALCAO: string[] = [
  '......R......',
  '......W......',
  '.....rWr.....',
  '.....rOr.....',
  '....rOWOr....',
  '....rOWOr....',
  '...rOOOOOr...',
  '..rOOwKwOOr..',
  '.rOOwKKKwOOr.',
  '.rOwwKKKwwOr.',
  'rOO.WKKKW.OOr',
  'rO.WW.K.WW.Or',
  '....O...O....',
];

// 2: BL-7 Sentinela (corveta azul com emissor de escudo)
export const HULL_SENTINELA: string[] = [
  '.....BBB.....',
  '.....CWC.....',
  '....CCWCC....',
  '....CCWCC....',
  '...CCWWWCC...',
  '...CcCWCcCC..',
  '..CCcCWCcCC..',
  '..CCcCWCcCC..',
  '.CCcCCWCCcCC.',
  'BCcCCCkCCCcCB',
  'BcCCWkkkWCCcB',
  'Bc.CWwkwWC.cB',
  'B..WW.C.WW..B',
  '....B...B....',
];

// 3: DG-4 Titã (fragata pesada verde)
export const HULL_TITAN: string[] = [
  '.......G.......',
  '......GWG......',
  '......gWg......',
  '.....gGWGg.....',
  '.....gGWGg.....',
  '....gGGWGGg....',
  '....gGGWGGg....',
  '...gGGgWgGGg...',
  '..gGGggWggGGg..',
  '.gGGgWKKKWgGGg.',
  'gGGgWwKKKwWgGGg',
  'gG.WW.G.G.WW.Gg',
  '....G..G..G....',
];

// 4: KR-8 Vingador (cruzador magenta)
export const HULL_VINGADOR: string[] = [
  '......M......',
  '......W......',
  '.....mWm.....',
  '.....mYm.....',
  '....mMYMm....',
  '....mMYMm....',
  '...mMMYMMm...',
  '..mMMWYWMMm..',
  '.mMWWYYYWWmM.',
  'mMWWYYKKYWWmM',
  'mM.WY.K.YW.Mm',
  'm..WW.M.WW..m',
  '....M...M....',
];

// 5: QX-0 Eclipse (nave-capital roxo/dourada)
export const HULL_ECLIPSE: string[] = [
  '.......P.......',
  '......PYP......',
  '......pWp......',
  '.....pPWPp.....',
  '....pPPWPPp....',
  '....pPPWPPp....',
  '...pPPPWPPPp...',
  '...pPPPWPPPp...',
  '..pPPppWppPPp..',
  '.pPPpWYYYWpPPp.',
  'pPPpWWYYYWWpPPp',
  'pP.WW.Y.Y.WW.Pp',
  'p..WW.P.P.WW..p',
  '....P..P..P....',
];

export const HULL_MAPS: string[][] = [
  SHIP_MAP, HULL_FALCAO, HULL_SENTINELA, HULL_TITAN, HULL_VINGADOR, HULL_ECLIPSE,
];

// ---------------------------------------------------------------------------
// CENÁRIO DE FUNDO — planetas, buraco negro
export const PLANET_TERRA: string[] = [
  '....CCCCCC....',
  '..CCCCCCCCCC..',
  '.CCGGGCCCCCCc.',
  '.CGGGGCCCCCCcc',
  'CCGGGGCCCCCCCc',
  'CCcGGGCCCCCCcCc',
  'CCcCCCCCGGCCCCc',
  'CCcCCcCGGGCCcCc',
  'CCCcCCGGGCCCCcc',
  'CCCccCCCGGCCCcc',
  '.CcCcCCCCCCccC.',
  '.CccCcCCCCccC..',
  '..ccCCCCCCcc...',
  '....cccccc.....',
];

export const PLANET_MARTE: string[] = [
  '....RRRRRR....',
  '..RRRRRRRRRR..',
  '.RRRRrRRRRRRr.',
  '.RRrRRRRRRrRRr',
  'RRRrRRRrRRRRRr',
  'RrRRRRRRrRRrRRr',
  'RrRrRRKRRRRRrRr',
  'RRRrRRRrRRRRrRr',
  'RRRrRRRRRRKKrRr',
  'RrRrRRrRRRRRrRr',
  '.RRrRRRRRrRRr..',
  '.RrRRrRRRRRRr..',
  '..rRRRRRrRRr...',
  '....rrrrrr.....',
];

export const PLANET_GELO: string[] = [
  '..WWWWWWWWWW..',
  '.WPppPPPPpppW.',
  'WpPPPPPPPPPPpW',
  'WPPpPPPPPPPpPW',
  'PPpPPPPPPPPpPP',
  'PpPPPPppPPPppP',
  'PpPPPPPPPPPPPp',
  'PpPPPpPPPpPPPp',
  'WpPPPPPPPPPpPW',
  'WPPpPPPPPpPPPW',
  '.WPppppppppPW.',
  '..WWWWWWWWWW..',
];

export const PLANET_GIGANTE: string[] = [
  '......BBBBBB......',
  '....BBBBBBBBBB....',
  '...BBbBBbBBBBbB...',
  '...kkkkkkkkkkkkk..',
  '..BBBbBBBBBBbBBB..',
  '..BBBbBBbBBBbBBB..',
  '..BBBbBBBBBbBBBB..',
  '..BBBbBBBbBBbBBB..',
  '..BBBBbBBBBbBBBB..',
  '...kkkkkkkkkkkk...',
  '...BBbBBBBBBbBB...',
  '....BBBBBBBBBB....',
  '......BBBBBB......',
];

export const PLANET_LUA: string[] = [
  '....DDDDDD....',
  '..DDDDDDDDDD..',
  '.DDkDDDDDDDDk.',
  '.DDDDDkDDDDDDk',
  'DDkDDDDDDDDDDD',
  'DDDDDkDDDkDDDD',
  'DDDDDDDDDDDDDD',
  'DDkDDkDDDDkDDD',
  'DDDDDDDDkDDDDD',
  'DDDkDDDDDDDDDD',
  '.DDDDDDkDDDDk.',
  '.DkDDDDDDDDk..',
  '..DDDDDDDDD...',
  '....kkkkkk....',
];

export const PLANET_MAPS: string[][] = [
  PLANET_TERRA, PLANET_MARTE, PLANET_GELO, PLANET_GIGANTE, PLANET_LUA,
];

export const BLACKHOLE_MAP: string[] = [
  '......FFFF......',
  '....FFOOOOFF....',
  '...FOOOOOOOF....',
  '..FOOOOOOOOOF...',
  '..FOOoppppOOF...',
  '.FOOopKKKKpOOF..',
  '.FOopKKKKKKpOF..',
  '.FOpKKKKKKKKpF..',
  '.FOopKKKKKKpOF..',
  '.FOOopKKKKpOOF..',
  '..FOOoppppOOF...',
  '..FOOOOOOOOOF...',
  '...FOOOOOOOF....',
  '....FFOOOOFF....',
  '......FFFF......',
];

// ---------------------------------------------------------------------------
// BALAS ESPECIAIS
// Orbe grande (rajadas radiais e mega-canhão)
export const BULLET_BIG: string[] = [
  '.RRR.',
  'ROOOR',
  'ROYOR',
  'ROOOR',
  '.RRR.',
];

// Míssil teleguiado (apontado para cima; rotacionado no render)
export const BULLET_MISSILE: string[] = [
  '.R.',
  'RrR',
  'RkR',
  'RkR',
  'r.r',
  'F.F',
  '.F.',
];

// Bala do jogador (2 x 5)
export const BULLET_PLAYER: string[] = ['C', 'W', 'W', 'C', 'c'];

// Torpedo de Fótons (ESPECIAL da nave — homenagem a Star Trek) 5x5:
// bola incandescente branco-amarela com núcleo quente e exaustão
export const TORPEDO_MAP: string[] = [
  '..F..',
  '.FYF.',
  'FWYWF',
  '.FOF.',
  '..O..',
];

// Balas inimigas — orbe pulsante 3 x 3 (desenhada via círculo no render)
export const ENEMY_BULLET_MAP: string[] = ['.R.', 'RrR', '.r.'];
