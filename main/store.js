// TakeNote — storage layer (notes are plain JSON .tnote files inside the notes directory)
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');

const META_DIR = '.takenote';
const EXT = '.tnote';

let settings = null;
let settingsPath, sessionPath;
const index = new Map(); // id -> absolute path
const cache = new Map(); // path -> { mtime, meta }

const DEFAULTS = {
  notesDir: '',
  theme: 'system',
  uiLanguage: 'en',
  fontFamily: 'Segoe UI Variable Text',
  fontSize: 16,
  fontWeight: 400,
  lineHeight: 1.7,
  spellcheck: true,
  wordWrap: true,
  newTabType: 'note',
  libraryView: 'grid',
  libraryShow: 'both',
  librarySort: 'updated',
  restoreSession: true,
  showStatusBar: true,
  checkUpdates: true,
  windowBounds: null
};

const uid = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
const exists = async (p) => { try { await fsp.access(p); return true; } catch { return false; } };

function safeName(s) {
  let n = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  n = n.replace(/^\.+/, '').slice(0, 80).trim();
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n)) n = '_' + n;
  return n || 'Untitled';
}

async function writeAtomic(file, data) {
  if (typeof mute === 'function') mute();
  const tmp = file + '.' + crypto.randomBytes(3).toString('hex') + '.tmp';
  await fsp.writeFile(tmp, data, 'utf8');
  await fsp.rename(tmp, file);
}

function root() { return settings.notesDir; }
function metaDir() { return path.join(root(), META_DIR); }
function trashDir() { return path.join(metaDir(), 'trash'); }
function assetsDir(id) { return path.join(metaDir(), 'assets', id); }

async function ensureDirs() {
  await fsp.mkdir(trashDir(), { recursive: true });
  await fsp.mkdir(path.join(metaDir(), 'assets'), { recursive: true });
  if (process.platform === 'win32') {
    require('child_process').exec(`attrib +h "${metaDir()}"`, () => {});
  }
}

async function init() {
  const ud = app.getPath('userData');
  settingsPath = path.join(ud, 'settings.json');
  sessionPath = path.join(ud, 'session.json');
  try { settings = { ...DEFAULTS, ...JSON.parse(await fsp.readFile(settingsPath, 'utf8')) }; }
  catch { settings = { ...DEFAULTS }; }
  if (!settings.notesDir) settings.notesDir = path.join(app.getPath('documents'), 'TakeNote');
  await fsp.mkdir(settings.notesDir, { recursive: true });
  await ensureDirs();
  persistSettings();
}

// ---------- watch the notes folder for changes made outside the app ----------
let watcher = null, watchTimer = null, onExternalChange = null, muteUntil = 0;
function mute(ms = 1500) { muteUntil = Date.now() + ms; }
function startWatch(cb) {
  if (cb) onExternalChange = cb;
  try { watcher && watcher.close(); } catch {}
  try {
    watcher = fs.watch(root(), { recursive: true }, (_ev, file) => {
      if (!file || String(file).startsWith(META_DIR) || /\.tmp$/.test(file)) return;
      if (!/\.tnote$/i.test(file) && String(file).includes('.')) return;
      if (Date.now() < muteUntil) return;
      clearTimeout(watchTimer);
      watchTimer = setTimeout(() => onExternalChange && onExternalChange(), 400);
    });
  } catch { watcher = null; }
}

function persistSettings() {
  try { fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2)); } catch {}
}
function getSettings() { return { ...settings }; }
function setSettings(patch) { settings = { ...settings, ...patch }; persistSettings(); return getSettings(); }

// ---------- session ----------
async function loadSession() {
  try { return JSON.parse(await fsp.readFile(sessionPath, 'utf8')); } catch { return null; }
}
async function saveSession(data) {
  await writeAtomic(sessionPath, JSON.stringify(data));
  return true;
}

