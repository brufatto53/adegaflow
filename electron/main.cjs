const { app, BrowserWindow, Menu, ipcMain, shell, dialog } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const { fork, spawn } = require("node:child_process");

// 1. Instância Única (Single Instance Lock)
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

// 2. Caminhos e Configurações
const PORTABLE_DIR = process.env.PORTABLE_EXECUTABLE_DIR;
let DATA_ROOT = app.getPath("userData");

// Se estiver rodando como executável portátil e existir uma pasta 'AdegaFlow-Data'
// no mesmo diretório do .exe (ex: no pendrive), usa ela para portabilidade total!
if (PORTABLE_DIR) {
  const pendriveDataDir = path.join(PORTABLE_DIR, "AdegaFlow-Data");
  if (fs.existsSync(pendriveDataDir)) {
    DATA_ROOT = pendriveDataDir;
  }
}

const USER_DATA_PATH = DATA_ROOT;
const CONFIG_FILE = path.join(USER_DATA_PATH, "config.json");
const DB_STORAGE_PATH = path.join(USER_DATA_PATH, "database");

function getAppIconPath() {
  const candidates = [
    path.join(__dirname, "..", "assets", "icon.ico"),
    path.join(app.getAppPath(), "assets", "icon.ico"),
    path.join(process.resourcesPath, "assets", "icon.ico"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

function ensureDirectory(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function loadConfig() {
  ensureDirectory(USER_DATA_PATH);
  const defaultConfig = {
    mode: "standalone", // "standalone" (servidor principal) ou "terminal" (cliente em rede)
    serverPort: 3344,
    mongoUri: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/adegaflow",
    mongoDbName: process.env.MONGODB_DB_NAME || "adegaflow",
    remoteServerUrl: "", // Ex: http://192.168.0.15:3344
    windowBounds: { width: 1366, height: 850 },
  };

  if (!fs.existsSync(CONFIG_FILE)) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(defaultConfig, null, 2), "utf-8");
    return defaultConfig;
  }

  try {
    const raw = fs.readFileSync(CONFIG_FILE, "utf-8");
    return { ...defaultConfig, ...JSON.parse(raw) };
  } catch {
    return defaultConfig;
  }
}

function saveConfig(updates) {
  const current = loadConfig();
  const next = { ...current, ...updates };
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(next, null, 2), "utf-8");
  return next;
}

const config = loadConfig();

let mainWindow = null;
let splashWindow = null;
let nextServerProcess = null;
let mongoDaemonProcess = null;
let isQuitting = false;

// 3. Verifica se porta TCP está em uso
function isPortInUse(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(800);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => {
      resolve(false);
    });
    socket.connect(port, host);
  });
}

// 4. Inicia MongoDB local embutido se não estiver rodando na porta 27017
async function ensureLocalMongo() {
  if (config.mode === "terminal") {
    return; // Modo terminal não necessita de banco local
  }

  const isMongoActive = await isPortInUse(27017);
  if (isMongoActive) {
    console.log("[AdegaFlow Desktop] MongoDB ativo na porta 27017.");
    return;
  }

  ensureDirectory(DB_STORAGE_PATH);

  // Procura mongod.exe em caminhos comuns do projeto e instalação
  const possiblePaths = [
    path.join(process.resourcesPath, "bin", "mongod.exe"),
    path.join(process.cwd(), "embedded-bin", "mongod.exe"),
    path.join(app.getAppPath(), "embedded-bin", "mongod.exe"),
    path.join(app.getAppPath(), "scratch", "mongodb-win32", "bin", "mongod.exe"),
    path.join(process.cwd(), "scratch", "mongodb-win32", "bin", "mongod.exe"),
    "C:\\Users\\Computador\\.gemini\\antigravity\\scratch\\mongodb-win32\\bin\\mongod.exe",
    "C:\\Program Files\\MongoDB\\Server\\7.0\\bin\\mongod.exe",
  ];

  let mongodBin = null;
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      mongodBin = p;
      break;
    }
  }

  if (mongodBin) {
    console.log(`[AdegaFlow Desktop] Iniciando MongoDB local: ${mongodBin}`);
    try {
      mongoDaemonProcess = spawn(
        mongodBin,
        ["--dbpath", DB_STORAGE_PATH, "--port", "27017", "--bind_ip", "127.0.0.1"],
        {
          windowsHide: true,
          detached: false,
          stdio: "ignore",
        }
      );
      mongoDaemonProcess.on("error", (err) => {
        console.error("[AdegaFlow Desktop] Erro ao iniciar mongod.exe:", err);
      });
      // Aguarda 1.5s para inicialização do storage engine
      await new Promise((r) => setTimeout(r, 1500));
    } catch (err) {
      console.error("[AdegaFlow Desktop] Falha ao disparar mongod.exe:", err);
    }
  } else {
    console.log(
      "[AdegaFlow Desktop] mongod.exe não encontrado em caminhos locais padrão. Usando URI configurada."
    );
  }
}

