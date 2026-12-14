// Renderizador canvas 16-bit — resolução interna 320x180 (proporção SNES),
// escalada inteira para nitidez de pixel.
// Cenário de fundo: nebulosas à deriva, planetas passando e (raramente)
// um buraco negro cruzando o sistema.
import type { Engine, Beam } from './engine';
import { W, H, SHIP_Y, DRONE_Y, BOSSES } from './engine';
import {
  makeSprite, drawSprite, FLAME_A, FLAME_B, DRONE_MAP,
  ENEMY_SETS, BOSS_MAPS, HULL_MAPS, BULLET_PLAYER, ENEMY_BULLET_MAP,
  PLANET_MAPS, BLACKHOLE_MAP, BULLET_BIG, BULLET_MISSILE, TORPEDO_MAP,
  type Sprite,
} from './sprites';

export type Ctx = CanvasRenderingContext2D;

interface Star { x: number; y: number; v: number; c: string; tw: number }

// nebulosa: blob macio que deriva lentamente
interface Nebula { x: number; y: number; r: number; rgb: string; a: number; vy: number; vx: number }
// planeta: sprite que atravessa a tela de cima a baixo
interface PlanetPass { spr: Sprite; x: number; y: number; v: number; active: boolean; nextAt: number }
// buraco negro: cruza em diagonal, raramente
interface BlackHolePass { spr: Sprite; x: number; y: number; active: boolean; nextAt: number }

export class Renderer {
  private g: Ctx;
  private font: string;
  private hullS: Sprite[];
  private flameA: Sprite;
  private flameB: Sprite;
  private droneS: Sprite;
  private enemyS: Sprite[];
  private bossS: Sprite[];
  private pBulletS: Sprite;
  private eBulletS: Sprite;
  private bigBulletS: Sprite;
  private missileS: Sprite;
  private torpedoS: Sprite;
  private planetS: Sprite[];
  private bhS: Sprite;
  private stars: Star[] = [];
  private nebulae: Nebula[] = [];
  private planetPass: PlanetPass = { spr: null as unknown as Sprite, x: 0, y: 0, v: 0, active: false, nextAt: 8 };
  private bhPass: BlackHolePass = { spr: null as unknown as Sprite, x: 0, y: 0, active: false, nextAt: 70 };
  private t = 0;

  constructor(canvas: HTMLCanvasElement, font: string) {
    this.g = canvas.getContext('2d')!;
    this.font = font;
    canvas.width = W;
    canvas.height = H;
    this.g.imageSmoothingEnabled = false;
    this.hullS = HULL_MAPS.map(makeSprite);
    this.flameA = makeSprite(FLAME_A);
    this.flameB = makeSprite(FLAME_B);
    this.droneS = makeSprite(DRONE_MAP);
    this.enemyS = ENEMY_SETS.map(makeSprite);
    this.bossS = BOSS_MAPS.map(makeSprite);
    this.pBulletS = makeSprite(BULLET_PLAYER);
    this.eBulletS = makeSprite(ENEMY_BULLET_MAP);
    this.bigBulletS = makeSprite(BULLET_BIG);
    this.missileS = makeSprite(BULLET_MISSILE);
    this.torpedoS = makeSprite(TORPEDO_MAP);
    this.planetS = PLANET_MAPS.map(makeSprite);
    this.bhS = makeSprite(BLACKHOLE_MAP);

    const cols = ['#20263f', '#4a5a78', '#aab8d0'];
    for (let i = 0; i < 46; i++) {
      const layer = i % 3;
      this.stars.push({
        x: Math.random() * W, y: Math.random() * H,
        v: [8, 20, 42][layer], c: cols[layer], tw: Math.random() * Math.PI * 2,
      });
    }
    // 3 nebulosas com cores e direções variadas
    const hues = ['154,79,200', '70,150,214', '244,79,168'];
    for (let i = 0; i < 3; i++) {
      this.nebulae.push({
        x: Math.random() * W, y: Math.random() * H,
        r: 65 + Math.random() * 55,
        rgb: hues[i % hues.length],
        a: 0.1 + Math.random() * 0.06,
        vy: 1.2 + Math.random() * 1.4,
        vx: (Math.random() - 0.5) * 1.2,
      });
    }
    this.planetPass.spr = this.planetS[0];
    this.bhPass.spr = this.bhS;
  }