// ---------- folders ----------
function folderMetaPath() { return path.join(metaDir(), 'folders.json'); }
function readFolderMeta() { try { return JSON.parse(fs.readFileSync(folderMetaPath(), 'utf8')); } catch { return {}; } }
async function writeFolderMeta(m) { await writeAtomic(folderMetaPath(), JSON.stringify(m, null, 1)); }
function groupsPath() { return path.join(metaDir(), 'groups.json'); }
function readGroups() { try { return JSON.parse(fs.readFileSync(groupsPath(), 'utf8')); } catch { return []; } }
async function saveGroups(groups) { await writeAtomic(groupsPath(), JSON.stringify(groups || [], null, 1)); return groups; }
async function setFolderMeta(name, meta) {
  const m = readFolderMeta();
  m[name] = { ...(m[name] || {}), ...meta };
  for (const k of Object.keys(m[name])) if (m[name][k] === '' || m[name][k] == null) delete m[name][k];
  if (!Object.keys(m[name]).length) delete m[name];
  await writeFolderMeta(m);
  return m;
}
async function listFolders() {
  const out = [];
  const ents = await fsp.readdir(root(), { withFileTypes: true });
  for (const e of ents) {
    if (e.isDirectory() && !e.name.startsWith('.')) out.push(e.name);
  }
  return out.sort((a, b) => a.localeCompare(b));
}
async function createFolder(name) {
  let n = safeName(name), i = 2;
  while (await exists(path.join(root(), n))) n = `${safeName(name)} (${i++})`;
  await fsp.mkdir(path.join(root(), n));
  return n;
}
async function renameFolder(oldName, newName) {
  const n = safeName(newName);
  if (n === oldName) return n;
  if (await exists(path.join(root(), n))) throw new Error('A folder with this name already exists');
  await fsp.rename(path.join(root(), oldName), path.join(root(), n));
  const m = readFolderMeta();
  if (m[oldName]) { m[n] = m[oldName]; delete m[oldName]; await writeFolderMeta(m); }
  await listNotes();
  return n;
}
async function deleteFolder(name) {
  // notes inside go to trash, then folder removed
  const dir = path.join(root(), name);
  const ents = await fsp.readdir(dir, { withFileTypes: true });
  for (const e of ents) {
    if (e.isFile() && e.name.endsWith(EXT)) {
      try { const n = JSON.parse(await fsp.readFile(path.join(dir, e.name), 'utf8')); index.set(n.id, path.join(dir, e.name)); await trashNote(n.id); } catch {}
    }
  }
  try { await fsp.rmdir(dir); } catch { /* folder has other files: keep it */ }
  const m = readFolderMeta();
  if (m[name]) { delete m[name]; await writeFolderMeta(m); }
  return true;
}

// ---------- notes ----------
function folderOf(p) {
  const rel = path.relative(root(), path.dirname(p));
  return rel === '' ? '' : rel;
}

function metaFrom(n, p) {
  const thumb = (n.html || '').match(/<img[^>]+src="(tnasset:\/\/[^"]+)"/);
  return {
    id: n.id, title: n.title || '', preview: (n.text || '').slice(0, 300),
    created: n.created, updated: n.updated, pinned: !!n.pinned, color: n.color || '', icon: n.icon || '', cover: n.cover || '', paper: n.paper || '', pattern: n.pattern || '',
    folder: folderOf(p), path: p, thumb: thumb ? thumb[1] : '', hasSketch: /data-sketch/.test(n.html || ''),
    words: (n.text || '').trim() ? (n.text || '').trim().split(/\s+/).length : 0
  };
}

async function scanDir(dir, out) {
  let ents;
  try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (dir === root() && !e.name.startsWith('.')) await scanDir(p, out);
    } else if (e.isFile() && e.name.endsWith(EXT)) {
      try {
        const st = await fsp.stat(p);
        let c = cache.get(p);
        if (!c || c.mtime !== st.mtimeMs) {
          const n = JSON.parse(await fsp.readFile(p, 'utf8'));
          if (!n.id) continue;
          c = { mtime: st.mtimeMs, meta: metaFrom(n, p) };
          cache.set(p, c);
        }
        c.meta.folder = folderOf(p);
        c.meta.path = p;
        out.push(c.meta);
      } catch { /* ignore broken file */ }
    }
  }
}

