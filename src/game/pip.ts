// ASTRO IDLE — Picture-in-Picture (janela flutuante "sempre no topo").
// Usa a Document Picture-in-Picture API (Chrome/Edge 116+ no desktop).
//
// Como o jogo é movido por RELÓGIO DE PAREDE, o quadro flutuante não copia
// um vídeo: ele roda o MESMO motor. O loop abaixo chama o tick + o desenho
// no canvas principal e espelha o resultado no canvas da janelinha. O rAF
// pertence à janela do PiP, então ela continua animando MESMO com a aba
// principal minimizada — e dá para jogar (clique/ESPAÇO dispara o ESPECIAL).
//
// O botão OPÇÕES E MELHORIAS da barra abre um painel DENTRO da janelinha:
// lá o piloto ajusta as opções (inclusive a prioridade da compra automática),
// troca o ESPECIAL equipado e compra melhorias manualmente — sem voltar à aba.

export interface PiPOptions {
  /** canvas principal do jogo (320x180), origem do espelho */
  canvas: HTMLCanvasElement;
  /** título da janela flutuante */
  title: string;
  /** avança o motor e redesenha o canvas principal (chamado a cada quadro do PiP) */
  onFrame: () => void;
  /** dispara o ESPECIAL da nave (clique no espelho, botão ou tecla ESPAÇO/E) */
  onFire: () => void;
  /** atualiza o botão ESPECIAL e o texto de status da janela, a cada quadro */
  onStatus: (btn: HTMLButtonElement, info: HTMLSpanElement) => void;
  /** monta/reconstrói o conteúdo do painel OPÇÕES E MELHORIAS dentro da
   *  janela PiP. Chamado ao abrir o painel e periodicamente (~0,9 s) enquanto
   *  ele estiver aberto — os créditos sobem e a compra automática muda níveis,
   *  então o painel é reconstruído para refletir o estado atual do jogo. */
  onRenderPanel?: (root: HTMLDivElement) => void;
  /** janelinha acabou de abrir */
  onOpen: () => void;
  /** janelinha foi fechada (X, ou via close()) */
  onClose: () => void;
}

export interface PipResult { ok: boolean; msg?: string }

interface DocPiPApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
  window: Window | null;
}

export function pipSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'documentPictureInPicture' in window &&
    typeof (window as unknown as { documentPictureInPicture?: DocPiPApi }).documentPictureInPicture
      ?.requestWindow === 'function'
  );
}