// 5. Localiza e Inicia o Servidor Next.js Standalone
function getStandaloneServerPath() {
  const appPath = app.getAppPath();
  const candidates = [
    path.join(process.resourcesPath, "standalone", "server.js"),
    path.join(appPath, ".next", "standalone", "server.js"),
    path.join(process.resourcesPath, "app", ".next", "standalone", "server.js"),
    path.join(process.resourcesPath, "app.asar.unpacked", ".next", "standalone", "server.js"),
    path.join(process.cwd(), ".next", "standalone", "server.js"),
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return null;
}

async function startNextServer() {
  const port = config.serverPort || 3344;
  const isServerRunning = await isPortInUse(port);
  if (isServerRunning) {
    console.log(`[AdegaFlow Desktop] Servidor já rodando na porta ${port}.`);
    return `http://127.0.0.1:${port}`;
  }

  const serverJsPath = getStandaloneServerPath();
  if (!serverJsPath) {
    console.warn(
      "[AdegaFlow Desktop] server.js standalone não encontrado. Tentando porta 3000 (desenvolvimento)."
    );
    return "http://127.0.0.1:3000";
  }

  console.log(`[AdegaFlow Desktop] Iniciando Next.js standalone: ${serverJsPath}`);
  const env = {
    ...process.env,
    PORT: String(port),
    HOSTNAME: "0.0.0.0", // Permite acesso por outros computadores na rede local
    NODE_ENV: "production",
    MONGODB_URI: config.mongoUri,
    MONGODB_DB_NAME: config.mongoDbName,
    ELECTRON_RUN_AS_NODE: "1",
  };

  nextServerProcess = fork(serverJsPath, [], {
    cwd: path.dirname(serverJsPath),
    env,
    execPath: process.execPath,
    stdio: "pipe",
    windowsHide: true,
  });

  if (nextServerProcess.stdout) {
    nextServerProcess.stdout.on("data", (data) => {
      console.log(`[Next.js Server] ${data.toString().trim()}`);
    });
  }
  if (nextServerProcess.stderr) {
    nextServerProcess.stderr.on("data", (data) => {
      console.error(`[Next.js Server Err] ${data.toString().trim()}`);
    });
  }

  nextServerProcess.on("exit", (code) => {
    console.log(`[AdegaFlow Desktop] Next.js server encerrou com código ${code}`);
    if (!isQuitting) {
      dialog.showErrorBox(
        "AdegaFlow — Erro no Servidor Interno",
        "O serviço local de dados encerrou inesperadamente. O aplicativo será reiniciado."
      );
    }
  });

  // Aguarda até o healthcheck responder HTTP 200
  const serverUrl = `http://127.0.0.1:${port}`;
  const startTime = Date.now();
  while (Date.now() - startTime < 25000) {
    try {
      const res = await fetch(`${serverUrl}/api/health`);
      if (res.ok) {
        console.log(`[AdegaFlow Desktop] Servidor pronto em ${serverUrl}!`);
        return serverUrl;
      }
    } catch {
      // Aguarda 200ms entre tentativas
    }
    await new Promise((r) => setTimeout(r, 200));
  }

  return serverUrl;
}

// 6. Janela de Splash Screen (Carregamento Preto & Dourado)
function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 380,
    height: 300,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    center: true,
    icon: getAppIconPath(),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  splashWindow.loadFile(path.join(__dirname, "splash.html"));
}

