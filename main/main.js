// TakeNote — main process
// Created by Omar Chereef — https://github.com/OMC13/take-note
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, net, nativeTheme, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { pathToFileURL } = require('url');
const store = require('./store');

const APP_ID = 'com.omarchereef.takenote';
const REPO = 'OMC13/take-note';
const isWin = process.platform === 'win32';
const isWin11 = isWin && parseInt(os.release().split('.')[2] || '0', 10) >= 22000;

let win = null;
let closingAllowed = false;
const pendingOpenFiles = [];

app.setAppUserModelId(APP_ID);

protocol.registerSchemesAsPrivileged([
  { scheme: 'tnasset', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }
]);

// ---------- single instance + file association ----------
function filesFromArgv(argv) {
  return argv.slice(app.isPackaged ? 1 : 2)
    .filter(a => a && !a.startsWith('-'))
    .map(a => path.resolve(a))
    .filter(p => { try { return fs.statSync(p).isFile(); } catch { return false; } });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const files = filesFromArgv(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      files.forEach(f => win.webContents.send('open-path', f));
    }
  });
  pendingOpenFiles.push(...filesFromArgv(process.argv));
}

// ---------- window ----------
function overlayFor(theme) {
  const dark = theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
  return {
    color: isWin11 ? '#00000000' : (dark ? '#202020' : '#f3f3f3'),
    symbolColor: dark ? '#ffffff' : '#1a1a1a',
    height: 40
  };
}

function createWindow() {
  const s = store.getSettings();
  const b = s.windowBounds || {};
  const display = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: b.width || Math.min(1280, display.width - 80),
    height: b.height || Math.min(820, display.height - 80),
    x: b.x, y: b.y,
    minWidth: 520, minHeight: 360,
    title: 'TakeNote',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: overlayFor(s.theme),
    backgroundMaterial: isWin11 ? 'mica' : undefined,
    backgroundColor: isWin11 ? '#00000000' : (nativeTheme.shouldUseDarkColors ? '#202020' : '#f3f3f3'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: s.spellcheck !== false
    }
  });
  if (b.maximized) win.maximize();
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.once('ready-to-show', () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  win.webContents.on('found-in-page', (_e, r) => win.webContents.send('find-result', r));
  win.webContents.session.setPermissionRequestHandler((_wc, perm, cb) => cb(['local-fonts', 'clipboard-read', 'clipboard-sanitized-write'].includes(perm)));
  win.webContents.session.setPermissionCheckHandler((_wc, perm) => ['local-fonts', 'clipboard-read', 'clipboard-sanitized-write'].includes(perm));

  const saveBounds = () => {
    if (!win || win.isDestroyed()) return;
    const maximized = win.isMaximized();
    const nb = maximized ? (store.getSettings().windowBounds || {}) : win.getNormalBounds();
    store.setSettings({ windowBounds: { ...nb, maximized } });
  };
  win.on('resized', saveBounds);
  win.on('moved', saveBounds);
  win.on('maximize', saveBounds);
  win.on('unmaximize', saveBounds);

  win.on('close', (e) => {
    if (closingAllowed) return;
    e.preventDefault();
    saveBounds();
    win.webContents.send('before-close');
    setTimeout(() => { closingAllowed = true; if (win && !win.isDestroyed()) win.close(); }, 2500);
  });
  win.on('closed', () => { win = null; });
}

app.whenReady().then(async () => {
  await store.init();
  protocol.handle('tnasset', async (req) => {
    const u = new URL(req.url);
    const noteId = decodeURIComponent(u.hostname);
    const file = decodeURIComponent(u.pathname.replace(/^\//, ''));
    const p = store.assetPath(noteId, file);
    if (!p) return new Response('Not found', { status: 404 });
    const res = await net.fetch(pathToFileURL(p).toString());
    const headers = new Headers(res.headers);
    headers.set('Access-Control-Allow-Origin', '*');
    headers.set('Cache-Control', 'no-cache');
    return new Response(res.body, { status: res.status, headers });
  });
  nativeTheme.themeSource = store.getSettings().theme || 'system';
  createWindow();
});

app.on('window-all-closed', () => app.quit());

// ---------- IPC ----------
const h = (ch, fn) => ipcMain.handle(ch, async (_e, ...args) => fn(...args));

h('app:info', () => ({
  version: app.getVersion(), platform: process.platform, isWin11,
  repo: REPO, pendingFiles: pendingOpenFiles.splice(0)
}));
h('app:ready-to-close', () => { closingAllowed = true; setImmediate(() => win && win.close()); });
h('app:open-external', (url) => { if (/^https?:/.test(url)) shell.openExternal(url); });
h('app:show-item', (p) => shell.showItemInFolder(p));
h('app:open-path', (p) => shell.openPath(p));

h('settings:get', () => store.getSettings());
h('settings:set', (patch) => {
  const s = store.setSettings(patch);
  if (patch.theme) {
    nativeTheme.themeSource = patch.theme;
    if (win && isWin) try { win.setTitleBarOverlay(overlayFor(patch.theme)); } catch {}
  }
  if ('spellcheck' in patch && win) win.webContents.session.setSpellCheckerEnabled(!!patch.spellcheck);
  return s;
});
h('theme:overlay', (theme) => { if (win && isWin) try { win.setTitleBarOverlay(overlayFor(theme)); } catch {} });

h('session:load', () => store.loadSession());
h('session:save', (data) => store.saveSession(data));

h('notes:list', () => store.listNotes());
h('notes:read', (id) => store.readNote(id));
h('notes:save', (note) => store.saveNote(note));
h('notes:create', (folder) => store.createNote(folder));
h('notes:move', (id, folder) => store.moveNote(id, folder));
h('notes:duplicate', (id) => store.duplicateNote(id));
h('notes:trash', (id) => store.trashNote(id));
h('notes:restore', (id) => store.restoreNote(id));
h('notes:delete-forever', (id) => store.deleteForever(id));
h('notes:empty-trash', () => store.emptyTrash());
h('notes:path', (id) => store.notePath(id));
h('notes:export-txt', async (id, text, title) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: (title || 'note') + '.txt', filters: [{ name: 'Text', extensions: ['txt'] }] });
  if (r.canceled) return null;
  await fsp.writeFile(r.filePath, text, 'utf8');
  return r.filePath;
});

