// 渲染进程：界面交互与状态渲染。数据通过 window.api 持久化到主进程。
const apiBridge = window.api;

let state = { tasks: [], settings: { openAtLogin: true } };
let view = 'main'; // main | detail | history
let detailId = null;
let ctx = { type: null, id: null }; // 右键菜单当前目标

const $ = (sel) => document.querySelector(sel);

const mainView = $('#mainView');
const detailView = $('#detailView');
const historyView = $('#historyView');
const taskList = $('#taskList');
const historyList = $('#historyList');
const subtaskList = $('#subtaskList');
const contextMenu = $('#contextMenu');
const contextDelete = $('#contextDelete');

// ---------- 工具 ----------
const pad = (n) => String(n).padStart(2, '0');

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function formatDateTime(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function incomplete() { return state.tasks.filter((t) => !t.completed); }

function completed() {
  return state.tasks
    .filter((t) => t.completed)
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
}

// 未完成任务按“到期日升序（无日期排最后）→ 创建时间”排序
function sortIncomplete(list) {
  return list.slice().sort((a, b) => {
    const ad = a.dueDate || '9999-12-31';
    const bd = b.dueDate || '9999-12-31';
    if (ad !== bd) return ad < bd ? -1 : 1;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

function persist() { apiBridge.setState(state); }

function findTask(id) { return state.tasks.find((t) => t.id === id); }

// ---------- 视图切换 ----------
function showView(name) {
  view = name;
  mainView.hidden = name !== 'main';
  detailView.hidden = name !== 'detail';
  historyView.hidden = name !== 'history';
  if (name === 'main') renderMain();
  if (name === 'detail') renderDetail();
  if (name === 'history') renderHistory();
}

// ---------- 主视图 ----------
function renderMain() {
  const items = sortIncomplete(incomplete());
  taskList.innerHTML = '';
  for (const t of items) {
    const li = document.createElement('li');
    li.className = 'task-item';
    li.dataset.id = t.id;

    const circle = document.createElement('span');
    circle.className = 'circle';
    circle.title = '标记完成';
    circle.addEventListener('click', (e) => {
      e.stopPropagation();
      completeTask(t.id);
    });

    const body = document.createElement('div');
    body.className = 'task-body';
    const title = document.createElement('div');
    title.className = 'task-title';
    title.textContent = t.title || '（未命名）';
    body.appendChild(title);
    if (t.dueDate) {
      const due = document.createElement('div');
      due.className = 'task-due' + (t.dueDate < todayStr() ? ' overdue' : '');
      due.textContent = t.dueDate;
      body.appendChild(due);
    }

    li.appendChild(circle);
    li.appendChild(body);
    li.addEventListener('click', () => {
      detailId = t.id;
      showView('detail');
    });

    taskList.appendChild(li);
  }
  $('#mainEmpty').hidden = items.length > 0;
}

function completeTask(id) {
  const t = findTask(id);
  if (!t) return;
  t.completed = true;
  t.completedAt = new Date().toISOString();
  persist();
  renderMain();
}

function addTask() {
  const input = $('#taskInput');
  const dateInput = $('#dateInput');
  const title = input.value.trim();
  if (!title) { input.focus(); return; }
  state.tasks.push({
    id: uid(),
    title,
    dueDate: dateInput.value || null,
    completed: false,
    completedAt: null,
    subtasks: [],
    notes: '',
    createdAt: new Date().toISOString(),
  });
  input.value = '';
  dateInput.value = '';
  persist();
  renderMain();
  input.focus();
}

// ---------- 详情视图 ----------
function renderDetail() {
  const t = findTask(detailId);
  if (!t) { showView('main'); return; }
  $('#detailTitle').value = t.title;
  $('#detailDate').value = t.dueDate || '';

  subtaskList.innerHTML = '';
  for (const st of t.subtasks) {
    const li = document.createElement('li');
    li.className = 'subtask-item';

    const circle = document.createElement('span');
    circle.className = 'circle' + (st.done ? ' checked' : '');
    if (st.done) circle.textContent = '✓';
    circle.addEventListener('click', () => {
      st.done = !st.done;
      persist();
      renderDetail();
    });

    const text = document.createElement('span');
    text.className = 'subtask-text' + (st.done ? ' done' : '');
    text.textContent = st.title;

    const del = document.createElement('button');
    del.className = 'subtask-del';
    del.textContent = '×';
    del.title = '删除子任务';
    del.addEventListener('click', () => {
      t.subtasks = t.subtasks.filter((x) => x.id !== st.id);
      persist();
      renderDetail();
    });

    li.appendChild(circle);
    li.appendChild(text);
    li.appendChild(del);
    subtaskList.appendChild(li);
  }
  $('#notesInput').value = t.notes || '';
}

// ---------- 历史视图 ----------
function renderHistory() {
  const items = completed();
  historyList.innerHTML = '';
  for (const t of items) {
    const li = document.createElement('li');
    li.className = 'task-item';
    li.dataset.id = t.id;

    const body = document.createElement('div');
    body.className = 'task-body';
    const title = document.createElement('div');
    title.className = 'task-title';
    title.textContent = t.title || '（未命名）';
    const time = document.createElement('div');
    time.className = 'task-due';
    time.textContent = '完成于 ' + formatDateTime(t.completedAt);
    body.appendChild(title);
    body.appendChild(time);

    li.appendChild(body);
    historyList.appendChild(li);
  }
  $('#historyEmpty').hidden = items.length > 0;
}

// ---------- 右键菜单 ----------
function showContextMenu(x, y, type, id) {
  ctx = { type, id };
  contextDelete.textContent = type === 'history' ? '永久删除' : '删除任务';
  contextMenu.hidden = false;
  const rect = contextMenu.getBoundingClientRect();
  let mx = x;
  let my = y;
  if (x + rect.width > window.innerWidth) mx = x - rect.width;
  if (y + rect.height > window.innerHeight) my = y - rect.height;
  contextMenu.style.left = mx + 'px';
  contextMenu.style.top = my + 'px';
}

function hideContextMenu() { contextMenu.hidden = true; }

function deleteTask(id) {
  state.tasks = state.tasks.filter((t) => t.id !== id);
  persist();
  if (view === 'main') renderMain();
  if (view === 'history') renderHistory();
  if (view === 'detail' && detailId === id) showView('main');
}

// ---------- 事件绑定 ----------
$('#addBtn').addEventListener('click', addTask);
$('#taskInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') addTask(); });
$('#minimizeBtn').addEventListener('click', () => apiBridge.hideWindow());
$('#historyBtn').addEventListener('click', () => showView('history'));
$('#backBtn').addEventListener('click', () => showView('main'));
$('#historyBackBtn').addEventListener('click', () => showView('main'));

$('#subtaskInput').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const t = findTask(detailId);
  const val = e.target.value.trim();
  if (!t || !val) return;
  t.subtasks.push({ id: uid(), title: val, done: false });
  e.target.value = '';
  persist();
  renderDetail();
});