// 7. Janela Principal do Aplicativo
function createMainWindow(targetUrl) {
  const bounds = config.windowBounds || { width: 1366, height: 850 };

  mainWindow = new BrowserWindow({
    width: Math.max(1024, bounds.width),
    height: Math.max(680, bounds.height),
    minWidth: 1024,
    minHeight: 680,
    title: "AdegaFlow — Gestão & Ponto de Venda",
    backgroundColor: "#07080a",
    show: false,
    icon: getAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      contextIsolation: true,
      spellcheck: false,
    },
  });

  mainWindow.on("resize", () => {
    if (!mainWindow.isMaximized()) {
      const { width, height } = mainWindow.getBounds();
      saveConfig({ windowBounds: { width, height } });
    }
  });

  const showMainWindow = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    if (!mainWindow.isVisible()) {
      mainWindow.show();
      mainWindow.focus();
    }
  };

  mainWindow.once("ready-to-show", showMainWindow);
  mainWindow.webContents.once("did-finish-load", showMainWindow);
  setTimeout(showMainWindow, 6000);

  mainWindow.loadURL(targetUrl);

  // Manipula links externos
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http:") || url.startsWith("https:")) {
      shell.openExternal(url);
    }
    return { action: "deny" };
  });

  setupNativeMenu(targetUrl);
}

