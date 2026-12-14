// In-app updates from GitHub Releases (OMC13/take-note).
// Checks the latest release, downloads its "TakeNote-Setup-…exe" asset and runs it silently; the installer restarts TakeNote.
const { app, net, ipcMain, shell, Notification } = require('electron');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const REPO = 'OMC13/take-note';
const CHECK_EVERY = 6 * 60 * 60 * 1000;

const parse = (v) => String(v || '').replace(/^v/i, '').split(/[.-]/).map((x) => parseInt(x, 10) || 0);
const newer = (a, b) => { const x = parse(a), y = parse(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };

let latest = null;
let downloaded = null;
let busy = false;
let notified = null;

async function check() {
  const r = await net.fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'TakeNote' } });
  if (r.status === 404) return { available: false, current: app.getVersion() };
  if (!r.ok) throw new Error(`GitHub: ${r.status}`);
  const rel = await r.json();
  const assets = (rel.assets || []).filter((a) => /setup.*\.exe$/i.test(a.name));
  const asset = assets.find((a) => /\d+\.\d+\.\d+/.test(a.name)) || assets[0];
  const version = String(rel.tag_name || rel.name || '').replace(/^v/i, '');
  latest = { version, notes: rel.body || '', url: asset?.browser_download_url, size: asset?.size || 0, name: asset?.name, page: rel.html_url };
  return { available: !!asset && newer(version, app.getVersion()), current: app.getVersion(), ...latest };
}

function download(win) {
  return new Promise((resolve, reject) => {
    if (!latest?.url) return reject(new Error('No installer in the latest release'));
    const file = path.join(os.tmpdir(), latest.name || `TakeNote-Setup-${latest.version}.exe`);
    const out = fs.createWriteStream(file);
    let got = 0;
    const req = net.request({ url: latest.url, redirect: 'follow' });
    req.setHeader('User-Agent', 'TakeNote');
    req.on('response', (res) => {
      if (res.statusCode >= 400) { out.destroy(); return reject(new Error(`Download failed (${res.statusCode})`)); }
      const total = Number(res.headers['content-length']) || latest.size || 0;
      res.on('data', (chunk) => {
        out.write(chunk); got += chunk.length;
        win?.webContents.send('update-progress', { got, total, pct: total ? Math.round((got / total) * 100) : 0 });
      });
      res.on('end', () => out.end(() => { downloaded = file; resolve(file); }));
      res.on('error', (e) => { out.destroy(); reject(e); });
    });
    req.on('error', (e) => { out.destroy(); reject(e); });
    req.end();
  });
}

function install(beforeQuit) {
  if (!downloaded || !fs.existsSync(downloaded)) throw new Error('Download the update first');
  beforeQuit?.();
  // silent per-user install into the same folder, then start TakeNote again
  spawn(downloaded, ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.quit(), 300);
}

function setup(getWin, beforeQuit, isEnabled) {
  ipcMain.handle('update:check', async () => { try { return await check(); } catch (e) { return { error: e.message, current: app.getVersion() }; } });
  ipcMain.handle('update:download', async () => {
    if (busy) return { busy: true };
    busy = true;
    try { await download(getWin()); return { ok: true }; } catch (e) { return { error: e.message }; } finally { busy = false; }
  });
  ipcMain.handle('update:install', () => { try { install(beforeQuit); return { ok: true }; } catch (e) { return { error: e.message }; } });
  ipcMain.handle('update:open-page', () => shell.openExternal(latest?.page || `https://github.com/${REPO}/releases`));

  if (!app.isPackaged) return;
  const auto = async () => {
    if (!isEnabled()) return;
    try {
      const info = await check();
      if (info.available) {
        getWin()?.webContents.send('update-available', info);
        if (notified !== info.version && Notification.isSupported()) {
          notified = info.version;
          new Notification({ title: 'TakeNote', body: `TakeNote ${info.version} is available` }).show();
        }
      }
    } catch { /* offline: try again later */ }
  };
  setTimeout(auto, 8000);
  setInterval(auto, CHECK_EVERY);
}

module.exports = { setup };