const PIP_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: #05060e; overflow: hidden; }
  body { display: flex; flex-direction: column; }
  #pipBar {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 7px 9px; border-bottom: 2px solid #1a2044; background: #0a0d1f;
    color: #46d8ff; font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 9px; letter-spacing: 1px; flex: 0 0 auto;
  }
  #pipBar .dim { color: #4a5a78; }
  #pipMenu {
    font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 8px; letter-spacing: 1px; text-transform: uppercase;
    padding: 5px 8px; cursor: pointer; background: #101430;
    border: 2px solid #4a5a78; color: #46d8ff; flex: 0 0 auto;
  }
  #pipMenu:hover, #pipMenu.on { border-color: #ffd94a; color: #ffd94a; background: #1a1f4a; }
  #pipStage { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; background: #05060e; }
  #pipStage canvas { width: 100%; height: 100%; object-fit: contain; image-rendering: pixelated; cursor: pointer; }
  #pipCtrl {
    display: flex; gap: 8px; align-items: center; padding: 8px;
    border-top: 2px solid #1a2044; background: #0a0d1f; flex: 0 0 auto;
  }
  #pipSpecial {
    flex: 1 1 auto; min-width: 0; padding: 10px 8px; cursor: pointer;
    font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 9px; letter-spacing: 1px; text-transform: uppercase;
    background: #101430; border: 2px solid #4a5a78; color: #4a5a78;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  #pipSpecial:disabled { cursor: default; }
  #pipSpecial.ready { background: #1a1f4a; border-color: #ffd94a; color: #ffd94a; animation: pipPulse 0.8s steps(2) infinite; }
  #pipSpecial.ready:active { background: #232a5e; }
  @keyframes pipPulse { 50% { color: #6b5a1a; border-color: #6b5a1a; } }
  #pipInfo {
    flex: 0 0 auto; color: #4a5a78; font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 8px; letter-spacing: 1px; white-space: nowrap;
  }

  /* ---------- painel OPÇÕES E MELHORIAS ---------- */
  #pipPanelWrap {
    display: none; flex: 1 1 auto; min-height: 0; flex-direction: column;
    background: #05060e;
  }
  #pipPanelHead {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    padding: 8px 10px; border-bottom: 2px solid #1a2044; background: #0a0d1f;
    color: #ffd94a; font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 9px; letter-spacing: 1px; flex: 0 0 auto;
  }
  #pipPanelClose {
    font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 8px; letter-spacing: 1px; padding: 5px 8px; cursor: pointer;
    background: #101430; border: 2px solid #4a5a78; color: #4a5a78; flex: 0 0 auto;
  }
  #pipPanelClose:hover { border-color: #ff8c1e; color: #ff8c1e; }
  #pipPanelScroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
  #pipPanelScroll::-webkit-scrollbar { width: 8px; }
  #pipPanelScroll::-webkit-scrollbar-thumb { background: #1a2044; }
  #pipPanel { padding: 10px; display: flex; flex-direction: column; gap: 10px; }
  .pipSection {
    border: 2px solid #1a2044; background: #0a0d1f; padding: 8px;
    display: flex; flex-direction: column; gap: 7px;
  }
  .pipSectionTitle {
    font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 8px; letter-spacing: 1px; color: #46d8ff; text-transform: uppercase;
  }
  .pipRow {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 8px; line-height: 1.6; color: #dfe6ff;
  }
  .pipRow .lab { min-width: 0; }
  .pipHint { font-size: 7px; color: #4a5a78; line-height: 1.7; }
  .pipSeg { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
  .pipBtn {
    font-family: var(--font-pixel), 'Press Start 2P', monospace;
    font-size: 8px; letter-spacing: 1px; text-transform: uppercase;
    padding: 6px 8px; cursor: pointer; white-space: nowrap;
    background: #101430; border: 2px solid #4a5a78; color: #9fb4d8; flex: 0 0 auto;
  }
  .pipBtn:disabled { color: #39445e; border-color: #232a4a; cursor: default; }
  .pipBtn:not(:disabled):hover { border-color: #46d8ff; color: #46d8ff; }
  .pipBtn.on { background: #1a1f4a; border-color: #ffd94a; color: #ffd94a; }
  .pipBtn.buy:not(:disabled) { border-color: #6b5a1a; color: #ffd94a; }
  .pipBtn.buy:not(:disabled):hover { background: #1a1f4a; }
  .pipCredits { color: #ffd94a; }
`;

export class PiPController {
  private win: Window | null = null;
  private raf = 0;
  private opts: PiPOptions | null = null;

  isOpen(): boolean {
    return this.win !== null && !this.win.closed;
  }

  /** abre (ou dá foco, se já aberta). Retorna {ok:false,msg} se o navegador não suportar. */
  async open(opts: PiPOptions): Promise<PipResult> {
    if (!pipSupported()) {
      return {
        ok: false,
        msg: 'Picture-in-Picture exige Chrome ou Edge 116+ no computador. No celular ou em outros navegadores o jogo continua funcionando na aba normal.',
      };
    }
    if (this.isOpen()) {
      this.win?.focus();
      return { ok: true };
    }
    const dpip = (window as unknown as { documentPictureInPicture: DocPiPApi }).documentPictureInPicture;
    if (dpip.window && !dpip.window.closed) {
      dpip.window.focus();
      return { ok: true };
    }

    this.opts = opts;
    let win: Window;
    try {
      win = await dpip.requestWindow({ width: 500, height: 420 });
    } catch {
      this.opts = null;
      return { ok: false, msg: 'Não foi possível abrir a janela flutuante agora. Tente de novo.' };
    }
    this.win = win;
    const doc = win.document;

    // estilos da página principal (fonte pixel, cores) + layout próprio do PiP
    this.copyStyles(doc);
    const style = doc.createElement('style');
    style.textContent = PIP_CSS;
    doc.head.appendChild(style);
    doc.title = opts.title;
    // a classe do body define a variável --font-pixel (next/font)
    doc.body.className = document.body.className;

    // ---------------- barra superior ----------------
    const bar = doc.createElement('div');
    bar.id = 'pipBar';
    const barTitle = doc.createElement('span');
    barTitle.textContent = 'ASTRO IDLE';
    const barSub = doc.createElement('span');
    barSub.className = 'dim';
    barSub.textContent = 'PATRULHA · PIP';
    const menuBtn = doc.createElement('button');
    menuBtn.id = 'pipMenu';
    menuBtn.type = 'button';
    menuBtn.textContent = 'OPÇÕES E MELHORIAS';
    menuBtn.title = 'Abre as opções e a compra manual de melhorias aqui na janelinha';
    bar.appendChild(barTitle);
    bar.appendChild(barSub);
    bar.appendChild(menuBtn);
    doc.body.appendChild(bar);

    // ---------------- palco: espelho do canvas ----------------
    const stage = doc.createElement('div');
    stage.id = 'pipStage';
    const mirror = doc.createElement('canvas');
    mirror.width = opts.canvas.width;
    mirror.height = opts.canvas.height;
    stage.appendChild(mirror);
    doc.body.appendChild(stage);

    // ---------------- painel OPÇÕES E MELHORIAS (trocado com o palco) ----------------
    const panelWrap = doc.createElement('div');
    panelWrap.id = 'pipPanelWrap';
    const panelHead = doc.createElement('div');
    panelHead.id = 'pipPanelHead';
    const panelTitle = doc.createElement('span');
    panelTitle.textContent = 'OPÇÕES E MELHORIAS';
    const panelClose = doc.createElement('button');
    panelClose.id = 'pipPanelClose';
    panelClose.type = 'button';
    panelClose.textContent = 'FECHAR [ESC]';
    panelHead.appendChild(panelTitle);
    panelHead.appendChild(panelClose);
    const panelScroll = doc.createElement('div');
    panelScroll.id = 'pipPanelScroll';
    const panel = doc.createElement('div');
    panel.id = 'pipPanel';
    panelScroll.appendChild(panel);
    panelWrap.appendChild(panelHead);
    panelWrap.appendChild(panelScroll);
    doc.body.appendChild(panelWrap);

    let panelOpen = false;
    let nextPanelRender = 0;
    const showPanel = (v: boolean) => {
      panelOpen = v;
      stage.style.display = v ? 'none' : 'flex';
      panelWrap.style.display = v ? 'flex' : 'none';
      menuBtn.classList.toggle('on', v);
      if (v) {
        opts.onRenderPanel?.(panel);
        nextPanelRender = performance.now() + 900;
      }
    };
    menuBtn.addEventListener('click', () => showPanel(!panelOpen));
    panelClose.addEventListener('click', () => showPanel(false));

    // ---------------- controles: botão ESPECIAL + info ----------------
    const ctrl = doc.createElement('div');
    ctrl.id = 'pipCtrl';
    const spBtn = doc.createElement('button');
    spBtn.id = 'pipSpecial';
    spBtn.type = 'button';
    spBtn.textContent = 'ESPECIAL';
    const info = doc.createElement('span');
    info.id = 'pipInfo';
    ctrl.appendChild(spBtn);
    ctrl.appendChild(info);
    doc.body.appendChild(ctrl);

    // ---------------- interação ----------------
    const fire = () => opts.onFire();
    mirror.addEventListener('click', fire);
    spBtn.addEventListener('click', fire);
    doc.addEventListener('keydown', (ev) => {
      if (ev.code === 'Escape') {
        if (panelOpen) { ev.preventDefault(); showPanel(false); }
        return;
      }
      if (panelOpen) return; // painel aberto: ESPAÇO/E ficam livres dos botões
      if (ev.code === 'Space' || ev.code === 'KeyE') {
        ev.preventDefault();
        fire();
      }
    });

    // ---------------- loop: motor -> canvas principal -> espelho ----------------
    const mctx = mirror.getContext('2d');
    const frame = () => {
      if (!this.isOpen()) return; // janela fechou: loop encerra sozinho
      opts.onFrame();
      if (mctx) {
        mctx.imageSmoothingEnabled = false;
        mctx.drawImage(opts.canvas, 0, 0);
      }
      opts.onStatus(spBtn, info);
      // painel aberto: reconstrói de tempos em tempos (créditos sobem e a
      // compra automática muda níveis/custos) — mas nunca no meio de um clique
      if (panelOpen && opts.onRenderPanel && performance.now() >= nextPanelRender) {
        nextPanelRender = performance.now() + 900;
        if (!panel.querySelector(':active')) opts.onRenderPanel(panel);
      }
      this.raf = win.requestAnimationFrame(frame);
    };
    this.raf = win.requestAnimationFrame(frame);

    // fechou pelo X da janelinha (ou o sistema encerrou)
    win.addEventListener('pagehide', () => this.close(), { once: true });

    opts.onOpen();
    return { ok: true };
  }

  close() {
    if (this.win) {
      const w = this.win;
      this.win = null; // corta o loop antes de fechar
      try { w.close(); } catch { /* já fechada */ }
    }
    const cb = this.opts?.onClose;
    this.opts = null;
    if (cb) cb();
  }

  /** copia as folhas de estilo da página principal (fontes pixel/auto-hospedadas) */
  private copyStyles(doc: Document) {
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        const css = Array.from(sheet.cssRules).map((r) => r.cssText).join('\n');
        const s = doc.createElement('style');
        s.textContent = css;
        doc.head.appendChild(s);
      } catch {
        // folha de outro domínio: re-aponta por <link>
        if (sheet.href) {
          const link = doc.createElement('link');
          link.rel = 'stylesheet';
          link.href = sheet.href;
          doc.head.appendChild(link);
        }
      }
    }
  }
}
