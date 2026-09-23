const { contextBridge } = require('electron');

// Renderer'a yalnızca okunur masaüstü bilgisi açılır (hesap motoru saf web'de çalışır).
contextBridge.exposeInMainWorld('gazDesktop', {
  platform: process.platform,
  electronVersion: process.versions.electron,
});