  private text(s: string, x: number, y: number, color: string, size = 8, align: 'left' | 'center' | 'right' = 'left') {
    const g = this.g;
    g.font = `${size}px ${this.font}, monospace`;
    g.textBaseline = 'top';
    const w = g.measureText(s).width;
    if (align === 'center') x -= w / 2;
    else if (align === 'right') x -= w;
    x = Math.round(x); y = Math.round(y);
    g.fillStyle = '#0d0f1a';
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) g.fillText(s, x + dx, y + dy);
    g.fillStyle = color;
    g.fillText(s, x, y);
  }

  private bar(x: number, y: number, w: number, h: number, frac: number, color: string) {
    const g = this.g;
    g.fillStyle = '#0d0f1a';
    g.fillRect(x - 1, y - 1, w + 2, h + 2);
    g.fillStyle = '#141830';
    g.fillRect(x, y, w, h);
    g.fillStyle = color;
    g.fillRect(x, y, Math.max(0, Math.round(w * Math.min(1, Math.max(0, frac)))), h);
    g.fillStyle = 'rgba(13,15,26,0.55)';
    for (let i = 1; i < 5; i++) g.fillRect(x + Math.round((w * i) / 5), y, 1, h);
  }

  // ---------------------------------------------------------------- fundo
  private drawBackground() {
    const g = this.g;
    g.fillStyle = '#05060e';
    g.fillRect(0, 0, W, H);

    // nebulosas à deriva (camada mais distante)
    for (const n of this.nebulae) {
      n.y += n.vy / 60;
      n.x += n.vx / 60;
      if (n.y - n.r > H) { n.y = -n.r; n.x = Math.random() * W; }
      if (n.x - n.r > W) n.x = -n.r;
      if (n.x + n.r < 0) n.x = W + n.r;
      const grad = g.createRadialGradient(n.x, n.y, 6, n.x, n.y, n.r);
      grad.addColorStop(0, `rgba(${n.rgb},${n.a})`);
      grad.addColorStop(1, `rgba(${n.rgb},0)`);
      g.fillStyle = grad;
      g.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
    }

    // buraco negro: passa raramente, em diagonal
    const bh = this.bhPass;
    if (!bh.active) {
      if (this.t >= bh.nextAt) {
        bh.active = true;
        bh.x = W + 40;
        bh.y = 10;
      }
    } else {
      bh.x -= 0.5;
      bh.y += 0.22;
      if (bh.x < -50) {
        bh.active = false;
        bh.nextAt = this.t + 120 + Math.random() * 140;
      } else {
        const s = 2;
        drawSprite(g, bh.spr, bh.x - (bh.spr.w * s) / 2, bh.y - (bh.spr.h * s) / 2, s);
        // estrelas sendo "puxadas" (lente gravitacional)
        g.globalAlpha = 0.5 + 0.3 * Math.sin(this.t * 6);
        g.fillStyle = '#fff6a8';
        const R = bh.spr.w * s * 0.75;
        for (let i = 0; i < 5; i++) {
          const a = this.t * 1.4 + (i / 5) * Math.PI * 2;
          g.fillRect(bh.x + Math.cos(a) * R, bh.y + Math.sin(a) * R * 0.35, 1, 1);
        }
        g.globalAlpha = 1;
      }
    }

    // planeta: um de cada vez atravessando lentamente
    const p = this.planetPass;
    if (!p.active) {
      if (this.t >= p.nextAt) {
        p.active = true;
        p.spr = this.planetS[Math.floor(Math.random() * this.planetS.length)];
        p.x = 24 + Math.random() * (W - 48);
        p.y = -p.spr.h * 2 - 4;
        p.v = 3.2 + Math.random() * 2.6;
      }
    } else {
      p.y += p.v / 60;
      if (p.y > H + 8) {
        p.active = false;
        p.nextAt = this.t + 22 + Math.random() * 45;
      } else {
        drawSprite(g, p.spr, p.x - p.spr.w, p.y - p.spr.h, 2);
      }
    }
  }

  // telegrafia do ataque especial: 1,6 s de aviso antes do disparo
  private drawTelegraph(eng: Engine) {
    const g = this.g;
    const boss = eng.enemies.find((e) => e.isBoss);
    if (!boss || boss.charge <= 0) return;
    const prog = 1 - boss.charge / 1.6;
    const blink = Math.floor(this.t * 12) % 2 === 0;

    if (boss.special === 'beam') {
      // faixa vertical onde o feixe vai cair
      const bw = 30;
      g.globalAlpha = 0.14 + 0.12 * prog + (blink ? 0.1 : 0);
      g.fillStyle = '#ff3b47';
      g.fillRect(boss.chargeX - bw / 2, boss.y + 8, bw, H - 30 - boss.y - 8);
      g.globalAlpha = 1;
      g.fillStyle = blink ? '#ff3b47' : '#ffd94a';
      g.fillRect(boss.chargeX - 1, boss.y + 8, 2, H - 30 - boss.y - 8);
    } else if (boss.special === 'mega') {
      // linha tracejada do chefe até a nave
      const sx = W / 2 + Math.sin(eng.now / 1000 * 0.9) * 6;
      g.strokeStyle = blink ? '#ff3b47' : '#99182a';
      g.lineWidth = 1;
      g.setLineDash([3, 4]);
      g.beginPath();
      g.moveTo(boss.x, boss.y + 12);
      g.lineTo(sx, SHIP_Y);
      g.stroke();
      g.setLineDash([]);
      // retículo na nave
      g.strokeStyle = '#ff3b47';
      g.strokeRect(sx - 10, SHIP_Y - 12, 20, 24);
    } else if (boss.special === 'radial') {
      // círculo expandindo ao redor do chefe
      const r = 10 + prog * 26;
      g.strokeStyle = blink ? '#ff3b47' : '#ff8c1e';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(boss.x, boss.y, r, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(boss.x, boss.y, r * 0.55, 0, Math.PI * 2);
      g.stroke();
    } else if (boss.special === 'missiles') {
      // marcadores dos mísseis ao redor do chefe
      for (let i = 0; i < 4; i++) {
        const mx = boss.x + Math.cos((i / 4) * Math.PI * 2) * 22;
        const my = boss.y + Math.sin((i / 4) * Math.PI * 2) * 16;
        g.strokeStyle = blink ? '#ff3b47' : '#ffd94a';
        g.strokeRect(mx - 2, my - 2, 5, 5);
      }
    }
    // barra de carga
    this.bar(Math.round(boss.x) - 20, Math.round(boss.y) + (boss.special === 'beam' ? 0 : 24) + 2, 40, 3, prog, '#ff3b47');
  }

  private drawBeams(beams: Beam[]) {
    const g = this.g;
    for (const bm of beams) {
      const fade = Math.min(1, bm.life * 4); // esmaece no fim
      const grow = Math.min(1, (bm.maxLife - bm.life) * 10); // abre rápido
      const wpx = bm.w * grow;
      const y0 = bm.y, hh = H - 30 - bm.y;
      if (hh <= 0) continue;
      const grad = g.createLinearGradient(bm.x - wpx / 2, 0, bm.x + wpx / 2, 0);
      grad.addColorStop(0, 'rgba(255,79,168,0)');
      grad.addColorStop(0.25, `rgba(255,79,168,${0.55 * fade})`);
      grad.addColorStop(0.5, `rgba(255,247,230,${0.9 * fade})`);
      grad.addColorStop(0.75, `rgba(255,79,168,${0.55 * fade})`);
      grad.addColorStop(1, 'rgba(255,79,168,0)');
      g.fillStyle = grad;
      g.fillRect(bm.x - wpx / 2, y0, wpx, hh);
      g.fillStyle = `rgba(255,255,255,${fade})`;
      g.fillRect(bm.x - 1, y0, 2, hh);
      // faíscas na base
      g.fillStyle = `rgba(255,217,74,${fade})`;
      for (let i = 0; i < 3; i++) {
        g.fillRect(bm.x - 4 + ((this.t * 40 + i * 13) % 8) | 0, y0 + 2, 2, 2);
      }
    }
  }

  draw(eng: Engine) {
    const g = this.g;
    const d = eng.derived();
    this.t += 1 / 60;
    const t = eng.now / 1000;

    this.drawBackground();

    // shake
    g.save();
    if (eng.shake > 0) {
      g.translate(Math.round((Math.random() - 0.5) * eng.shake * 2), Math.round((Math.random() - 0.5) * eng.shake * 2));
    }

    // estrelas
    for (const s of this.stars) {
      s.y += s.v / 60;
      if (s.y > H) { s.y = -2; s.x = Math.random() * W; }
      const a = 0.5 + 0.5 * Math.sin(this.t * 2 + s.tw);
      g.globalAlpha = 0.35 + 0.45 * a;
      g.fillStyle = s.c;
      g.fillRect(s.x | 0, s.y | 0, 1, 1);
    }
    g.globalAlpha = 1;

    // telegrafia dos ataques especiais (atrás dos inimigos)
    this.drawTelegraph(eng);

    // inimigos
    for (const e of eng.enemies) {
      const scale = e.isBoss ? 2 : 1;
      const spr = e.isBoss ? this.bossS[e.kind] : this.enemyS[e.kind];
      const bw = spr.w * scale, bh = spr.h * scale;
      const bx = Math.round(e.x - bw / 2), by = Math.round(e.y - bh / 2);
      drawSprite(g, spr, bx, by, scale);
      if (e.flash > 0) {
        // carregando especial pisca amarelo; dano pisca branco
        g.globalAlpha = e.isBoss && e.charge > 0 ? 0.35 : 0.7;
        g.fillStyle = e.isBoss && e.charge > 0 ? '#ffd94a' : '#ffffff';
        g.fillRect(bx, by, bw, bh);
        g.globalAlpha = 1;
      }
      if (e.isBoss) {
        // Escudo Anti-Especial: bolha hexagonal roxa ao redor do chefe,
        // sempre visível e pulsando quando absorve o ESPECIAL da nave
        const pulse = Math.max(0, e.shieldFx);
        g.globalAlpha = 0.22 + pulse * 0.65;
        g.strokeStyle = '#9a5cff';
        g.lineWidth = 1;
        const br = Math.max(bw, bh) * 0.78;
        for (const [rr, rot] of [[br, this.t * 0.5], [br * 0.66, -this.t * 0.7]] as const) {
          g.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = rot + (i / 6) * Math.PI * 2;
            const px = Math.round(e.x + Math.cos(a) * rr);
            const py = Math.round(e.y + Math.sin(a) * rr * 0.8);
            if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.closePath();
          g.stroke();
        }
        if (pulse > 0) {
          // hexágono de impacto que expande ao absorver
          g.globalAlpha = pulse;
          const rr2 = br * (1.05 + (0.5 - pulse) * 0.6);
          g.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            const px = Math.round(e.x + Math.cos(a) * rr2);
            const py = Math.round(e.y + Math.sin(a) * rr2 * 0.8);
            if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.closePath();
          g.stroke();
        }
        g.globalAlpha = 1;
      }
      if (!e.isBoss && e.hp < e.maxHp) {
        this.bar(Math.round(e.x - 7), Math.round(e.y - 12), 14, 2, e.hp / e.maxHp, '#ff3b47');
      }
    }

    // balas do jogador
    for (const b of eng.pBullets) {
      if (b.kind === 'torpedo') {
        // torpedo de fótons: bola incandescente + exaustão piscando
        drawSprite(g, this.torpedoS, b.x - 5, b.y - 5, 2);
        g.fillStyle = Math.floor(this.t * 24) % 2 === 0 ? '#fff6a8' : '#ff8c1e';
        g.fillRect((b.x | 0) - 1, (b.y | 0) + 5, 2, 3);
        g.globalAlpha = 0.35 + 0.25 * Math.sin(this.t * 18);
        g.strokeStyle = '#ffd94a';
        g.beginPath();
        g.arc(b.x | 0, b.y | 0, 8, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
      } else if (b.sp) {
        // tiros do ESPECIAL (rajada): traços dourados maiores
        const ang = Math.atan2(b.vy, b.vx) + Math.PI / 2;
        g.save();
        g.translate(b.x | 0, b.y | 0);
        g.rotate(ang);
        g.fillStyle = '#ffd94a';
        g.fillRect(-1, -3, 3, 5);
        g.fillStyle = '#ffffff';
        g.fillRect(0, -2, 1, 2);
        g.restore();
      } else if (b.drone) {
        g.fillStyle = '#52ff7d';
        g.fillRect((b.x | 0) - 1, (b.y | 0) - 1, 2, 2);
      } else {
        // laser rotacionado na direção do movimento
        const ang = Math.atan2(b.vy, b.vx) + Math.PI / 2;
        g.save();
        g.translate(b.x | 0, b.y | 0);
        g.rotate(ang);
        g.drawImage(this.pBulletS.cv, 0, 0, this.pBulletS.w, this.pBulletS.h, -1, -3, 2, 6);
        g.restore();
      }
    }
    // balas inimigas (comuns + especiais)
    for (const b of eng.eBullets) {
      if (b.kind === 'missile') {
        const ang = Math.atan2(b.vy, b.vx) - Math.PI / 2;
        g.save();
        g.translate(b.x | 0, b.y | 0);
        g.rotate(ang);
        g.drawImage(this.missileS.cv, 0, 0, this.missileS.w, this.missileS.h, -1.5 | 0, -3.5 | 0, 3, 7);
        g.restore();
        // rastro de exaustão
        g.fillStyle = Math.floor(this.t * 20) % 2 === 0 ? '#fff6a8' : '#ff8c1e';
        g.fillRect((b.x | 0) - 1, (b.y | 0) + 4, 1, 2);
      } else if (b.kind === 'big') {
        drawSprite(g, this.bigBulletS, b.x - 5, b.y - 5, 2);
      } else if (b.kind === 'mega') {
        drawSprite(g, this.bigBulletS, b.x - 7.5, b.y - 7.5, 3);
        g.globalAlpha = 0.35 + 0.25 * Math.sin(this.t * 14);
        g.strokeStyle = '#ff3b47';
        g.beginPath();
        g.arc(b.x | 0, b.y | 0, 11, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
      } else {
        g.drawImage(this.eBulletS.cv, (b.x | 0) - 1, (b.y | 0) - 1);
        g.fillStyle = '#ffb9b9';
        g.fillRect((b.x | 0), (b.y | 0), 1, 1);
      }
    }

    // feixes dos chefes
    this.drawBeams(eng.beams ?? []);

    // feixe varredor do ESPECIAL da nave (canhão de laser) — ciano
    for (const bm of eng.pBeams ?? []) {
      const fade = Math.min(1, bm.life * 3);
      const grow = Math.min(1, (bm.maxLife - bm.life) * 8);
      const wpx = bm.w * grow;
      const y1 = SHIP_Y - 4;
      const grad = g.createLinearGradient(bm.x - wpx / 2, 0, bm.x + wpx / 2, 0);
      grad.addColorStop(0, 'rgba(70,216,255,0)');
      grad.addColorStop(0.25, `rgba(70,216,255,${0.55 * fade})`);
      grad.addColorStop(0.5, `rgba(242,247,255,${0.95 * fade})`);
      grad.addColorStop(0.75, `rgba(70,216,255,${0.55 * fade})`);
      grad.addColorStop(1, 'rgba(70,216,255,0)');
      g.fillStyle = grad;
      g.fillRect(bm.x - wpx / 2, 16, wpx, y1 - 16);
      g.fillStyle = `rgba(255,255,255,${fade})`;
      g.fillRect(bm.x - 1, 16, 2, y1 - 16);
      // faíscas subindo dentro do feixe
      g.fillStyle = `rgba(159,232,255,${fade})`;
      for (let i = 0; i < 4; i++) {
        const sy = 22 + ((this.t * 140 + i * 37) % (y1 - 34));
        g.fillRect((bm.x | 0) - 5 + ((this.t * 60 + i * 13) % 10) | 0, sy | 0, 2, 2);
      }
    }

    // nave (casco selecionado no hangar) + drones
    const cur = Math.min(this.hullS.length - 1, Math.max(0, eng.state.hangar.current));
    const shipS = this.hullS[cur];
    const sx = W / 2 + Math.sin(t * 0.9) * 6;
    const sy = SHIP_Y;
    if (!eng.ship.dead) {
      if (eng.ship.invuln <= 0 || Math.floor(this.t * 12) % 2 === 0) {
        drawSprite(g, shipS, sx - shipS.w / 2, sy - shipS.h / 2);
      }
      const fl = Math.floor(this.t * 10) % 2 === 0 ? this.flameA : this.flameB;
      drawSprite(g, fl, sx - 1, sy + shipS.h / 2 - 2);
      // Escudo Anulador: pulsos de energia ao redor da nave
      if (eng.ship.deflectFx > 0) {
        const k = 1 - eng.ship.deflectFx / 0.6;
        g.globalAlpha = Math.max(0, eng.ship.deflectFx / 0.6);
        g.strokeStyle = '#46d8ff';
        g.lineWidth = 1;
        for (const r of [12 + k * 8, 17 + k * 13]) {
          g.beginPath();
          g.arc(sx, sy, r, 0, Math.PI * 2);
          g.stroke();
        }
        g.globalAlpha = 1;
      }
      const n = d.droneCount;
      for (let i = 0; i < n; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const rank = Math.floor(i / 2);
        const dx = W / 2 + side * (14 + rank * 24) + Math.sin(t * 2 + i) * 3;
        drawSprite(g, this.droneS, dx - this.droneS.w / 2, DRONE_Y - this.droneS.h / 2);
      }
    } else {
      this.text(`REPARANDO... ${Math.ceil(eng.ship.respawnCd)}s`, W / 2, H - 62, '#ff8c1e', 8, 'center');
      if (eng.lastDeathLoss > 0) {
        this.text(`REPAROS: -${Math.floor(eng.lastDeathLoss)} CR`, W / 2, H - 51, '#ff3b47', 8, 'center');
      }
    }

    // partículas
    for (const p of eng.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.ring) {
        g.strokeStyle = p.color;
        g.globalAlpha = a;
        g.lineWidth = 1;
        g.beginPath();
        g.arc(p.x | 0, p.y | 0, Math.max(1, (1 - a) * p.size), 0, Math.PI * 2);
        g.stroke();
      } else {
        g.globalAlpha = a;
        g.fillStyle = p.color;
        g.fillRect(p.x | 0, p.y | 0, p.size, p.size);
      }
    }
    g.globalAlpha = 1;

    // números de dano / recompensas flutuantes
    for (const tx of eng.texts) {
      g.globalAlpha = Math.min(1, tx.life * 2.2);
      this.text(tx.text, tx.x, tx.y, tx.color, 8, 'center');
    }
    g.globalAlpha = 1;

    g.restore(); // fim do shake

    // ---------------- UI sobreposta (sem shake) ----------------
    const boss = eng.enemies.find((e) => e.isBoss);
    if (boss) {
      const bd = BOSSES[boss.kind];
      this.text(`ONDA ${eng.state.wave}`, 6, 5, '#46d8ff', 8);
      this.text(bd.name.toUpperCase(), W / 2, 4, '#ff3b47', 8, 'center');
      this.text(`${Math.max(0, boss.bossTimer).toFixed(0)}s`, W - 8, 5, '#ffd94a', 8, 'right');
      this.bar(8, 14, W - 16, 6, boss.hp / boss.maxHp, '#ff3b47');
      if (boss.charge > 0 && Math.floor(this.t * 8) % 2 === 0) {
        this.text('!! ATAQUE ESPECIAL !!', W / 2, 24, '#ff3b47', 8, 'center');
      }
    } else {
      this.text(`ONDA ${eng.state.wave}`, W - 8, 5, '#46d8ff', 8, 'right');
    }

    // barras de status da nave
    this.text('CASCO', 6, H - 27, '#52ff7d', 8);
    this.bar(6, H - 17, 70, 5, eng.ship.dead ? 0 : eng.ship.hp / d.maxHp, '#52ff7d');
    this.text('ESCUDO', 84, H - 27, '#46d8ff', 8);
    this.bar(84, H - 17, 70, 5, eng.ship.dead ? 0 : eng.ship.shield / Math.max(1, d.maxShield), '#46d8ff');
    // Escudo Anulador: cargas que anulam o especial do chefe
    if (d.nullifierMax > 0) {
      this.text('ANULADOR', 156, H - 27, '#46d8ff', 8);
      for (let i = 0; i < d.nullifierMax; i++) {
        this.bar(156 + i * 13, H - 17, 11, 5, i < eng.ship.nullifier ? 1 : 0.12, '#46d8ff');
      }
    }
    // barra do ESPECIAL (ex-RAJADA): ataque especial da nave
    const spReady = eng.ship.specialCd <= 0 && !eng.ship.dead;
    this.text('ESPECIAL', 230, H - 27, spReady ? (Math.floor(this.t * 2) % 2 === 0 ? '#ffd94a' : '#6b5a1a') : '#4a5a78', 8);
    this.bar(230, H - 17, 54, 5, spReady ? 1 : 1 - eng.ship.specialCd / Math.max(0.01, d.specialCdMax), '#ffd94a');

    // banner de onda / chefe
    if (eng.banner) {
      g.globalAlpha = Math.min(1, eng.banner.t * 1.6);
      const bounce = Math.sin(Math.max(0, 2.4 - eng.banner.t) * Math.PI) * 5;
      this.text(eng.banner.text, W / 2, 58 + bounce, eng.banner.danger ? '#ff3b47' : '#f2f7ff', 8, 'center');
      g.globalAlpha = 1;
    }
  }
}
