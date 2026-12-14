# ASTRO IDLE no Windows — Guia Completo

Este jogo é uma página web 100% offline-capável: todo o estado vive no
`localStorage` do navegador e o progresso é calculado por **relógio de parede**
(timestamps). Por isso ele "roda minimizado": quando a janela perde foco, os
timers são suspensos, mas ao voltar o motor simula retroativamente tudo o que
aconteceu no tempo ausente e mostra o **Relatório de Patrulha**.

Você tem 3 caminhos para rodá-lo nativamente no Windows. Recomendo o **A
(Electron)** — é o que melhor reproduz a experiência "Taskbar Hero".

---

## A) Electron (recomendado) — janela nativa + tray

Gera um `.exe` instalável (NSIS) ou portátil. Fechar a janela **não encerra o
jogo**: ele esconde no tray e continua progredindo — exatamente o estilo
Taskbar Hero. O projeto já vem com os arquivos prontos em `electron/`.

### Passo a passo (no Windows)

1. Instale o [Node.js LTS](https://nodejs.org) (18 ou superior).
2. Abra o PowerShell na pasta do projeto e rode:

   ```powershell
   npm install
   npm install --save-dev electron electron-builder
   npm run electron:build
   ```

   Isso exporta o site para `out/` (build estático do Next.js) e empacota o
   instalador em `dist\Astro Idle Setup.exe` (e um `Astro Idle x.x.x portable.exe`).

3. Instale (ou rode o portátil) e jogue. O save fica salvo em:
   `%APPDATA%\astro-idle\Partitions\astro-idle\Local Storage\leveldb`
   (faça backup dessa pasta para preservar o progresso; o jogo também tem
   **Exportar/Importar save** na aba CONFIG).

### Rodar em modo dev (com hot reload)

```powershell
npm run dev            # terminal 1 — servidor Next
npm run electron:dev    # terminal 2 — janela do Electron aponta p/ localhost:3000
```

### Por que o jogo continua no tray?

O `electron/main.js` intercepta o fechamento (`win.on('close')` → `hide()`)
e mantém um ícone no tray com menu "Mostrar jogo / Recarregar / Sair".
Mesmo que você deixe o notebook **dormir**, nada se perde: ao acordar, o motor
compara timestamps e credita o tempo passado, aplicando também as pesquisas
que venceram durante o sono.

> Se quiser impedir que o Windows durma enquanto joga (opcional), dê uma
> olhada em `powerSaveBlocker.start('prevent-app-suspension')` do Electron —
> mas para um idle game isso é desnecessário: o catch-up por timestamps cobre
> qualquer tempo parado.

---

## B) Tauri — alternativa leve (~5 MB)

Usa o WebView2 (já vem no Windows 10/11), gerando binários muito menores que
o Electron. Requer [Rust](https://rustup.rs) para compilar.

```powershell
npm install --save-dev @tauri-apps/cli
npm install @tauri-apps/api
npm run build            # gera out/ (export estático já configurado)
npx tauri init           # perguntas: dev url http://localhost:3000, frontend dist ../out
npx tauri build          # gera .msi/.exe em src-tauri\target\release
```

No `tauri.conf.json`, aponte `build.frontendDist` para `"../out"` e
`build.devUrl` para `"http://localhost:3000"`. Para o comportamento de tray,
adicione o plugin `tauri-plugin-window-state` ou configure
`"windows": [{ "visible": false }]` + `tray` no config. A janela oculta tem
os mesmos timers suspensos do navegador — o catch-up por timestamps cobre.

---

## C) PWA — sem empacotar nada

Opção zero-config: abra o jogo no Edge/Chrome e instale como app.

1. Publique o `out/` em qualquer hospedagem estática (ou rode `npx serve out`).
2. Menu do navegador → **Instalar site como aplicativo**.
3. Ganha atalho próprio na área de trabalho e janela sem barra de URL.

Limitação: fechar a janela encerra o app (só o save no localStorage persiste);
"minimizado" (janela aberta em segundo plano) funciona normalmente com o
catch-up por timestamps.

---

## Como o "funciona minimizado" funciona (todas as opções)

| Situação                  | O que acontece                                                                 |
| ------------------------- | ------------------------------------------------------------------------------ |
| Janela visível            | Loop `requestAnimationFrame` a 60 fps (simulação + render).                    |
| Janela minimizada/oculta  | `rAF` pausa; um `setInterval` de 1 s (throttado a ≥1 s pelo SO) mantém o tick. |
| Oculta por vários minutos | Timers podem ser "intensively throttled" (~1/min) — indiferente: cada tick usa `agora − lastTick` como delta. |
| PC dormindo / app fechado | Nada roda, mas `lastSeen` é gravado no save. Ao reabrir, o motor simula o tempo todo (até 90 s em passos precisos + o resto por fórmula, com a *Eficiência Offline* da Oficina — base 50%, até 100%). |
| Pesquisas e suprimentos   | São timers absolutos (timestamps), então vencem sozinhos com o app fechado.     |

Ou seja: **não há "loop parado" — há matemática de tempo absoluto.** Um
design comum a Cookie Clicker, Melvor Idle e Taskbar Hero.

## Estrutura relevante

```
astro-idle/
├─ electron/          main.js (janela+tray), preload.js
├─ build/             icon16/32/256.png (gerados por scripts/make_icon.py)
├─ out/               build estático (npm run build)
├─ src/game/engine.ts motor idle (timestamp catch-up, save/load)
└─ docs/GUIA-WINDOWS.md  este arquivo
```
