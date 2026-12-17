# ASTRO IDLE

Jogo **idle de nave espacial** com estética 16-bit (Super Nintendo):
sprites desenhados pixel a pixel, starfield em parallax, scanlines CRT,
fonte pixel e SFX chiptune via Web Audio — tudo gerado por código, sem assets.

| Gameplay | Painel de Música | Painel PIP |
| --- | --- | --- |
| ![Gameplay](docs/screenshots/gameplay.png) | ![Música](docs/screenshots/painel-musica.png) | ![PIP](docs/screenshots/painel-pip.png) |

Inspirado no Taskbar Hero: **o jogo continua progredindo mesmo minimizado
ou fechado**, porque o motor avança por relógio de parede (timestamps) e não
por quadros. Ao voltar, um Relatório de Patrulha mostra o que a nave fez.
Prefere presença total? A opção **Patrulha offline** (aba CONFIG) desliga
isso: o jogo só progride com a página aberta — pesquisas e suprimentos
também pausam na ausência.

No primeiro acesso, o **Registro de Piloto** pede seu nome (dá para trocar
depois no CONFIG): ele aparece no HUD e nos relatórios de patrulha.

## Loop do jogo

- A nave patrulha sozinha: mata ondas de inimigos, ganha **créditos** e avança
  de onda (HP e recompensas escalam exponencialmente).
- **10 CHEFES NOMEADOS** (um a cada 5 ondas, ciclando): Vesparum, Ossarion,
  Dreadnought, Solarion, Aracnys, Nyxarion, Krillowatt, Ouroboros, Bastion e
  Singularis — cada um com sprite próprio e um **ATAQUE ESPECIAL ÚNICO**
  (30 s de timer, drop de **sucata**):
  - Enxame Orbital (anel de orbes) · Ossos Caçadores (mísseis teleguiados) ·
    Canhão Devastador (projétil colossal) · Supernova (duplo anel atrasado) ·
    Teia Teleguiada (muralha com vão + aranhas) · Olhar Aniquilador
    (feixe contínuo) · Fúria das Marés (ondas cruzando o céu) · Presas
    Perseguidoras (investida em leque + presas) · Cerco Orbital (bombardeio
    carpete) · Horizonte de Eventos (espiral + núcleo mega).
  - 1,6 s de telegrafia piscando na tela — dá para ver o que vem.
- **ESCUDO ANULADOR**: cada carga anula um especial de chefe INTEIRO.
  Todo piloto começa com **1 carga grátis** (regenera a cada 45 s, até
  funcionar offline); a melhoria aumenta até **4 cargas**. O que passar
  atinge o Escudo Defletor e o casco — defesa em camadas.
- **MELHORIAS** — upgrades compráveis: dano, cadência, multitiro, crítico,
  casco, escudo, drones de reparo, drones de escolta, sucata de valor.
- **ARMAMENTO PROGRESSIVO** — o ESPECIAL começa com a Rajada de Tiros; o
  Canhão de Laser (3), o Torpedo de Fótons (8) e a Bomba de Prótons (15)
  são desbloqueados em sequência com **sucata de chefes**, sobrevivendo ao
  prestígio como tudo na Oficina.
- **PESQUISA** — upgrades por tempo real (3-8 min), completam sozinhos,
  mesmo com o jogo fechado; +1 slot por compra na Oficina. Suprimento
  automático gratuito a cada 15 min reais.
- **HANGAR** — 6 cascos de nave desbloqueados pelo progresso (melhor onda) e
  comprados com créditos, mostrando o desenvolvimento da nave: CT-9 Andarilho →
  VX-2 Falcão → BL-7 Sentinela → DG-4 Titã → KR-8 Vingador → QX-0 Eclipse.
  Sobrevivem ao Salto Quântico.
- **OFICINA** — melhorias permanentes pagas com sucata de chefes (sobrevivem
  ao prestígio), inclusive a Eficiência Offline (50% → 100%) e o
  **Seguro de Casco** (reduz a perda de créditos ao ser destruída).
- **DESTRUIÇÃO TEM CUSTO**: se a nave explodir, os reparos de emergência
  consomem **15% dos créditos** (reduzível a 0% com o Seguro de Casco) e o
  respawn leva 8 s — invista em casco, escudo e cascos novos no Hangar.
- **SALTO QUÂNTICO** (prestígio) na onda 25+: recomeça em troca de Matéria
  Escura (+2% permanente de dano e créditos por unidade).
- **REGISTRO DE PILOTO** — escolha o nome do comandante no primeiro acesso
  (e troque na aba CONFIG); o nome aparece no HUD e nos relatórios.
- **PATRULHA OFFLINE: ON/OFF** — padrão ON (a nave patrulha sozinha, mesmo
  com o jogo fechado). Desligue para o modo presença: nenhum progresso
  durante a ausência.
- Cenário vivo: **planetas, constelações, nebulosas** à deriva e, de vez em
  quando, um **buraco negro** cruzando o fundo.
- Clique na tela para disparar uma **rajada manual** (recarga 3 s).

## Rodar (desenvolvimento)

```bash
bun install
bun run dev      # http://localhost:3000
```

Funciona também com `npm install && npm run dev`.

## Build estático (web)

```bash
bun run build    # gera out/ — hospede onde quiser
```

## Deploy na Vercel (grátis)

O jogo é 100% estático (`output: "export"`), então a Vercel hospeda sem
nenhuma configuração:

1. Crie um repositório no GitHub e envie o projeto:

   ```bash
   git init
   git add .
   git commit -m "Astro Idle"
   git remote add origin https://github.com/SEU-USUARIO/astro-idle.git
   git push -u origin main
   ```

2. Em [vercel.com](https://vercel.com), entre com sua conta GitHub →
   **Add New → Project** → escolha o repositório → **Deploy**.

   A Vercel detecta o Next.js sozinha e não precisa de nenhuma configuração
   extra. Em ~1 minuto o jogo fica online em
   `https://SEU-PROJETO.vercel.app`.

3. A cada `git push`, a Vercel publica a nova versão automaticamente
   (deploy contínuo).

## Nativo no Windows / macOS / Linux

```bash
bun install --save-dev electron electron-builder
bun run electron:build     # dist\Astro Idle Setup.exe (+ portable)
```

Fecha a janela? O jogo segue rodando no **tray** (estilo Taskbar Hero).
Guia completo: [`docs/GUIA-WINDOWS.md`](docs/GUIA-WINDOWS.md).

## Save

Automático no `localStorage` (a cada 5 s e ao sair), com
**exportar/importar** código na aba CONFIG.

## Licença

Distribuído sob a licença [MIT](LICENSE) — use, estude, modifique e
publique livremente, basta manter o aviso de copyright.

## Estrutura

```
src/game/engine.ts   motor idle: simulação por timestamps, catch-up offline, save
src/game/render.ts   canvas 320x180 com escala inteira (pixel perfeito)
src/game/sprites.ts  pixel-art em texto (paleta + mapas de caracteres)
src/game/sfx.ts      sintetizador chiptune (Web Audio)
src/components/      UI React (HUD, abas, toasts, modais)
electron/            janela nativa + tray
```