let notesTimer = null;
$('#notesInput').addEventListener('input', (e) => {
  const t = findTask(detailId);
  if (!t) return;
  t.notes = e.target.value;
  clearTimeout(notesTimer);
  notesTimer = setTimeout(persist, 400);
});

$('#detailTitle').addEventListener('input', (e) => {
  const t = findTask(detailId);
  if (!t) return;
  t.title = e.target.value;
  persist();
});

$('#detailDate').addEventListener('change', (e) => {
  const t = findTask(detailId);
  if (!t) return;
  t.dueDate = e.target.value || null;
  persist();
});

// 全局右键：仅在任务项上弹出删除菜单
document.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const item = e.target.closest('.task-item');
  if (!item) { hideContextMenu(); return; }
  const type = view === 'history' ? 'history' : 'main';
  showContextMenu(e.clientX, e.clientY, type, item.dataset.id);
});

document.addEventListener('click', (e) => {
  if (!contextMenu.hidden && !contextMenu.contains(e.target)) hideContextMenu();
});
window.addEventListener('blur', hideContextMenu);

contextDelete.addEventListener('click', () => {
  const { type, id } = ctx;
  if (id) deleteTask(id);
  hideContextMenu();
});

// ---------- 启动 ----------
(async function init() {
  try {
    state = (await apiBridge.getState()) || state;
  } catch (err) {
    console.error('[TaskBoard] 加载数据失败：', err);
  }
  showView('main');
})();