async function reId(meta) {
  // a copied .tnote carries the same id as its original: give the copy its own id
  const p = meta.path;
  const n = JSON.parse(await fsp.readFile(p, 'utf8'));
  const old = n.id, nid = uid();
  try { if (await exists(assetsDir(old))) await fsp.cp(assetsDir(old), assetsDir(nid), { recursive: true }); } catch {}
  n.html = (n.html || '').split(`tnasset://${old}/`).join(`tnasset://${nid}/`);
  n.cover = (n.cover || '').split(`tnasset://${old}/`).join(`tnasset://${nid}/`);
  n.id = nid; delete n.portable;
  await writeAtomic(p, JSON.stringify(n, null, 1));
  const st = await fsp.stat(p);
  const m = { ...metaFrom(n, p), folder: folderOf(p), path: p };
  cache.set(p, { mtime: st.mtimeMs, meta: m });
  return m;
}
async function listNotes() {
  const prev = new Map(index);
  index.clear();
  const out = [];
  await scanDir(root(), out);
  const byId = new Map();
  for (const m of out) { if (!byId.has(m.id)) byId.set(m.id, []); byId.get(m.id).push(m); }
  for (const [id, list] of byId) {
    if (list.length > 1) {
      // keep the id on the file we already knew (else the oldest one)
      list.sort((a, b) => (a.path === prev.get(id) ? -1 : b.path === prev.get(id) ? 1 : (a.created || 0) - (b.created || 0) || a.path.localeCompare(b.path)));
      for (let i = 1; i < list.length; i++) {
        const m = await reId(list[i]);
        out[out.indexOf(list[i])] = m;
        index.set(m.id, m.path);
      }
    }
    index.set(id, list[0].path);
  }
  return out;
}

async function pathOf(id) {
  if (!index.has(id) || !(await exists(index.get(id)))) await listNotes();
  return index.get(id) || null;
}

async function readNote(id) {
  const p = await pathOf(id);
  if (!p) return null;
  const n = JSON.parse(await fsp.readFile(p, 'utf8'));
  n.folder = folderOf(p);
  n.path = p;
  return n;
}

async function uniquePath(dir, base, selfPath) {
  let name = base + EXT, i = 2;
  while (true) {
    const p = path.join(dir, name);
    if (p === selfPath || !(await exists(p))) return p;
    name = `${base} (${i++})${EXT}`;
  }
}

function displayTitle(n) {
  if (n.title && n.title.trim()) return n.title.trim();
  const first = (n.text || '').split('\n').map(s => s.trim()).find(Boolean);
  return first ? first.slice(0, 60) : 'Untitled';
}

async function saveNote(note) {
  const cur = await pathOf(note.id);
  const folder = note.folder != null ? note.folder : (cur ? folderOf(cur) : '');
  const dir = path.join(root(), folder);
  await fsp.mkdir(dir, { recursive: true });
  const data = {
    version: 1, id: note.id, title: note.title || '', html: note.html || '', text: note.text || '',
    created: note.created || Date.now(), updated: note.updated || Date.now(),
    pinned: !!note.pinned, color: note.color || '', font: note.font || null,
    icon: note.icon || '', cover: note.cover || '', paper: note.paper || '', pattern: note.pattern || ''
  };
  const target = await uniquePath(dir, safeName(displayTitle(data)), cur);
  await writeAtomic(target, JSON.stringify(data, null, 1));
  if (cur && cur !== target) { try { await fsp.unlink(cur); } catch {} cache.delete(cur); }
  index.set(note.id, target);
  return { path: target, folder: folderOf(target) };
}