// 8. Menu Nativo em Português com Atalhos de Balcão
function setupNativeMenu(baseUrl) {
  const navigateTo = (route) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(`${baseUrl}${route}`);
    }
  };

  const template = [
    {
      label: "AdegaFlow",
      submenu: [
        {
          label: "Dashboard / Início",
          accelerator: "CmdOrCtrl+1",
          click: () => navigateTo("/dashboard"),
        },
        {
          label: "Caixa / PDV (Balcão)",
          accelerator: "F1",
          click: () => navigateTo("/caixa"),
        },
        {
          label: "Integração Caixa Físico",
          accelerator: "CmdOrCtrl+2",
          click: () => navigateTo("/integracao-caixa"),
        },
        { type: "separator" },
        {
          label: "Produtos",
          accelerator: "CmdOrCtrl+3",
          click: () => navigateTo("/produtos"),
        },
        {
          label: "Controle de Estoque",
          accelerator: "CmdOrCtrl+4",
          click: () => navigateTo("/estoque"),
        },
        {
          label: "Histórico de Vendas",
          accelerator: "CmdOrCtrl+5",
          click: () => navigateTo("/vendas"),
        },
        {
          label: "Fluxo de Caixa / Financeiro",
          accelerator: "CmdOrCtrl+6",
          click: () => navigateTo("/financeiro"),
        },
        {
          label: "Despesas Operacionais",
          accelerator: "CmdOrCtrl+7",
          click: () => navigateTo("/despesas"),
        },
        {
          label: "Relatórios Gerenciais",
          accelerator: "CmdOrCtrl+8",
          click: () => navigateTo("/relatorios"),
        },
        { type: "separator" },
        {
          label: "Configurações",
          click: () => navigateTo("/configuracoes"),
        },
        { type: "separator" },
        {
          label: "Sair do AdegaFlow",
          accelerator: "Alt+F4",
          click: () => {
            app.quit();
          },
        },
      ],
    },
    {
      label: "Rede & Estações",
      submenu: [
        {
          label: "Ver Dados de Conexão em Rede (Multi-computador)...",
          click: () => {
            const ips = getLocalIpAddresses();
            const port = config.serverPort || 3344;
            const ipList = ips.map((ip) => `• http://${ip}:${port}`).join("\n");
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "AdegaFlow — Conexão Multi-Computador",
              message: "Uso em Mais de um Computador na Adega:",
              detail:
                `Para conectar outro computador (ex: notebook do escritório ou segundo caixa):\n\n` +
                `1. No computador principal (este), mantenha o aplicativo aberto.\n` +
                `2. No outro computador, abra o AdegaFlow ou o navegador e acesse um dos endereços:\n\n${ipList}\n\n` +
                `Ambos visualizarão e atualizarão o mesmo estoque e vendas em tempo real sem divergência!`,
              buttons: ["OK"],
            });
          },
        },
      ],
    },
    {
      label: "Exibir",
      submenu: [
        { label: "Recarregar Tela", role: "reload", accelerator: "CmdOrCtrl+R" },
        { label: "Forçar Recarga", role: "forceReload", accelerator: "CmdOrCtrl+Shift+R" },
        { type: "separator" },
        { label: "Aumentar Zoom", role: "zoomIn", accelerator: "CmdOrCtrl+Plus" },
        { label: "Diminuir Zoom", role: "zoomOut", accelerator: "CmdOrCtrl+-" },
        { label: "Zoom Padrão (100%)", role: "resetZoom", accelerator: "CmdOrCtrl+0" },
        { type: "separator" },
        { label: "Alternar Tela Cheia", role: "togglefullscreen", accelerator: "F11" },
        {
          label: "Ferramentas do Desenvolvedor",
          role: "toggleDevTools",
          accelerator: "CmdOrCtrl+Shift+I",
        },
      ],
    },
    {
      label: "Ajuda",
      submenu: [
        {
          label: "Sobre o AdegaFlow",
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: "info",
              title: "Sobre o AdegaFlow",
              message: "AdegaFlow Desktop — Versão 1.0.0",
              detail:
                "Sistema profissional de gestão para adegas, depósitos de bebidas e mercadinhos.\n\n" +
                "• Frente de caixa PDV com leitor de código de barras USB contínuo\n" +
                "• Estoque sincronizado em tempo real com MongoDB 7.0\n" +
                "• Suporte a múltiplos computadores na rede local\n" +
                "• Arquitetura persistente e segura.",
              buttons: ["Fechar"],
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

// 9. IPs de Rede Local
function getLocalIpAddresses() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === "IPv4" && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips.length > 0 ? ips : ["127.0.0.1"];
}

// 10. IPC Handlers
ipcMain.handle("get-network-info", () => {
  return {
    ips: getLocalIpAddresses(),
    port: config.serverPort || 3344,
    mode: config.mode,
    hostname: os.hostname(),
    configPath: CONFIG_FILE,
    dataPath: DB_STORAGE_PATH,
  };
});

ipcMain.handle("get-desktop-config", () => {
  return loadConfig();
});

ipcMain.handle("save-desktop-config", (event, updates) => {
  return saveConfig(updates);
});

ipcMain.handle("restart-app", () => {
  app.relaunch();
  app.exit(0);
});

ipcMain.handle("open-external-url", (event, url) => {
  if (url && (url.startsWith("http:") || url.startsWith("https:"))) {
    shell.openExternal(url);
  }
});

ipcMain.handle("print-receipt", () => {
  if (mainWindow) {
    mainWindow.webContents.print({ silent: false, printBackground: true });
  }
});

// 11. Ciclo de Vida da Aplicação
app.on("second-instance", () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  createSplashWindow();

  try {
    let targetUrl;
    if (config.mode === "terminal" && config.remoteServerUrl) {
      targetUrl = config.remoteServerUrl;
    } else {
      await ensureLocalMongo();
      targetUrl = await startNextServer();
    }
    createMainWindow(targetUrl);
  } catch (err) {
    console.error("[AdegaFlow Desktop] Falha ao inicializar aplicativo:", err);
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
    }
    dialog.showErrorBox(
      "AdegaFlow — Falha na Inicialização",
      `Não foi possível iniciar o servidor local: ${err.message}`
    );
    app.quit();
  }
});

function cleanupProcesses() {
  isQuitting = true;
  if (nextServerProcess) {
    try {
      console.log("[AdegaFlow Desktop] Encerrando servidor Next.js...");
      nextServerProcess.kill();
      nextServerProcess = null;
    } catch {}
  }
  if (mongoDaemonProcess) {
    try {
      console.log("[AdegaFlow Desktop] Encerrando mongod local...");
      mongoDaemonProcess.kill();
      mongoDaemonProcess = null;
    } catch {}
  }
}

app.on("before-quit", () => {
  cleanupProcesses();
});

app.on("window-all-closed", () => {
  cleanupProcesses();
  if (process.platform !== "darwin") {
    app.quit();
  }
});