h('folders:list', () => store.listFolders());
h('folders:create', (name) => store.createFolder(name));
h('folders:rename', (oldName, newName) => store.renameFolder(oldName, newName));
h('folders:delete', (name) => store.deleteFolder(name));

h('assets:save-data', (noteId, dataUrl, ext) => store.saveAssetData(noteId, dataUrl, ext));
h('assets:save-file', (noteId, filePath) => store.saveAssetFile(noteId, filePath));

h('dialog:pick-images', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'] }]
  });
  return r.canceled ? [] : r.filePaths;
});
h('dialog:pick-dir', async (current) => {
  const r = await dialog.showOpenDialog(win, { defaultPath: current, properties: ['openDirectory', 'createDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
h('notesdir:change', (dir, moveExisting) => store.changeNotesDir(dir, moveExisting));

// plain text files
h('file:open-dialog', async () => {
  const r = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Text files', extensions: ['txt', 'md', 'log', 'ini', 'json', 'csv', 'xml', 'html', 'css', 'js', 'tnote'] }, { name: 'All files', extensions: ['*'] }]
  });
  return r.canceled ? [] : r.filePaths;
});
h('file:read', async (p) => {
  const buf = await fsp.readFile(p);
  let text, encoding = 'UTF-8', bom = false;
  if (buf[0] === 0xFF && buf[1] === 0xFE) { text = buf.slice(2).toString('utf16le'); encoding = 'UTF-16 LE'; }
  else if (buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) { text = buf.slice(3).toString('utf8'); bom = true; encoding = 'UTF-8 with BOM'; }
  else text = buf.toString('utf8');
  const eol = /\r\n/.test(text) ? 'CRLF' : 'LF';
  return { text: text.replace(/\r\n/g, '\n'), encoding, eol, bom, path: p, name: path.basename(p) };
});
h('file:write', async (p, text, eol, encoding) => {
  let t = eol === 'CRLF' ? text.replace(/\n/g, '\r\n') : text;
  let buf;
  if (encoding === 'UTF-16 LE') buf = Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(t, 'utf16le')]);
  else if (encoding === 'UTF-8 with BOM') buf = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(t, 'utf8')]);
  else buf = Buffer.from(t, 'utf8');
  await fsp.writeFile(p, buf);
  return { path: p, name: path.basename(p) };
});
h('file:save-dialog', async (suggested) => {
  const r = await dialog.showSaveDialog(win, {
    defaultPath: suggested || 'Untitled.txt',
    filters: [{ name: 'Text document', extensions: ['txt'] }, { name: 'All files', extensions: ['*'] }]
  });
  return r.canceled ? null : r.filePath;
});
h('file:stat', async (p) => { try { const s = await fsp.stat(p); return { mtime: s.mtimeMs }; } catch { return null; } });

// find in page
h('find:start', (text, opts) => { if (win && text) win.webContents.findInPage(text, opts || {}); });
h('find:stop', () => { if (win) win.webContents.stopFindInPage('keepSelection'); });

// updates (GitHub Releases)
h('update:check', async () => {
  try {
    const res = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'TakeNote', Accept: 'application/vnd.github+json' } });
    if (!res.ok) return { ok: false, status: res.status };
    const j = await res.json();
    const latest = String(j.tag_name || '').replace(/^v/, '');
    const cmp = (a, b) => { const pa = a.split('.').map(Number), pb = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0); } return 0; };
    const setup = (j.assets || []).find(a => /Setup.*\.exe$/i.test(a.name));
    return { ok: true, current: app.getVersion(), latest, newer: latest && cmp(latest, app.getVersion()) > 0, url: setup ? setup.browser_download_url : j.html_url, page: j.html_url, notes: j.body || '' };
  } catch (e) { return { ok: false, error: String(e) }; }
});
