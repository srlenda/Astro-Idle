'use client';

// ASTRO IDLE — shell React: canvas do jogo + painel de upgrades.
// O jogo roda no Engine (fora do React); aqui só espelhamos o estado (5 Hz).
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import {
  Engine, W, H, UPGRADES, RESEARCHES, SCRAP_UPGRADES, PRESTIGE_WAVE, HULLS,
  SHIP_SPECIALS, SPECIAL_SCRAP_COSTS, BOSS_ANTI_SPECIAL, AUTO_PRIORITY_LABELS,
  type Snapshot, type OfflineReport, type UpgradeId, type AutoPriority,
} from '@/game/engine';
import { Renderer } from '@/game/render';
import { PiPController } from '@/game/pip';
import { fmt, fmtClock, fmtDuration } from '@/game/format';
import { makeSprite, HULL_MAPS } from '@/game/sprites';

type Tab = 'upg' | 'res' | 'shop' | 'hangar' | 'jump' | 'cfg';
type Toast = { id: number; msg: string; color?: string };
type Confirm = 'prestige' | 'reset' | null;

const TABS: { id: Tab; label: string }[] = [
  { id: 'upg', label: 'Melhorias' },
  { id: 'res', label: 'Pesquisa' },
  { id: 'shop', label: 'Oficina' },
  { id: 'hangar', label: 'Hangar' },
  { id: 'jump', label: 'Salto' },
  { id: 'cfg', label: 'Config' },
];

let toastId = 0;

