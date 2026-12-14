// ASTRO IDLE — preload do Electron (ponte mínima e segura)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('astroDesktop', {
  isDesktop: true,
  platform: process.platform,
  // encerrar o app de verdade (item "Sair" do tray usa menu nativo; isto é fallback)
  quit: () => ipcRenderer.invoke('astro:quit'),
});