async function createNote(folder) {
  const n = { id: uid(), title: '', html: '', text: '', created: Date.now(), updated: Date.now(), pinned: false, color: '', folder: folder || '' };
  const r = await saveNote(n);
  return { ...n, ...r };
}

async function moveNote(id, folder) {
  const n = await readNote(id);
  if (!n) return null;
  n.folder = folder || '';
  return saveNote(n);
}

async function duplicateNote(id) {
  const n = await readNote(id);
  if (!n) return null;
  const nid = uid();
  const src = assetsDir(id), dst = assetsDir(nid);
  if (await exists(src)) await fsp.cp(src, dst, { recursive: true });
  const html = (n.html || '').split(`tnasset://${id}/`).join(`tnasset://${nid}/`);
  const copy = { ...n, id: nid, html, cover: (n.cover || '').split(`tnasset://${id}/`).join(`tnasset://${nid}/`), title: (n.title || displayTitle(n)) + ' (copy)', created: Date.now(), updated: Date.now(), pinned: false };
  await saveNote(copy);
  return nid;
}

async function trashNote(id) {
  const p = await pathOf(id);
  if (!p) return false;
  const n = JSON.parse(await fsp.readFile(p, 'utf8'));
  n.trashedFrom = folderOf(p);
  n.trashedAt = Date.now();
  await writeAtomic(path.join(trashDir(), id + EXT), JSON.stringify(n, null, 1));
  await fsp.unlink(p);
  cache.delete(p);
  index.delete(id);
  return true;
}

async function listTrash() {
  const out = [];
  let ents = [];
  try { ents = await fsp.readdir(trashDir()); } catch {}
  for (const f of ents) {
    if (!f.endsWith(EXT)) continue;
    try {
      const p = path.join(trashDir(), f);
      const n = JSON.parse(await fsp.readFile(p, 'utf8'));
      out.push({ ...metaFrom(n, p), folder: n.trashedFrom || '', trashedAt: n.trashedAt || 0, trashed: true });
    } catch {}
  }
  return out;
}

async function restoreNote(id) {
  const p = path.join(trashDir(), id + EXT);
  const n = JSON.parse(await fsp.readFile(p, 'utf8'));
  const folder = n.trashedFrom || '';
  delete n.trashedFrom; delete n.trashedAt;
  if (folder) await fsp.mkdir(path.join(root(), folder), { recursive: true });
  n.folder = folder;
  await saveNote(n);
  await fsp.unlink(p);
  return true;
}

async function deleteForever(id) {
  try { await fsp.unlink(path.join(trashDir(), id + EXT)); } catch {}
  const live = await pathOf(id);
  if (live) { try { await fsp.unlink(live); } catch {} index.delete(id); }
  try { await fsp.rm(assetsDir(id), { recursive: true, force: true }); } catch {}
  return true;
}

async function emptyTrash() {
  const items = await listTrash();
  for (const it of items) await deleteForever(it.id);
  return true;
}