// ===========================================================================
// Componente externo: ciclo de vida do motor, toasts, relatórios e modais
// ===========================================================================
export default function Game() {
  const [eng, setEng] = useState<Engine | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [report, setReport] = useState<OfflineReport | null>(null);
  const [nameDraft, setNameDraft] = useState('');

  useEffect(() => {
    const e = new Engine();
    (window as unknown as { __astro?: Engine }).__astro = e;
    setEng(e);

    const pushToast = (msg: string, color?: string) => {
      const id = ++toastId;
      setToasts((t) => [...t.slice(-3), { id, msg, color }]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
    };

    // rede de segurança: 1 tick/s mantém o jogo avançando com aba minimizada
    const safety = setInterval(() => e.tick(Date.now()), 1000);
    // espelho do estado para a UI (5 Hz)
    const ui = setInterval(() => {
      setSnap(e.snapshot());
      if (e.offlineReport) {
        setReport(e.offlineReport);
        e.offlineReport = null;
      }
      for (const ev of e.events.splice(0)) {
        if (ev.type === 'toast') pushToast(ev.msg, ev.color);
      }
    }, 200);
    const save = setInterval(() => e.save(), 5000);

    const onVis = () => {
      if (document.visibilityState === 'visible') e.tick(Date.now());
      e.save();
    };
    const onAudio = () => { e.sfx.init(); e.music.init(); };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', onVis);
    window.addEventListener('pointerdown', onAudio);

    return () => {
      clearInterval(safety);
      clearInterval(ui);
      clearInterval(save);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', onVis);
      window.removeEventListener('pointerdown', onAudio);
      e.save();
    };
  }, []);

  if (!eng || !snap) {
    return (
      <div className="h-screen flex items-center justify-center pixel text-sm c-cyan blink">
        INICIALIZANDO SISTEMAS DA NAVE...
      </div>
    );
  }

  return (
    <>
      <GameView eng={eng} snap={snap} />
      {/* toasts */}
      <div className="fixed bottom-3 left-3 z-50 space-y-2">
        {toasts.map((t) => (
          <div key={t.id} className="toast" style={t.color ? { borderColor: t.color } : undefined}>
            <span style={{ color: t.color ?? '#dfe6ff' }}>{t.msg}</span>
          </div>
        ))}
      </div>
      {/* relatório de patrulha (progresso enquanto minimizado/fechado) */}
      {report && (
        <div className="modal-overlay" onClick={() => setReport(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="pixel text-[13px] c-gold mb-3">RELATÓRIO DE PATRULHA</div>
            {snap.pilotName && snap.pilotName !== 'Piloto' && (
              <div className="c-cyan text-[15px] -mt-2 mb-3">Bem-vindo de volta, {snap.pilotName}!</div>
            )}
            <div className="space-y-1 mb-4">
              <div>Tempo ausente: <span className="c-cyan">{fmtDuration(report.ms)}</span></div>
              <div>O piloto automático rendeu:</div>
              <div>· <span className="c-gold">{fmt(report.credits)} créditos</span></div>
              <div>· <span className="c-gold">{fmt(report.kills)} inimigos destruídos</span></div>
              {report.supplies > 0 && (
                <div>· <span className="c-magenta">{report.supplies} suprimento(s) recebido(s)</span></div>
              )}
              {report.researches.length > 0 && (
                <div>
                  · <span className="c-green">Pesquisa(s) concluída(s): {report.researches.join(', ')}</span>
                </div>
              )}
            </div>
            <button className="pbtn gold w-full" onClick={() => setReport(null)}>CONTINUAR PATRULHA</button>
          </div>
        </div>
      )}

      {/* registro de piloto — primeiro acesso: escolha o nome do comandante */}
      {snap.pilotName === '' && !report && (
        <div className="modal-overlay">
          <div className="modal-card">
            <div className="pixel text-[13px] c-cyan mb-3">REGISTRO DE PILOTO</div>
            <div className="c-dim mb-4 text-[17px]">
              Identifique-se para assumir o comando da patrulha espacial.
              O nome aparece no HUD e nos relatórios — dá para trocar depois
              na aba <span className="c-cyan">CONFIG</span>.
            </div>
            <input
              className="pinput"
              maxLength={14}
              autoFocus
              placeholder="ex.: Ana, Capitão Rex..."
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') eng.setPilotName(nameDraft); }}
            />
            <button className="pbtn gold w-full mt-3" onClick={() => eng.setPilotName(nameDraft)}>
              ASSUMIR COMANDO
            </button>
            <div className="c-dim text-[14px] mt-2 text-center">
              Deixe vazio para pilotar como “Piloto”.
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ===========================================================================
// Componente interno: canvas + painel (montado só quando o motor existe)
// ===========================================================================
function GameView({ eng, snap }: { eng: Engine; snap: Snapshot }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const pipRef = useRef<PiPController | null>(null);
  const [tab, setTab] = useState<Tab>('upg');
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [buyMax, setBuyMax] = useState(false);
  const [exportCode, setExportCode] = useState('');
  const [importText, setImportText] = useState('');
  const [importMsg, setImportMsg] = useState('');
  const [pipOpen, setPipOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  // renderer + loop de desenho (60 fps quando visível; pausado minimizado é ok,
  // pois o tick externo de 1 Hz + timestamps mantêm a lógica correndo)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const font = getComputedStyle(document.body).getPropertyValue('--font-pixel').trim() || 'monospace';
    const renderer = new Renderer(canvas, font);
    rendererRef.current = renderer;
    let raf = 0;
    const loop = () => {
      // com o quadro PIP aberto, o loop da janelinha cuida do jogo
      // (o motor é movido por timestamps, então um único loop basta)
      if (!pipRef.current?.isOpen()) {
        eng.tick(Date.now());
        renderer.draw(eng);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [eng]);

  // escala inteira do canvas (nitidez de pixel)
  useEffect(() => {
    const resize = () => {
      const wrap = wrapRef.current;
      const cv = canvasRef.current;
      if (!wrap || !cv) return;
      const s = Math.max(1, Math.min(Math.floor(wrap.clientWidth / W), Math.floor(wrap.clientHeight / H)));
      cv.style.width = `${W * s}px`;
      cv.style.height = `${H * s}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    if (wrapRef.current) ro.observe(wrapRef.current);
    window.addEventListener('resize', resize);
    return () => { ro.disconnect(); window.removeEventListener('resize', resize); };
  }, []);

  const buy = useCallback((id: UpgradeId) => { eng.buyUpgrade(id, buyMax); }, [eng, buyMax]);
  const onCanvasClick = useCallback(() => { eng.sfx.init(); eng.fireSpecial(); }, [eng]);

  // atalho de teclado: ESPAÇO ou E lança o ESPECIAL da nave; M liga/desliga a música
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tgt = ev.target as HTMLElement | null;
      if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.isContentEditable)) return;
      if (ev.code === 'KeyM') {
        ev.preventDefault();
        eng.toggleSetting('music');
        return;
      }
      if (ev.code !== 'Space' && ev.code !== 'KeyE') return;
      ev.preventDefault();
      eng.sfx.init();
      eng.fireSpecial();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [eng]);

  // painel OPÇÕES E MELHORIAS da janela PiP: o piloto controla tudo manualmente
  // sem voltar à aba principal — mesmo com ela minimizada. Reconstruído a cada
  // clique (compra vale na hora) e periodicamente pela própria janela (créditos
  // sobem, a compra automática muda níveis/custos).
  const pipPanelRebuild = useRef<(root: HTMLDivElement) => void>(() => {});
  const buildPipPanel = useCallback((root: HTMLDivElement) => {
    const s = eng.snapshot();
    const act = (fn: () => void) => () => {
      eng.sfx.init();
      fn();
      pipPanelRebuild.current(root); // reflete a escolha na hora
    };
    root.innerHTML = '';

    const section = (title: string, color: string) => {
      const sec = document.createElement('div');
      sec.className = 'pipSection';
      const t = document.createElement('div');
      t.className = 'pipSectionTitle';
      t.style.color = color;
      t.textContent = title;
      sec.appendChild(t);
      root.appendChild(sec);
      return sec;
    };
    const btn = (text: string, cls: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = cls;
      b.textContent = text;
      b.addEventListener('click', fn);
      return b;
    };
    const row = (sec: HTMLDivElement, label: string, control: HTMLElement, hint?: string) => {
      const r = document.createElement('div');
      r.className = 'pipRow';
      if (hint) r.title = hint;
      const l = document.createElement('span');
      l.className = 'lab';
      l.textContent = label;
      r.appendChild(l);
      r.appendChild(control);
      sec.appendChild(r);
    };
    const seg = () => {
      const d = document.createElement('div');
      d.className = 'pipSeg';
      return d;
    };

    // estado da patrulha
    const top = section('CONTROLE MANUAL', '#ffd94a');
    const crRow = document.createElement('div');
    crRow.className = 'pipRow';
    const crLab = document.createElement('span');
    crLab.textContent = 'CRÉDITOS';
    const crVal = document.createElement('span');
    crVal.className = 'pipCredits';
    crVal.textContent = fmt(s.credits);
    crRow.appendChild(crLab);
    crRow.appendChild(crVal);
    top.appendChild(crRow);
    const hint = document.createElement('div');
    hint.className = 'pipHint';
    hint.textContent = 'A PATRULHA CONTINUA RODANDO POR BAIXO — AS COMPRAS AQUI VALEM NA HORA.';
    top.appendChild(hint);

    // opções
    const opt = section('OPÇÕES', '#46d8ff');
    const toggleRow = (label: string, val: boolean, fn: () => void, hint?: string) =>
      row(opt, label, btn(val ? 'LIGADO' : 'DESLIGADO', `pipBtn${val ? ' on' : ''}`, fn), hint);
    toggleRow('MÚSICA ESPACIAL', s.settings.music, act(() => eng.toggleSetting('music')), 'Trilha procedural; começa no primeiro clique');
    toggleRow('EFEITOS SONOROS', s.settings.sfx, act(() => { eng.toggleSetting('sfx'); eng.sfx.init(); }));
    toggleRow('ESPECIAL AUTOMÁTICO', s.settings.autoSpecial, act(() => eng.toggleSetting('autoSpecial')), 'Solta o ESPECIAL sozinho assim que a barra encher');
    toggleRow('COMPRA AUTOMÁTICA', s.settings.autoBuy, act(() => eng.toggleSetting('autoBuy')), 'A nave compra melhorias sozinha a cada 2,5 s');
    const prSeg = seg();
    for (const p of Object.keys(AUTO_PRIORITY_LABELS) as AutoPriority[]) {
      const on = s.settings.autoPriority === p;
      prSeg.appendChild(btn(AUTO_PRIORITY_LABELS[p].toUpperCase(), `pipBtn${on ? ' on' : ''}`, act(() => eng.setAutoPriority(p))));
    }
    row(opt, 'PRIORIDADE DE COMPRA', prSeg, 'O que a compra automática prioriza: mais barata, dano ou defesa');
    toggleRow('PATRULHA OFFLINE', s.settings.patrolOffline, act(() => eng.toggleSetting('patrolOffline')), 'LIGADA: a nave patrulha mesmo com o jogo fechado; DESLIGADA: progresso só com a página aberta');
    toggleRow('SCANLINES CRT', s.settings.scanlines, act(() => eng.toggleSetting('scanlines')));
    toggleRow('NÚMEROS DE DANO', s.settings.dmgNums, act(() => eng.toggleSetting('dmgNums')));

    // especial equipado (trancados aparecem com o custo em sucata)
    const sp = section('ESPECIAL EQUIPADO', '#ff8c1e');
    const spSeg = seg();
    for (const [i, sd] of SHIP_SPECIALS.entries()) {
      const unlocked = i <= s.specialTier;
      const cost = i >= 1 ? SPECIAL_SCRAP_COSTS[i - 1] : 0;
      const on = s.specialKind === sd.kind;
      const b = btn(
        unlocked ? sd.name.toUpperCase() : `${sd.name.toUpperCase()} · ${cost} SC`,
        `pipBtn${on ? ' on' : ''}`,
        unlocked ? act(() => eng.selectSpecial(sd.kind)) : () => {},
      );
      if (!unlocked) {
        b.disabled = true;
        b.title = `Trancado — desbloqueie na aba Melhorias por ${cost} de sucata`;
      }
      spSeg.appendChild(b);
    }
    row(sp, 'TIPO', spSeg, 'Troca livre — os armamentos trancados são abertos com sucata de chefes na aba Melhorias');

    // compra manual de melhorias
    const upg = section('MELHORIAS — COMPRA MANUAL', '#52ff7d');
    for (const u of UPGRADES) {
      const lvl = s.upgradeLevels[u.id];
      const cost = s.upgradeCosts[u.id];
      const maxed = lvl >= u.max;
      const afford = s.credits >= cost;
      const b = btn(
        maxed ? 'MÁXIMO' : `${fmt(cost)} CR`,
        'pipBtn buy',
        act(() => eng.buyUpgrade(u.id)),
      );
      if (maxed || !afford) b.disabled = true;
      row(upg, `${u.name} NV.${lvl}${u.max < 999 ? `/${u.max}` : ''}`, b, u.desc);
    }
  }, [eng]);
  // o ref de reconstrução sempre aponta para o builder mais recente
  useEffect(() => { pipPanelRebuild.current = buildPipPanel; }, [buildPipPanel]);

  // janela flutuante Picture-in-Picture: o jogo continua lá, sempre visível
  const togglePip = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    eng.sfx.init();
    if (!pipRef.current) pipRef.current = new PiPController();
    const res = await pipRef.current.open({
      canvas,
      title: 'ASTRO IDLE — Patrulha Espacial',
      onFrame: () => {
        eng.tick(Date.now());
        rendererRef.current?.draw(eng);
      },
      onFire: () => { eng.sfx.init(); eng.fireSpecial(); },
      onStatus: (btn, info) => {
        const def = SHIP_SPECIALS.find((s) => s.kind === eng.state.special.kind)!;
        const ready = eng.ship.specialCd <= 0 && !eng.ship.dead;
        btn.disabled = !ready;
        btn.className = ready ? 'ready' : '';
        btn.textContent = ready
          ? `ESPECIAL PRONTO: ${def.name.toUpperCase()}`
          : `RECARREGANDO... ${Math.max(0, eng.ship.specialCd).toFixed(1)}s`;
        info.textContent = `ONDA ${eng.state.wave}`;
      },
      onRenderPanel: buildPipPanel,
      onOpen: () => setPipOpen(true),
      onClose: () => setPipOpen(false),
    });
    if (!res.ok && res.msg) {
      eng.events.push({ type: 'toast', msg: res.msg, color: '#ff8c1e' });
    }
  }, [eng, buildPipPanel]);

  // encerra o quadro flutuante se o painel for desmontado
  useEffect(() => () => pipRef.current?.close(), []);

  // previews em pixel-art dos cascos (gerados uma vez)
  const hullPreviews = useMemo(
    () => HULL_MAPS.map((m) => makeSprite(m).cv.toDataURL()),
    [],
  );

  const resActive = new Set(snap.researchActive.map((r) => r.id));

  return (
    <div className="h-screen flex flex-col">
      {/* ------------------------------- HUD ------------------------------- */}
      <header className="pframe-inset m-2 mb-0 px-3 py-2 flex flex-wrap items-center gap-x-5 gap-y-1 shrink-0">
        <span className="pixel text-[13px] title-glow">ASTRO IDLE</span>
        <span className="text-[15px] c-dim hidden sm:inline">patrulha espacial 16-bit</span>
        <span className="pixel text-[10px] c-cyan">ONDA {snap.wave}</span>
        <span className="pixel text-[10px] c-green">DPS {fmt(snap.dps)}</span>
        <span className="pixel text-[10px] c-gold" title="Créditos">CR {fmt(snap.credits)}</span>
        <span className="pixel text-[10px] c-orange" title="Sucata (drop de chefes)">SC {fmt(snap.scraps)}</span>
        <span className="pixel text-[10px] c-purple" title="Matéria Escura (Saltos Quânticos)">MT {fmt(snap.matter)}</span>
        <span className="pixel text-[10px] c-dim" title="Casco equipado no Hangar">NAVE {snap.hullName}</span>
        {snap.pilotName !== '' && snap.pilotName !== 'Piloto' && (
          <span className="pixel text-[10px] c-magenta" title="Piloto registrado — troque o nome na aba CONFIG">PILOTO {snap.pilotName}</span>
        )}
        <button
          className={`pbtn small ml-auto ${snap.settings.music ? 'gold' : ''}`}
          title="Música ambiente espacial — liga/desliga (tecla M). Começa no primeiro clique na página"
          onClick={() => eng.toggleSetting('music')}
        >
          {snap.settings.music ? '♪ ON' : '♪ OFF'}
        </button>
        <button
          className={`pbtn small ${pipOpen ? 'gold' : ''}`}
          title="Janela flutuante (Picture-in-Picture): a patrulha continua visível e jogável num quadro sempre no topo — dá até para minimizar a aba"
          onClick={togglePip}
        >
          {pipOpen ? 'PIP ABERTO' : 'PIP'}
        </button>
      </header>

      <main className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2 p-2">
        {/* --------------------------- jogo --------------------------- */}
        <section ref={wrapRef} className="pframe-inset flex-1 min-h-[240px] flex items-center justify-center overflow-hidden relative">
          <div className="relative">
            <canvas ref={canvasRef} className="game block" onClick={onCanvasClick} />
            {snap.settings.scanlines && <div className="scanlines" />}
            <div className="crt-vignette" />
          </div>
        </section>

        {/* --------------------------- painel --------------------------- */}
        <aside className="pframe lg:w-[410px] w-full min-h-0 flex flex-col">
          <div className="ptabs px-2 pt-2 border-b-2 border-[#1a2044]">
            {TABS.map((t) => (
              <button key={t.id} className={`ptab ${tab === t.id ? 'active' : ''}`} onClick={() => setTab(t.id)}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto pscroll p-2 space-y-2 text-[17px]">
            {/* =========================== MELHORIAS =========================== */}
            {tab === 'upg' && (
              <>
                {/* escolha do ESPECIAL da nave */}
                <div className="pcard maxed">
                  <div className="pixel text-[9px] c-gold mb-1">ESPECIAL DA NAVE</div>
                  <div className="c-dim text-[15px]">
                    Quando a barra de <span className="c-gold">ESPECIAL</span> encher,
                    clique na tela do jogo ou aperte{' '}
                    <span className="c-cyan">ESPAÇO</span> para lançar o ataque equipado.
                    A <span className="c-gold">Rajada de Tiros</span> já vem instalada —
                    os demais armamentos são desbloqueados em sequência com{' '}
                    <span className="c-orange">sucata de chefes</span>:
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    {SHIP_SPECIALS.map((s, i) => {
                      const cur = snap.specialKind === s.kind;
                      const unlocked = i <= snap.specialTier;
                      const cost = i >= 1 ? SPECIAL_SCRAP_COSTS[i - 1] : 0;
                      const afford = snap.scraps >= cost;
                      return (
                        <button
                          key={s.kind}
                          className={`pbtn small ${cur ? 'gold' : ''}`}
                          style={cur ? { borderColor: '#ffd94a', background: '#1a1f4a' } : !unlocked ? { opacity: 0.75 } : undefined}
                          title={unlocked
                            ? 'Equipar este ESPECIAL'
                            : afford
                              ? `Desbloquear com ${cost} de sucata de chefes`
                              : `Trancado: precisa de ${cost} de sucata (tem ${Math.floor(snap.scraps)})`}
                          onClick={() => (unlocked ? eng.selectSpecial(s.kind) : eng.buySpecialUnlock(s.kind))}
                        >
                          {cur ? '> ' : ''}{s.name.toUpperCase()}
                          {!unlocked && (
                            <span className={afford ? 'c-gold' : 'c-dim'}> · {cost} SC</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <div className="text-[15px] mt-2">
                    {(() => {
                      const s = SHIP_SPECIALS.find((x) => x.kind === snap.specialKind)!;
                      return (
                        <>
                          <span className="c-cyan">{s.desc}</span>
                          {s.tag && <span className="c-dim text-[14px]"> ({s.tag})</span>}
                        </>
                      );
                    })()}
                  </div>
                  <div className="c-dim text-[14px] mt-2">
                    <span className="c-purple">Chefes</span> carregam um{' '}
                    <span className="c-purple">Escudo Anti-Especial</span>: o ESPECIAL causa
                    apenas {Math.round((1 - BOSS_ANTI_SPECIAL) * 100)}% de dano contra eles
                    (tiros normais e drones não são afetados).
                  </div>
                </div>

                <div className="flex items-center justify-between px-1">
                  <span className="c-dim">Instale módulos com créditos:</span>
                  <button
                    className={`pbtn small ${buyMax ? 'gold' : ''}`}
                    onClick={() => setBuyMax(!buyMax)}
                    title="Comprar vários níveis de uma vez"
                  >
                    COMPRA {buyMax ? 'MÁX' : 'x1'}
                  </button>
                </div>
                {UPGRADES.map((u) => {
                  const lvl = snap.upgradeLevels[u.id];
                  const cost = snap.upgradeCosts[u.id];
                  const afford = snap.credits >= cost;
                  const maxed = lvl >= u.max;
                  return (
                    <div key={u.id} className={`pcard ${afford ? 'afford' : ''} ${maxed ? 'maxed' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="pixel text-[10px] c-cyan">{u.name}</span>
                          <span className="c-dim"> nv.{lvl}{u.max < 999 ? `/${u.max}` : ''}</span>
                        </div>
                        <button
                          className="pbtn small gold"
                          disabled={!afford || maxed}
                          onClick={() => buy(u.id)}
                        >
                          {maxed ? 'MÁXIMO' : `${fmt(cost)} CR`}
                        </button>
                      </div>
                      <div className="c-dim text-[15px]">{u.desc}</div>
                      <div className="text-[16px]">{eng.upgDisplay(u.id)}</div>
                    </div>
                  );
                })}
              </>
            )}

            {/* =========================== PESQUISA =========================== */}
            {tab === 'res' && (
              <>
                <div className="pcard">
                  <div className="pixel text-[9px] c-magenta mb-1">SUPRIMENTO AUTOMÁTICO</div>
                  <div className="c-dim text-[15px]">
                    A cada 15 minutos reais, a estação envia uma melhoria gratuita —
                    entregue até com o jogo minimizado.
                  </div>
                  <div className="mt-1">
                    Próximo em: <span className="c-gold">{fmtClock(snap.supplyNext / 1000)}</span>
                  </div>
                  <div className="text-[15px] c-dim">
                    Bônus acumulados: +{snap.supplyBuffs.dmg * 2}% dano, +{snap.supplyBuffs.creds * 2}% créditos,
                    +{snap.supplyBuffs.rate}% cadência, +{snap.supplyBuffs.hp * 3}% casco, +{snap.supplyBuffs.shield * 2}% escudo
                  </div>
                </div>

                <div className="flex items-center justify-between px-1">
                  <span className="c-dim">Pesquisas (tempo real):</span>
                  <span className="pixel text-[9px] c-green">SLOTS {snap.researchActive.length}/{snap.researchSlots}</span>
                </div>

                {RESEARCHES.map((r) => {
                  const done = snap.researchDone[r.id];
                  const active = snap.researchActive.find((a) => a.id === r.id);
                  const freeSlot = snap.researchActive.length < snap.researchSlots;
                  return (
                    <div key={r.id} className={`pcard ${active ? 'active-research' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="pixel text-[10px] c-green">{r.name}</span>
                          <span className="c-dim"> nv.{done}</span>
                        </div>
                        {active ? (
                          <span className="pixel text-[9px] c-cyan">{fmtClock(active.remain / 1000)}</span>
                        ) : (
                          <button
                            className="pbtn small green"
                            disabled={!freeSlot}
                            onClick={() => eng.startResearch(r.id)}
                          >
                            INICIAR {Math.round(r.dur / 60)}m
                          </button>
                        )}
                      </div>
                      <div className="c-dim text-[15px]">{r.desc}</div>
                      {active && (
                        <div className="pbar-wrap mt-1">
                          <div className="pbar-fill green" style={{ width: `${(1 - active.remain / (active.dur * 1000)) * 100}%` }} />
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="c-dim text-[14px] px-1">
                  Dica: as pesquisas continuam avançando com a página minimizada ou fechada
                  (o tempo é baseado no relógio, não no jogo).
                </div>
              </>
            )}

            {/* =========================== OFICINA =========================== */}
            {tab === 'shop' && (
              <>
                <div className="pcard">
                  <div className="pixel text-[9px] c-orange mb-1">SUCATA DE CHEFES</div>
                  <div className="c-dim text-[15px]">
                    Chefes (a cada 5 ondas) dropam sucata. Aqui você instala
                    melhorias <span className="c-gold">permanentes</span> — elas sobrevivem ao Salto Quântico.
                  </div>
                </div>
                {SCRAP_UPGRADES.map((s) => {
                  const lvl = snap.scrapLevels[s.id];
                  const cost = snap.scrapCosts[s.id];
                  const maxed = lvl >= s.max;
                  return (
                    <div key={s.id} className={`pcard ${maxed ? 'maxed' : ''}`}>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="pixel text-[10px] c-orange">{s.name}</span>
                          <span className="c-dim"> nv.{lvl}{s.max < 999 ? `/${s.max}` : ''}</span>
                        </div>
                        <button
                          className="pbtn small gold"
                          disabled={maxed || snap.scraps < cost}
                          onClick={() => eng.buyScrap(s.id)}
                        >
                          {maxed ? 'MÁXIMO' : `${fmt(cost)} SC`}
                        </button>
                      </div>
                      <div className="c-dim text-[15px]">{s.desc}</div>
                    </div>
                  );
                })}
              </>
            )}

            {/* =========================== HANGAR =========================== */}
            {tab === 'hangar' && (
              <>
                <div className="pcard">
                  <div className="pixel text-[9px] c-cyan mb-1">CASCOS DA NAVE</div>
                  <div className="c-dim text-[15px]">
                    Novos cascos são <span className="c-gold">desbloqueados com o progresso</span> (melhor onda
                    alcançada) e comprados com créditos — e mostram o desenvolvimento da sua nave.
                    Cada casco comprado <span className="c-cyan">sobrevive ao Salto Quântico</span>.
                    Equipar um casco restaura casco e escudo por completo.
                  </div>
                </div>
                {HULLS.map((h, i) => {
                  const owned = snap.hullOwned.includes(h.id);
                  const unlocked = snap.hullUnlocked[i];
                  const current = snap.hullCurrent === h.id;
                  return (
                    <div key={h.id} className={`pcard ${current ? 'maxed' : ''} ${!current && owned ? 'afford' : ''}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={hullPreviews[i]}
                            alt={h.name}
                            width={52}
                            height={52}
                            className="shrink-0 bg-[#05060e] border-2 border-[#1a2044]"
                            style={{ imageRendering: 'pixelated' }}
                          />
                          <div className="min-w-0">
                            <span className="pixel text-[10px] c-cyan">{h.name}</span>
                            <span className="c-dim text-[14px]"> {h.cls}</span>
                            {current && <span className="pixel text-[9px] c-gold"> · EQUIPADA</span>}
                            <div className="c-dim text-[15px]">{h.desc}</div>
                            <div className="text-[14px] c-dim">
                              {h.id === 0 ? 'Casco padrão' : `Desbloqueia na onda ${h.wave}`}
                            </div>
                          </div>
                        </div>
                        <div className="shrink-0">
                          {current ? (
                            <button className="pbtn small" disabled>EM USO</button>
                          ) : owned ? (
                            <button className="pbtn small green" onClick={() => { eng.selectHull(h.id); }}>EQUIPAR</button>
                          ) : unlocked ? (
                            <button
                              className="pbtn small gold"
                              disabled={snap.credits < h.cost}
                              onClick={() => eng.buyHull(h.id)}
                            >
                              {fmt(h.cost)} CR
                            </button>
                          ) : (
                            <button className="pbtn small" disabled>ONDA {h.wave}</button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {/* =========================== SALTO =========================== */}
            {tab === 'jump' && (
              <>
                <div className="pcard">
                  <div className="pixel text-[9px] c-purple mb-1">SALTO QUÂNTICO</div>
                  <div className="c-dim text-[15px]">
                    Dobre o espaço-tempo e recomece a patrulha. Você perde créditos e
                    módulos, mas ganha <span className="c-purple">Matéria Escura</span>:
                    <span className="c-gold"> +2% de dano e créditos permanentes</span> por unidade.
                  </div>
                  <div className="mt-1 text-[16px]">
                    Requer onda {PRESTIGE_WAVE}+ · Ganho atual:{' '}
                    <span className="c-purple">{snap.prestigeGain} MT</span>
                  </div>
                  <button
                    className={`pbtn mt-2 w-full ${snap.canPrestige ? 'red' : ''}`}
                    disabled={!snap.canPrestige}
                    onClick={() => setConfirm('prestige')}
                  >
                    {snap.canPrestige ? `SALTAR GANHANDO ${snap.prestigeGain} MT` : `BLOQUEADO — ATINJA ONDA ${PRESTIGE_WAVE}`}
                  </button>
                </div>
                <div className="pcard">
                  <div className="pixel text-[9px] c-cyan mb-1">DIÁRIO DE BORDO</div>
                  <div>Inimigos destruídos: <span className="c-gold">{fmt(snap.stats.kills)}</span></div>
                  <div>Chefes derrotados: <span className="c-gold">{fmt(snap.stats.bossKills)}</span></div>
                  <div>Melhor onda: <span className="c-gold">{snap.bestWave}</span></div>
                  <div>Nave destruída: <span className="c-red">{fmt(snap.stats.deaths)}×</span>
                    <span className="c-dim text-[14px]"> (perda atual: {snap.deathPenaltyPct}% dos créditos)</span></div>
                  <div>Créditos totais: <span className="c-gold">{fmt(snap.stats.totalCredits)}</span></div>
                  <div>Tempo de jogo: <span className="c-gold">{fmtDuration(snap.stats.playMs)}</span></div>
                  <div>Saltos quânticos: <span className="c-gold">{fmt(snap.stats.prestiges)}</span></div>
                </div>
              </>
            )}

            {/* =========================== CONFIG =========================== */}
            {tab === 'cfg' && (
              <>
                <div className="pcard space-y-2">
                  <div className="pixel text-[9px] c-cyan">OPÇÕES</div>
                  <label
                    className="flex items-center justify-between cursor-pointer gap-2"
                    title="LIGADA (padrão): a nave patrulha mesmo com a aba minimizada ou o jogo fechado — ao voltar, o Relatório de Patrulha mostra o que aconteceu. DESLIGADA (modo presença): nenhum progresso na ausência; pesquisas e suprimentos também pausam até você voltar."
                  >
                    <span>
                      Patrulha offline
                      <div className="c-dim text-[14px] leading-snug">
                        {snap.settings.patrolOffline
                          ? 'LIGADA: a nave patrulha mesmo com o jogo fechado.'
                          : 'DESLIGADA: modo presença — progresso só com a página aberta.'}
                      </div>
                    </span>
                    <button className="pbtn small shrink-0" onClick={() => eng.toggleSetting('patrolOffline')}>
                      {snap.settings.patrolOffline ? 'LIGADO' : 'DESLIGADO'}
                    </button>
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Efeitos sonoros chiptune</span>
                    <button className="pbtn small" onClick={() => { eng.toggleSetting('sfx'); eng.sfx.init(); }}>
                      {snap.settings.sfx ? 'LIGADO' : 'MUDO'}
                    </button>
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Música espacial ambiente</span>
                    <button className="pbtn small" onClick={() => eng.toggleSetting('music')}>
                      {snap.settings.music ? 'LIGADO' : 'DESLIGADO'}
                    </button>
                  </label>
                  <label
                    className="flex items-center justify-between cursor-pointer"
                    title="O ESPECIAL da nave dispara sozinho assim que a barra encher (também funciona offline, junto com a patrulha)"
                  >
                    <span>Soltar ESPECIAL automático</span>
                    <button className="pbtn small" onClick={() => eng.toggleSetting('autoSpecial')}>
                      {snap.settings.autoSpecial ? 'LIGADO' : 'DESLIGADO'}
                    </button>
                  </label>
                  <label
                    className="flex items-center justify-between cursor-pointer"
                    title="A nave compra sozinha, a cada 2,5 s, 1 nível conforme a prioridade escolhida abaixo — desligue para guardar créditos para uma compra específica"
                  >
                    <span>Comprar melhorias sozinho</span>
                    <button className="pbtn small" onClick={() => eng.toggleSetting('autoBuy')}>
                      {snap.settings.autoBuy ? 'LIGADO' : 'DESLIGADO'}
                    </button>
                  </label>
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[16px]" title="Quando a compra automática estiver ligada, o que o Oficial de Suprimentos prioriza">Prioridade de compra</span>
                    <div className="flex gap-1 flex-wrap">
                      {(Object.keys(AUTO_PRIORITY_LABELS) as AutoPriority[]).map((p) => (
                        <button
                          key={p}
                          className={`pbtn small ${snap.settings.autoPriority === p ? 'gold' : ''}`}
                          onClick={() => eng.setAutoPriority(p)}
                        >
                          {AUTO_PRIORITY_LABELS[p].toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Scanlines CRT</span>
                    <button className="pbtn small" onClick={() => eng.toggleSetting('scanlines')}>
                      {snap.settings.scanlines ? 'LIGADO' : 'DESLIGADO'}
                    </button>
                  </label>
                  <label className="flex items-center justify-between cursor-pointer">
                    <span>Números de dano</span>
                    <button className="pbtn small" onClick={() => eng.toggleSetting('dmgNums')}>
                      {snap.settings.dmgNums ? 'LIGADO' : 'DESLIGADO'}
                    </button>
                  </label>
                </div>

                <div className="pcard space-y-2">
                  <div className="pixel text-[9px] c-magenta">PILOTO</div>
                  <div className="c-dim text-[15px]">
                    Nome de registro do comandante da nave — aparece no HUD
                    e nos relatórios de patrulha.
                  </div>
                  <div className="flex gap-2">
                    <input
                      className="pinput"
                      maxLength={14}
                      placeholder={`atual: ${snap.pilotName || 'Piloto'}`}
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && nameDraft.trim()) {
                          eng.setPilotName(nameDraft);
                          setNameDraft('');
                        }
                      }}
                    />
                    <button
                      className="pbtn small shrink-0"
                      onClick={() => {
                        if (nameDraft.trim()) {
                          eng.setPilotName(nameDraft);
                          setNameDraft('');
                        }
                      }}
                    >
                      RENOMEAR
                    </button>
                  </div>
                </div>

                <div className="pcard space-y-2">
                  <div className="pixel text-[9px] c-cyan">SAVE</div>
                  <div className="c-dim text-[15px]">
                    O jogo salva sozinho no navegador. Exporte o código para guardar
                    ou transferir o progresso.
                  </div>
                  <div className="flex gap-2">
                    <button className="pbtn small" onClick={() => setExportCode(eng.exportSave())}>EXPORTAR</button>
                    <button className="pbtn small red" onClick={() => setConfirm('reset')}>APAGAR TUDO</button>
                  </div>
                  {exportCode && (
                    <textarea className="pinput" rows={3} readOnly value={exportCode} onFocus={(e) => e.currentTarget.select()} />
                  )}
                  <textarea
                    className="pinput"
                    rows={3}
                    placeholder="Cole aqui um código de save..."
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                  />
                  <div className="flex items-center gap-2">
                    <button
                      className="pbtn small green"
                      onClick={() => {
                        const ok = eng.importSave(importText);
                        setImportMsg(ok ? 'Save importado!' : 'Código inválido.');
                        if (ok) setImportText('');
                      }}
                    >
                      IMPORTAR
                    </button>
                    {importMsg && <span className="c-dim">{importMsg}</span>}
                  </div>
                </div>

                <div className="pcard">
                  <div className="pixel text-[9px] c-dim">COMO FUNCIONA</div>
                  <div className="c-dim text-[15px] leading-relaxed">
                    Este jogo é <span className="c-cyan">idle</span>: a nave patrulha sozinha.
                    O progresso é calculado pelo relógio do sistema, então{' '}
                    <span className="c-gold">minimize a aba à vontade</span> — ao voltar,
                    um relatório mostra o que aconteceu. Prefere presença total?
                    Desligue a <span className="c-gold">Patrulha offline</span> nas OPÇÕES
                    acima: nada avança na sua ausência. No computador, o botão{' '}
                    <span className="c-cyan">PIP</span> abre uma janela flutuante: a
                    patrulha continua rodando e jogável lá, sempre visível por cima dos
                    outros sites (Chrome/Edge). Lá dentro, o botão{' '}
                    <span className="c-gold">OPÇÕES E MELHORIAS</span> abre o controle
                    manual da janelinha: ajuste as opções, escolha a prioridade da
                    compra automática (<span className="c-cyan">mais barata</span>,{' '}
                    <span className="c-gold">dano primeiro</span> ou{' '}
                    <span className="c-cyan">defesa primeiro</span>), troque o ESPECIAL
                    equipado e compre melhorias na hora. Pesquisas e suprimentos também
                    avançam em tempo real. Clique na tela (ou aperte{' '}
                    <span className="c-cyan">ESPAÇO</span>) para lançar o{' '}
                    <span className="c-gold">ESPECIAL</span> da nave — a Rajada de Tiros
                    já vem instalada; desbloqueie o Canhão de Laser, o Torpedo de
                    Fótons <span className="c-dim">(Star Trek)</span> e a Bomba de
                    Prótons <span className="c-dim">(Star Wars)</span> com sucata de
                    chefes na aba Melhorias.
                    <br /><br />
                    <span className="c-red">Cuidado com os chefes</span>: cada um dos 10
                    (Vesparum, Ossarion... até Singularis) tem o seu{' '}
                    <span className="c-red">ataque especial ÚNICO</span> — anel de orbes,
                    mísseis teleguiados, projétil colossal, supernova dupla, teia com
                    vão, feixe contínuo, ondas cruzadas, investida de serpente,
                    bombardeio carpete e espiral gravitacional. A defesa é em camadas:
                    todo piloto já tem <span className="c-cyan">1 carga do Escudo
                    Anulador</span> que anula um especial inteiro (regenera a cada 45 s),
                    a melhoria <span className="c-cyan">Escudo Anulador</span> aumenta
                    até 4 cargas, e o que passar atinge o{' '}
                    <span className="c-cyan">Escudo Defletor</span> e o casco. Todo chefe
                    também carrega um{' '}
                    <span className="c-purple">Escudo Anti-Especial</span> que absorve 60%
                    do dano do ESPECIAL da nave — para derrubá-lo, o segredo é o DPS das
                    melhorias. O dano que você causa num chefe é mantido para sempre:
                    se ele fugir — ou se a sua nave for destruída — ele volta com o MESMO
                    HP, então cada luta traz progresso. Se a nave explodir, os reparos de
                    emergência consomem parte dos seus créditos (reduza com o{' '}
                    <span className="c-orange">Seguro de Casco</span> na Oficina).
                  </div>
                </div>
              </>
            )}
          </div>
        </aside>
      </main>

      {/* ------------------------------- confirmações ------------------------------- */}
      {confirm && (
        <div className="modal-overlay" onClick={() => setConfirm(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="pixel text-[13px] c-red mb-3">
              {confirm === 'prestige' ? 'SALTAR QUÂNTICO?' : 'APAGAR O UNIVERSO?'}
            </div>
            <div className="c-dim mb-4 text-[17px]">
              {confirm === 'prestige'
                ? `Você perde créditos e módulos, e volta para a onda 1 — mas ganha ${snap.prestigeGain} de Matéria Escura permanente. Pesquisas, suprimentos e melhorias da Oficina são mantidos.`
                : 'Todo o progresso será apagado para sempre. Não dá para desfazer.'}
            </div>
            <div className="flex gap-2">
              <button className={`pbtn flex-1 ${confirm === 'prestige' ? 'gold' : 'red'}`}
                onClick={() => {
                  if (confirm === 'prestige') eng.prestige();
                  else eng.hardReset();
                  setConfirm(null);
                }}
              >
                CONFIRMAR
              </button>
              <button className="pbtn flex-1" onClick={() => setConfirm(null)}>CANCELAR</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
