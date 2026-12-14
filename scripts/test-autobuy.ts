// Teste da COMPRA AUTOMÁTICA de melhorias (Oficial de Suprimentos):
// prioridades (mais barata / dano primeiro / defesa primeiro), fallback,
// compras ao longo do tempo (simulação) e compras no retorno offline
// (catch-up), além do ESPECIAL automático.
// Executar: bun scripts/test-autobuy.ts
import { Engine, SAVE_KEY, AUTO_PRIORITY_LABELS, UPGRADES, type AutoPriority } from '../src/game/engine';
// ---- mock mínimo de navegador ----------------------------------------------
const store = new Map<string, string>();
(globalThis as unknown as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, String(v)); },
  removeItem: (k: string) => { store.delete(k); },
};

const fail = (msg: string): never => {
  console.error(`FALHO: ${msg}`);
  throw new Error('abort');
};
const totalLevels = (e: Engine) =>
  UPGRADES.reduce((n, u) => n + e.state.upg[u.id], 0);

// helper p/ chamar o método privado autoBuyOnce sem quebrar o encapsulamento
type Priv = { autoBuyOnce: () => boolean };
const buyOnce = (e: Engine) => (e as unknown as Priv).autoBuyOnce();

const freshEngine = (): Engine => {
  store.clear();
  return new Engine();
};

// ---- 1) prioridade PADRÃO (mais barata): compra a melhoria mais barata ----
{
  const e = freshEngine();
  e.state.credits = 50;
  if (!buyOnce(e)) fail('autoBuyOnce devia comprar com 50 créditos');
  if (e.state.upg.damage !== 1) fail(`mais barata: esperava Canhão de Íons (12), comprou outra coisa`);
  if (Math.abs(e.state.credits - 38) > 0.01) fail(`mais barata: créditos errados (${e.state.credits}, esperava 38)`);
  console.error('OK: prioridade padrão compra a mais barata (Canhão de Íons, 12 CR)');
}

// ---- 2) DANO PRIMEIRO: prefere ataque mesmo com defesa mais barata --------
{
  const e = freshEngine();
  e.setAutoPriority('damage');
  // mais barato do ataque: Canhão de Íons nv.4 = 32 CR; casco (defesa) = 20 CR
  e.state.upg.damage = 3;
  e.state.upg.fireRate = 1;        // 37 CR
  e.state.credits = 32;             // dá para o dano (32), NÃO para o casco... 
  if (!buyOnce(e)) fail('dano primeiro: devia comprar módulo de ataque');
  // ...e mesmo o casco (20) sendo mais barato, o ataque tem prioridade
  if (e.state.upg.damage !== 4) fail(`dano primeiro: esperava dano nv.4, ficou nv.${e.state.upg.damage}`);
  if (e.state.upg.hull !== 0) fail('dano primeiro: não devia ter comprado casco');
  console.error('OK: dano primeiro compra ataque (32 CR) mesmo com casco mais barato (20 CR)');
}

// ---- 3) DEFESA PRIMEIRO: prefere sobrevivência mesmo com dano mais barato -
{
  const e = freshEngine();
  e.setAutoPriority('defense');
  e.state.upg.damage = 3;            // dano nv.4 = 32 CR (mais barato do ataque)
  e.state.credits = 32;             // casco nv.1 = 20 CR cabe na defesa
  if (!buyOnce(e)) fail('defesa primeiro: devia comprar módulo de defesa');
  if (e.state.upg.hull !== 1) fail(`defesa primeiro: esperava casco nv.1, ficou nv.${e.state.upg.hull}`);
  if (e.state.upg.damage !== 3) fail('defesa primeiro: não devia ter comprado dano');
  console.error('OK: defesa primeiro compra casco (20 CR) mesmo com dano custando menos (32 CR)');
}

// ---- 4) fallback: nada da fila prioritária cabe? compra a mais barata -----
{
  const e = freshEngine();
  e.setAutoPriority('defense');
  e.state.upg.hull = 1;              // próxima defesa: casco 26
  e.state.credits = 15;              // não paga 26, mas paga Canhão de Íons (12)
  if (!buyOnce(e)) fail('fallback: devia comprar a mais barata geral');
  if (e.state.upg.damage !== 1) fail(`fallback: esperava Canhão de Íons (12), comprou outra coisa`);
  console.error('OK: sem defesa acessível, o dinheiro continua rendendo (fallback geral)');
}

// ---- 5) salvage (economia) fica fora das filas prioritárias ---------------
{
  const e = freshEngine();
  e.setAutoPriority('damage');
  // trava tudo de ataque e defesa em níveis caros / no máximo
  const atMax: Record<string, number> = { fireRate: 60, multishot: 7, crit: 35, specialCd: 22, drones: 12, nullifier: 3 };
  for (const [k, v] of Object.entries(atMax)) (e.state.upg as unknown as Record<string, number>)[k] = v;
  e.state.upg.damage = 30;
  e.state.upg.specialDmg = 30;
  e.state.upg.droneDmg = 30;
  e.state.upg.hull = 30;
  e.state.upg.shield = 30;
  e.state.upg.regen = 30;
  e.state.credits = 50;              // só a Sucata de Valor (45) cabe
  if (!buyOnce(e)) fail('salvage: devia comprar pelo fallback');
  if (e.state.upg.salvage !== 1) fail(`salvage: esperava Sucata de Valor, comprou outra coisa`);
  console.error('OK: economia (Sucata de Valor) entra só no fallback geral');
}