// ---------- portable .tnote (images embedded) ----------
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', bmp: 'image/bmp' };
async function inlineAssets(str) {
  const re = /tnasset:\/\/([a-z0-9]+)\/([a-z0-9]+\.[a-z0-9]+)/gi;
  const found = new Set(); let m;
  while ((m = re.exec(str || ''))) found.add(m[0]);
  for (const url of found) {
    const [, nid, file] = /tnasset:\/\/([^/]+)\/(.+)/.exec(url);
    const p = assetPath(nid, file);
    try { const b = await fsp.readFile(p); str = str.split(url).join(`data:${MIME[file.split('.').pop().toLowerCase()] || 'image/png'};base64,${b.toString('base64')}`); } catch {}
  }
  return str;
}
async function exportTnote(id, dest) {
  const n = await readNote(id);
  if (!n) throw new Error('Note not found');
  const out = { version: 1, portable: true, id: n.id, title: n.title, text: n.text, created: n.created, updated: n.updated, color: n.color || '', icon: n.icon || '', paper: n.paper || '', pattern: n.pattern || '', font: n.font || null };
  out.html = await inlineAssets(n.html || '');
  out.cover = await inlineAssets(n.cover || '');
  await fsp.writeFile(dest, JSON.stringify(out));
  return dest;
}
async function extractData(nid, str) {
  const re = /data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)/g;
  let out = '', last = 0, m;
  while ((m = re.exec(str || ''))) {
    const url = await saveAssetData(nid, m[0]);
    out += str.slice(last, m.index) + url; last = m.index + m[0].length;
  }
  return out + (str || '').slice(last);
}
async function importTnote(file) {
  const j = JSON.parse(await fsp.readFile(file, 'utf8'));
  await listNotes();
  if (j.id && index.has(j.id) && path.resolve(index.get(j.id)) === path.resolve(file)) return j.id;
  if (j.id && index.has(j.id) && !j.portable) return j.id;
  const nid = uid();
  let html = j.html || '', cover = j.cover || '';
  html = await extractData(nid, html);
  cover = await extractData(nid, cover);
  await saveNote({ ...j, id: nid, html, cover, folder: '', created: j.created || Date.now(), updated: Date.now(), pinned: false });
  return nid;
}

// ---------- assets ----------
async function saveAssetData(noteId, dataUrl, ext) {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error('bad data url');
  const e = ext || ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp' }[m[1]] || 'png');
  const dir = assetsDir(noteId);
  await fsp.mkdir(dir, { recursive: true });
  const name = uid() + '.' + e;
  await fsp.writeFile(path.join(dir, name), Buffer.from(m[2], 'base64'));
  return `tnasset://${noteId}/${name}`;
}
async function saveAssetFile(noteId, filePath) {
  const dir = assetsDir(noteId);
  await fsp.mkdir(dir, { recursive: true });
  const name = uid() + path.extname(filePath).toLowerCase();
  await fsp.copyFile(filePath, path.join(dir, name));
  return `tnasset://${noteId}/${name}`;
}
function assetPath(noteId, file) {
  if (!/^[a-z0-9]+$/i.test(noteId) || !/^[a-z0-9]+\.[a-z0-9]+$/i.test(file)) return null;
  return path.join(assetsDir(noteId), file);
}

async function changeNotesDir(dir, moveExisting) {
  const old = root();
  if (path.resolve(dir) === path.resolve(old)) return getSettings();
  await fsp.mkdir(dir, { recursive: true });
  if (moveExisting) {
    const ents = await fsp.readdir(old, { withFileTypes: true });
    for (const e of ents) {
      const src = path.join(old, e.name);
      const isNoteStuff = e.isDirectory() || e.name.endsWith(EXT);
      if (!isNoteStuff) continue;
      const dst = path.join(dir, e.name);
      if (await exists(dst)) {
        if (e.isDirectory()) await fsp.cp(src, dst, { recursive: true, force: false, errorOnExist: false });
        else continue;
      } else {
        await fsp.cp(src, dst, { recursive: true });
      }
      await fsp.rm(src, { recursive: true, force: true });
    }
  }
  setSettings({ notesDir: dir });
  cache.clear(); index.clear();
  await ensureDirs();
  startWatch();
  return getSettings();
}

module.exports = {
  init, getSettings, setSettings, loadSession, saveSession,
  listFolders, createFolder, renameFolder, deleteFolder,
  listNotes: async () => ({ notes: await listNotes(), trash: await listTrash(), folders: await listFolders(), folderMeta: readFolderMeta(), groups: readGroups(), root: root() }),
  setFolderMeta, saveGroups, exportTnote, importTnote, startWatch, mute,
  readNote, saveNote, createNote, moveNote, duplicateNote, trashNote, restoreNote, deleteForever, emptyTrash,
  notePath: pathOf, saveAssetData, saveAssetFile, assetPath, changeNotesDir
};
