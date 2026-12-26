// 主进程：托盘、窗口、全局快捷键、开机自启、数据持久化
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  globalShortcut,
  screen,
  nativeImage,
} = require('electron');
const path = require('path');
const fs = require('fs');

let win = null;
let tray = null;
let isQuitting = false;

// 数据：任务列表 + 设置。启动时从 userData/tasks.json 读取，变更时写回。
const state = { tasks: [], settings: { openAtLogin: true } };

function storeFile() {
  return path.join(app.getPath('userData'), 'tasks.json');
}

function loadState() {
  try {
    if (fs.existsSync(storeFile())) {
      const data = JSON.parse(fs.readFileSync(storeFile(), 'utf8'));
      if (data && Array.isArray(data.tasks)) state.tasks = data.tasks;
      if (data && data.settings) state.settings = { openAtLogin: true, ...data.settings };
    }
  } catch (err) {
    console.error('[TaskBoard] 读取数据失败：', err);
  }
}

function saveState() {
  try {
    fs.mkdirSync(path.dirname(storeFile()), { recursive: true });
    fs.writeFileSync(storeFile(), JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[TaskBoard] 保存数据失败：', err);
  }
}

// 将登录项状态同步到系统（开机自启动）
function applyLoginItem() {
  app.setLoginItemSettings({ openAtLogin: !!state.settings.openAtLogin });
}

function positionWindow() {
  if (!win) return;
  const { workArea } = screen.getPrimaryDisplay();
  const [w, h] = win.getSize();
  const margin = 12;
  win.setPosition(
    workArea.x + workArea.width - w - margin,
    workArea.y + workArea.height - h - margin
  );
}

function toggleWindow() {
  if (!win) return;
  if (win.isVisible()) {
    win.hide();
  } else {
    positionWindow();
    win.show();
    win.focus(); // 成为键盘焦点，点击窗口外时失焦自动隐藏
  }
}

function createWindow() {
  win = new BrowserWindow({
    width: 380,
    height: 520,
    show: false, // 平时隐藏，通过快捷键/托盘唤起
    frame: false,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    fullscreenable: false,
    type: 'panel', // macOS 面板窗口：菜单栏弹窗式
    hasShadow: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  // 弹窗式行为：不激活应用，并可覆盖全屏/其他空间显示
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  // 无边框窗口没有关闭按钮，但 Cmd+W 等仍会触发 close：改为隐藏，保持托盘常驻
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  // 点击窗口外区域时自动隐藏（窗口失焦即隐藏）
  win.on('blur', () => {
    if (!isQuitting) win.hide();
  });
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: '显示 / 隐藏任务板', accelerator: 'Control+Shift+T', click: toggleWindow },
    { type: 'separator' },
    {
      label: '开机自启动',
      type: 'checkbox',
      checked: !!state.settings.openAtLogin,
      click: (item) => {
        state.settings.openAtLogin = item.checked;
        saveState();
        applyLoginItem();
      },
    },
    { type: 'separator' },
    { label: '退出任务板', click: () => { isQuitting = true; app.quit(); } },
  ]);
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'trayTemplate.png');
  // 44×44 以 2x 缩放加载 → 显示为 22pt，适配菜单栏高度（retina 下清晰）
  const icon = nativeImage.createFromBuffer(fs.readFileSync(iconPath), { scaleFactor: 2 });
  icon.setTemplateImage(true); // 模板图：随菜单栏深浅色自动适配
  tray = new Tray(icon);
  tray.setToolTip('任务板');
  tray.on('click', toggleWindow);
  tray.on('right-click', () => tray.popUpContextMenu(buildTrayMenu()));
}

// ---- IPC（供渲染进程调用）----
ipcMain.handle('state:get', () => state);
ipcMain.handle('state:set', (_e, next) => {
  if (next && typeof next === 'object') {
    if (Array.isArray(next.tasks)) state.tasks = next.tasks;
    if (next.settings && typeof next.settings === 'object') {
      state.settings = { ...state.settings, ...next.settings };
    }
    saveState();
  }
  return state;
});
ipcMain.handle('window:hide', () => win && win.hide());
ipcMain.handle('window:toggle', () => toggleWindow());

app.whenReady().then(() => {
  loadState();
  applyLoginItem();
  createTray();
  createWindow();

  // 全局快捷键：Control+Shift+T 呼出/隐藏
  const ok = globalShortcut.register('Control+Shift+T', toggleWindow);
  if (!ok) console.warn('[TaskBoard] 注册全局快捷键 Control+Shift+T 失败（可能被占用）');

  if (process.platform === 'darwin' && app.dock) app.dock.hide(); // 隐藏 Dock 图标，纯菜单栏应用
});

app.on('will-quit', () => globalShortcut.unregisterAll());

// 托盘应用：窗口全部关闭（隐藏）时不退出，仅通过托盘“退出”退出
app.on('window-all-closed', () => {});