// ---- 6) compras automáticas ao longo do tempo (simulação em tempo real) ---
{
  const e = freshEngine();
  e.state.credits = 1000;
  const before = totalLevels(e);
  e.simulate(12, false);              // 12 s de jogo: ~4 ciclos de compra (2,5 s)
  const bought = totalLevels(e) - before;
  console.error(`OK: em 12 s de simulação a nave comprou ${bought} níveis sozinha`);
  if (bought < 3) fail(`compras automáticas não aconteceram no tempo (só ${bought})`);
}

// ---- 7) ESPECIAL automático quando a barra enche --------------------------
{
  const eOn = freshEngine();
  eOn.simulate(2, false);            // inimigos surgem logo no 1º passo
  if (eOn.ship.specialCd <= 0) fail('ESPECIAL automático não disparou');
  const eOff = freshEngine();
  eOff.state.settings.autoSpecial = false;
  eOff.simulate(2, false);
  if (eOff.ship.specialCd > 0) fail('ESPECIAL disparou mesmo com a opção desligada');
  console.error(`OK: ESPECIAL automático dispara sozinho (recarga ${eOn.ship.specialCd.toFixed(1)}s) e pode ser desligado`);
}

// ---- 8) retorno OFFLINE de 30 min: compras aconteceram durante a ausência -
{
  // 8a) com a compra automática LIGADA (mais barata): dano primeiro a crescer
  const base = freshEngine();
  base.state.credits = 100;
  const saved = JSON.parse(JSON.stringify(base.state));
  saved.lastSeen = Date.now() - 30 * 60 * 1000; // ausente por 30 min
  store.set(SAVE_KEY, JSON.stringify(saved));
  const eBack = new Engine();         // construtor processa a ausência
  const lv = { dmg: eBack.state.upg.damage, hull: eBack.state.upg.hull };
  console.error(`OK: voltando após 30 min (mais barata): dano nv.${lv.dmg}, casco nv.${lv.hull}, ${Math.round(eBack.state.credits)} CR sobrando`);
  if (lv.dmg < 2) fail(`offline: esperava >= 2 níveis de dano (mais barata), veio ${lv.dmg}`);
  if (totalLevels(eBack) < 6) fail('offline: pouquíssimas compras automáticas no retorno');

  // 8b) DEFESA PRIMEIRO no retorno offline: casco cresce na frente
  const base2 = freshEngine();
  base2.state.credits = 100;
  base2.setAutoPriority('defense');
  const saved2 = JSON.parse(JSON.stringify(base2.state));
  saved2.lastSeen = Date.now() - 30 * 60 * 1000;
  store.set(SAVE_KEY, JSON.stringify(saved2));
  const eBack2 = new Engine();
  console.error(`OK: voltando após 30 min (defesa primeiro): casco nv.${eBack2.state.upg.hull}, dano nv.${eBack2.state.upg.damage}`);
  if (eBack2.state.upg.hull < 2) fail(`offline/defesa: esperava >= 2 níveis de casco, veio ${eBack2.state.upg.hull}`);

  // 8c) compra automática DESLIGADA: nada é comprado na ausência
  const base3 = freshEngine();
  base3.state.credits = 500;
  base3.state.settings.autoBuy = false;
  const saved3 = JSON.parse(JSON.stringify(base3.state));
  saved3.lastSeen = Date.now() - 30 * 60 * 1000;
  store.set(SAVE_KEY, JSON.stringify(saved3));
  const eBack3 = new Engine();
  if (totalLevels(eBack3) > 0) fail('offline: comprou com a compra automática desligada');
  if (eBack3.state.credits < 500) fail('offline: créditos sumiram com autoBuy desligado');
  console.error(`OK: com a compra automática desligada, os ${Math.round(eBack3.state.credits)} CR ficam guardados`);
}

// ---- 9) save antigo (sem autoPriority) migra para 'cheapest' --------------
{
  const base = freshEngine();
  const saved = JSON.parse(JSON.stringify(base.state));
  delete saved.settings.autoPriority; // save do jeito antigo
  saved.lastSeen = Date.now();
  store.set(SAVE_KEY, JSON.stringify(saved));
  const eOld = new Engine();
  if (eOld.state.settings.autoPriority !== 'cheapest') fail('migração: save antigo deveria virar "cheapest"');
  console.error('OK: save antigo migra para a prioridade padrão (mais barata)');
}

// ---- 10) rótulos exportados batem com as 3 prioridades -------------------
{
  const keys = Object.keys(AUTO_PRIORITY_LABELS) as AutoPriority[];
  if (keys.length !== 3) fail('esperava exatamente 3 prioridades');
  if (AUTO_PRIORITY_LABELS.cheapest !== 'Mais barata' || AUTO_PRIORITY_LABELS.damage !== 'Dano primeiro'
    || AUTO_PRIORITY_LABELS.defense !== 'Defesa primeiro') fail('rótulos de prioridade errados');
  console.error('OK: rótulos das prioridades: Mais barata / Dano primeiro / Defesa primeiro');
}

store.clear();
console.error('OK: compra automática valida — prioridades, fallback, tempo real, offline e ESPECIAL automático');
