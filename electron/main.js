// ASTRO IDLE — processo principal do Electron (Windows/Mac/Linux)
//
// Comportamento "Taskbar Hero": fechar a janela NÃO encerra o jogo —
// ele continua rodando no tray do sistema. O jogo em si avança por
// timestamps (relógio de parede), então mesmo tray/minimizado ele
// progride e, ao reabrir, um relatório mostra tudo o que aconteceu.
//
// Dev:  npm run electron:dev   (requer `next dev` rodando em :3000)
// Prod: npm run electron:build (gera out/ + instalador .exe)
const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const DEV = !app.isPackaged && process.env.ASTRO_DEV !== '0';
let win = null;
let tray = null;
let quitting = false;

function distPath(p) {
  // empacotado: arquivos ficam em resources/app/out
  return path.join(__dirname, '..', 'out', p);
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#05060e',
    title: 'ASTRO IDLE',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (DEV) {
    win.loadURL('http://localhost:3000');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    win.loadFile(distPath('index.html'));
  }

  // Taskbar Hero: fechar esconde no tray; o jogo segue rodando
  win.on('close', (e) => {
    if (!quitting) {
      e.preventDefault();
      win.hide();
      if (tray) tray.displayBalloonLabel
        ? null
        : null; // (balão nativo é opcional; tray.setToolTip já informa)
    }
  });

  win.on('closed', () => { win = null; });
}

function createTray() {
  const iconPath = fs.existsSync(path.join(__dirname, 'tray-icon.png'))
    ? path.join(__dirname, 'tray-icon.png')
    : path.join(__dirname, '..', 'build', 'icon16.png');
  const image = nativeImage.createFromPath(iconPath);
  tray = new Tray(image.isEmpty() ? nativeImage.createEmpty() : image);
  tray.setToolTip('ASTRO IDLE — patrulha em andamento');

  const menu = Menu.buildFromTemplate([
    { label: 'Mostrar jogo', click: () => { if (win) win.show(); else createWindow(); } },
    { label: 'Recarregar', click: () => win && win.reload() },
    { type: 'separator' },
    {
      label: 'Sair (encerra a patrulha)',
      click: () => { quitting = true; app.quit(); },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on('double-click', () => { if (win) win.show(); else createWindow(); });
}

app.whenReady().then(() => {
  createWindow();
  createTray();

  app.on('activate', () => { // macOS
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => { quitting = true; });

// O jogo salva no localStorage; ao encerrar de verdade, pedimos ao
// renderer que salve antes de fechar (best effort).
ipcMain.handle('astro:quit', () => {
  quitting = true;
  app.quit();
});

app.on('window-all-closed', () => {
  // não encerra: mantém no tray (padrão do Taskbar Hero)
});
