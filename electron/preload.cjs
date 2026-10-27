const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("adegaFlowDesktop", {
  isDesktop: true,
  platform: process.platform,
  version: process.env.npm_package_version || "1.0.0",
  getNetworkInfo: () => ipcRenderer.invoke("get-network-info"),
  getDesktopConfig: () => ipcRenderer.invoke("get-desktop-config"),
  saveDesktopConfig: (config) => ipcRenderer.invoke("save-desktop-config", config),
  restartApp: () => ipcRenderer.invoke("restart-app"),
  openExternalUrl: (url) => ipcRenderer.invoke("open-external-url", url),
  printReceipt: () => ipcRenderer.invoke("print-receipt"),
});
