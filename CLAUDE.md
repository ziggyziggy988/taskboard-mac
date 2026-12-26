# CLAUDE.md

本文件为 Claude Code（或其它 AI 助手）在本仓库工作时的指引。

## 项目概述
macOS 菜单栏任务板（**仅支持 macOS**）：Electron 应用，常驻菜单栏（托盘），通过 `Control+Shift+T` 在屏幕右下角呼出/隐藏一个小窗口。

## 技术栈
- Electron（主进程 Node.js + 渲染进程 HTML/CSS/JS）
- 无前端框架、无构建步骤，渲染进程直接用原生 DOM
- 数据持久化：本地 JSON 文件（无数据库）
- 托盘图标：`assets/trayTemplate.png`（macOS 模板图，由 `scripts/gen-icon.js` 生成）

## 常用命令
- `npm install` — 安装依赖（electron、electron-builder）
- `npm start` — 开发运行
- `npm run icon` — 重新生成托盘图标
- `npm run app-icon` — 重新生成 1024x1024 应用图标 PNG（需再用 sips/iconutil 组装 .icns）
- `npm run dist` — 打包 macOS 应用（产物在 `dist/`，含 .app / .dmg / .zip）

## 架构与文件
- `main.js` — 主进程：托盘、无边框窗口、全局快捷键、开机自启、数据读写、IPC
- `preload.js` — `contextBridge` 暴露 `window.api`（getState / setState / hideWindow / toggleWindow）
- `renderer/index.html` `renderer/styles.css` `renderer/renderer.js` — 界面与交互
- `scripts/gen-icon.js` — 生成托盘图标（zlib 手写 PNG，无依赖）
- `scripts/gen-app-icon.js` — 生成 1024x1024 应用图标 PNG（蓝色渐变 + 白色对勾）
- `build/` — 图标资源（icon.icns 等）；`package.json` 的 `build` 字段是 electron-builder 配置

## 数据模型（tasks.json，位于 `app.getPath('userData')`）
```js
task = {
  id: string,
  title: string,              // 任务名（主界面展示）
  dueDate: string | null,     // 预计完成日期 YYYY-MM-DD（仅日期，可选）
  completed: boolean,         // 勾选后为 true
  completedAt: string | null, // 完成时间 ISO（历史记录展示）
  subtasks: [{ id, title, done }], // 子任务（详情，不在主界面显示）
  notes: string,              // 备注（详情，不在主界面显示）
  createdAt: string,
}
```

## IPC 接口
- `state:get` → 返回完整 state
- `state:set(state)` → 校验并写回 tasks/settings，落盘
- `window:hide` / `window:toggle`

## 关键行为
- 全局快捷键：`Control+Shift+T`（注意用 Control 而非 Command）
- 主界面仅展示「任务 + 日期」；勾选圆形 = 完成（移入历史）；左键点任务 = 打开详情；右键 = 删除
- 历史记录：右下角按钮进入，展示「任务 + 完成时间」；右键 = 永久删除
- 窗口：无边框、右下角定位、alwaysOnTop、`type: 'panel'`；`show()+focus()` 成为键盘焦点，`blur`（点击外部/切换应用）自动隐藏；顶部「—」按钮 = 隐藏到托盘
- 开机自启：`app.setLoginItemSettings`，默认开启，托盘菜单可切换。开发模式（`electron .`）注册的是 Electron 本体，打包后的 `.app` 才能真正随系统启动
- `package.json` 顶层 `productName` 为 `TaskBoard`，决定 userData 路径（`~/Library/Application Support/TaskBoard`）与打包后的 bundle 名；`build.mac.extendInfo` 里 `LSUIElement: true` 隐藏 Dock 图标、`CFBundleDisplayName` 显示为「任务板」
- 打包命令用国内镜像加速：`ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/ CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist`

## 注意事项
- `[hidden]` 用 `display:none !important` 覆盖（因为 `.view` 等类会重置 display，仅靠 UA 的 `[hidden]` 会被覆盖）
- 无边框窗口无关闭按钮，`close` 事件被拦截改为 hide；退出仅通过托盘菜单「退出任务板」
- 不要给渲染进程开 `nodeIntegration`，保持 `contextIsolation: true`
- 数据全量由渲染进程通过 `state:set` 写回，主进程校验后整体替换 `tasks` 数组
- **渲染进程不要用 `const api = window.api` 这种与 preload 暴露名相同的变量名**：Electron 45 下 contextBridge 暴露的 `api` 会与顶层 `const api` 冲突，报 `Identifier 'api' has already been declared`，导致整个脚本加载失败（所有交互失效）。本项目已用 `apiBridge` 规避
