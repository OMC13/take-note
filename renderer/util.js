// TakeNote — shared helpers
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const icon = (name) => `<svg><use href="#i-${name}"/></svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function h(tag, attrs = {}, html) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? '' : v);
  }
  if (html != null) e.innerHTML = html;
  return e;
}
function debounce(fn, ms) {
  let tm;
  const d = (...a) => { clearTimeout(tm); tm = setTimeout(() => fn(...a), ms); };
  d.flush = (...a) => { clearTimeout(tm); return fn(...a); };
  d.cancel = () => clearTimeout(tm);
  return d;
}

// ---- Bidi: first strong character decides the direction ----
const RTL_RE = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const STRONG_RE = /[֐-ࣿיִ-﷿ﹰ-﻿A-Za-zÀ-ʯͰ-ϿЀ-ӿ԰-֏ऀ-෿฀-࿿぀-鿿가-힯]/;
function detectDir(text) {
  const m = STRONG_RE.exec(text || '');
  if (!m) return null;
  return RTL_RE.test(m[0]) ? 'rtl' : 'ltr';
}

function fmtDate(ts, withTime = true) {
  if (!ts) return '';
  const d = new Date(ts), now = new Date();
  const loc = LANG === 'ar' ? 'ar-TN' : undefined;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
  const opts = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== now.getFullYear()) opts.year = 'numeric';
  return d.toLocaleDateString(loc, opts) + (withTime ? ' ' + d.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' }) : '');
}

// ---- Sanitizer for pasted HTML ----
const ALLOWED = new Set(['P', 'DIV', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'A', 'SPAN', 'IMG', 'PRE', 'CODE', 'SUB', 'SUP', 'MARK', 'FONT', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'HR']);
const DROP = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'HEAD', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'NOSCRIPT', 'TEMPLATE', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'FORM']);
function sanitizeHtml(html, keepNoteAssets = true) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walk = (node) => {
    for (const ch of Array.from(node.childNodes)) {
      if (ch.nodeType === 8) { ch.remove(); continue; }
      if (ch.nodeType === 3 && !ch.parentElement?.closest('pre')) {
        const v = ch.nodeValue.replace(/[\t\n\r ]+/g, ' ');
        if (v === ' ' && (!ch.previousSibling || !ch.nextSibling || /^(P|DIV|LI|UL|OL|H\d|BLOCKQUOTE|TABLE|TR|TD|TBODY|BR)$/.test((ch.previousSibling || ch.nextSibling).nodeName))) { ch.remove(); continue; }
        ch.nodeValue = v; continue;
      }
      if (ch.nodeType !== 1) continue;
      const tag = ch.tagName;
      if (DROP.has(tag)) { ch.remove(); continue; }
      walk(ch);
      if (tag === 'H4') { const n = doc.createElement('h3'); n.append(...ch.childNodes); ch.replaceWith(n); continue; }
      if (!ALLOWED.has(tag)) { ch.replaceWith(...ch.childNodes); continue; }
      const keep = {};
      if (tag === 'A' && /^https?:|^mailto:/i.test(ch.getAttribute('href') || '')) keep.href = ch.getAttribute('href');
      if (tag === 'IMG') {
        const src = ch.getAttribute('src') || '';
        if ((keepNoteAssets && src.startsWith('tnasset://')) || src.startsWith('data:image/')) keep.src = src;
        else { ch.remove(); continue; }
        if (ch.classList.contains('sketch')) keep.class = 'sketch';
        if (ch.dataset.sketch) keep['data-sketch'] = '1';
        if (ch.style.width) keep.style = `width:${ch.style.width}`;
      }
      if (tag === 'LI' && ch.dataset.checked) keep['data-checked'] = ch.dataset.checked;
      if (tag === 'UL' && ch.classList.contains('checklist')) keep.class = 'checklist';
      if (tag === 'TABLE') keep.class = 'tn-table';
      if (tag === 'BLOCKQUOTE' && ch.classList.contains('callout')) { keep.class = 'callout'; keep['data-icon'] = ch.dataset.icon || '💡'; }
      if (ch.dataset && ch.dataset.dir) keep['data-dir'] = ch.dataset.dir;
      // keep simple inline styling
      if (tag === 'SPAN' || tag === 'FONT') {
        const st = [];
        const c = ch.style.color || ch.getAttribute('color');
        const bg = ch.style.backgroundColor;
        if (c) st.push(`color:${c}`);
        if (bg && bg !== 'transparent') st.push(`background-color:${bg}`);
        if (ch.style.fontWeight && /bold|[6-9]00/.test(ch.style.fontWeight)) st.push('font-weight:700');
        if (ch.style.fontStyle === 'italic') st.push('font-style:italic');
        if (!st.length) { ch.replaceWith(...ch.childNodes); continue; }
        keep.style = st.join(';');
      }
      for (const a of Array.from(ch.attributes)) ch.removeAttribute(a.name);
      for (const [k, v] of Object.entries(keep)) ch.setAttribute(k, v);
      if (tag === 'FONT') { const n = doc.createElement('span'); n.setAttribute('style', ch.getAttribute('style') || ''); n.append(...ch.childNodes); ch.replaceWith(n); }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML;
}

// ---- Dialogs ----
function dialog({ title, text, input, inputValue = '', check, buttons }) {
  return new Promise((resolve) => {
    const ov = $('#dialog');
    $('#dlg-title').textContent = title || '';
    $('#dlg-text').textContent = text || '';
    $('#dlg-text').hidden = !text;
    const inp = $('#dlg-input');
    inp.hidden = !input; inp.value = inputValue; inp.placeholder = input || '';
    $('#dlg-check-wrap').hidden = !check;
    if (check) { $('#dlg-check').checked = !!check.value; $('#dlg-check-label').textContent = check.label; }
    const acts = $('#dlg-actions');
    acts.innerHTML = '';
    const done = (v) => { ov.hidden = true; document.removeEventListener('keydown', onKey, true); resolve(v); };
    const btns = buttons || [{ label: t('ok'), value: true, accent: true }, { label: t('cancel'), value: null }];
    btns.forEach(b => acts.append(h('button', {
      class: 'btn' + (b.accent ? ' accent' : '') + (b.danger ? ' danger' : ''),
      onclick: () => done(input ? (b.value ? inp.value.trim() : null) : (check ? { value: b.value, checked: $('#dlg-check').checked } : b.value))
    }, esc(b.label))));
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); done(input ? null : (btns.find(b => b.cancel)?.value ?? null)); }
      if (e.key === 'Enter' && (input || document.activeElement?.tagName !== 'BUTTON')) { e.preventDefault(); e.stopPropagation(); const a = btns.find(b => b.accent) || btns[0]; done(input ? (a.value ? inp.value.trim() : null) : a.value); }
    };
    document.addEventListener('keydown', onKey, true);
    ov.hidden = false;
    setTimeout(() => { if (input) { inp.focus(); inp.select(); } else acts.querySelector('.accent')?.focus(); }, 30);
  });
}
const promptText = (title, ph, value) => dialog({ title, input: ph || ' ', inputValue: value, buttons: [{ label: t('ok'), value: true, accent: true }, { label: t('cancel'), value: false }] });
const confirmBox = (title, text, okLabel, danger) => dialog({ title, text, buttons: [{ label: okLabel || t('ok'), value: true, accent: true, danger }, { label: t('cancel'), value: false, cancel: true }] });

// ---- Context / dropdown menu ----
let menuClose = null;
function showMenu(items, x, y, anchor) {
  const m = $('#ctxmenu');
  m.innerHTML = '';
  const close = () => { m.hidden = true; document.removeEventListener('mousedown', outside, true); document.removeEventListener('keydown', key, true); window.removeEventListener('blur', close); menuClose = null; };
  const outside = (e) => { if (!m.contains(e.target)) close(); };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  if (menuClose) menuClose();
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { m.append(h('div', { class: 'msep' })); continue; }
    if (it.colors) {
      const row = h('div', { class: 'colors' });
      it.colors.forEach(c => row.append(h('span', { class: c ? '' : 'none', style: c ? `background:${c}` : '', title: c || 'none', onclick: () => { close(); it.onPick(c); } })));
      m.append(row);
      continue;
    }
    const mi = h('div', { class: 'mi' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : '') },
      `${it.check !== undefined ? `<span class="chk">${it.check ? '✓' : ''}</span>` : (it.icon ? icon(it.icon) : '<span class="chk"></span>')}<span>${esc(it.label)}</span>${it.key ? `<span class="k">${esc(it.key)}</span>` : ''}`);
    mi.addEventListener('click', () => { close(); it.action && it.action(); });
    m.append(mi);
  }
  m.hidden = false;
  if (anchor) { const r = anchor.getBoundingClientRect(); x = document.documentElement.dir === 'rtl' ? r.right - m.offsetWidth : r.left; y = r.bottom + 4; }
  const w = m.offsetWidth, hh = m.offsetHeight;
  m.style.left = Math.max(4, Math.min(x, innerWidth - w - 4)) + 'px';
  m.style.top = Math.max(4, Math.min(y, innerHeight - hh - 4)) + 'px';
  setTimeout(() => { document.addEventListener('mousedown', outside, true); document.addEventListener('keydown', key, true); window.addEventListener('blur', close); }, 0);
  menuClose = close;
}

// ---- Toast ----
let toastTm;
function toast(text, actionLabel, action, ms = 4000) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>`;
  if (actionLabel) el.append(h('button', { class: 'btn small', onclick: () => { el.hidden = true; action(); } }, esc(actionLabel)));
  el.hidden = false;
  clearTimeout(toastTm);
  toastTm = setTimeout(() => { el.hidden = true; }, ms);
}

// ---- Tooltips ----
(function tooltips() {
  let tm, cur;
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest('[data-tip]');
    if (el === cur) return;
    cur = el; clearTimeout(tm); $('#tooltip').hidden = true;
    if (!el) return;
    tm = setTimeout(() => {
      const tip = $('#tooltip');
      tip.textContent = t(el.dataset.tip);
      tip.hidden = false;
      const r = el.getBoundingClientRect();
      tip.style.left = Math.max(4, Math.min(r.left + r.width / 2 - tip.offsetWidth / 2, innerWidth - tip.offsetWidth - 4)) + 'px';
      tip.style.top = (r.bottom + 6) + 'px';
    }, 550);
  });
  document.addEventListener('mousedown', () => { clearTimeout(tm); $('#tooltip').hidden = true; });
})();

// ---- Icons (emoji) & covers ----
const EMOJIS = ('📝 📒 📓 📔 📕 📗 📘 📙 📚 📖 🗒️ 🗂️ 📁 📂 📌 📍 📎 🖇️ ✏️ 🖊️ 🖌️ 🎨 🖼️ 🎬 🎥 🎞️ 📷 🎵 🎧 🎤 🎮 🕹️ 💡 🔥 ⭐ ✨ ⚡ 💎 🚀 🎯 🏆 🎁 🎉 ❤️ 💜 💙 💚 💛 🧡 🤍 ✅ ☑️ ❗ ❓ ⚠️ 🔒 🔑 🧠 💼 💰 💳 🧾 📈 📊 🗓️ ⏰ ⌛ 🏠 🏢 🕌 ✈️ 🚗 🌍 🌙 ☀️ 🌱 🌸 🍕 ☕ 🍰 🛒 🎓 🏋️ ⚽ 🐈 🐶 👤 👥 💬 📞 ✉️ 💻 📱 ⚙️ 🔧 🧪 🧩 🇹🇳').split(' ');
const COVERS = [
  'linear-gradient(135deg,#26307A,#121842)', 'linear-gradient(135deg,#FF8A65,#FF4F7B)', 'linear-gradient(135deg,#7B5CFF,#19B8FF)',
  'linear-gradient(135deg,#00C6A7,#1E4D92)', 'linear-gradient(135deg,#F7B733,#FC4A1A)', 'linear-gradient(135deg,#C9D6FF,#E2E2E2)',
  'linear-gradient(135deg,#0F2027,#2C5364)', 'linear-gradient(135deg,#FBD3E9,#BB377D)', 'linear-gradient(135deg,#a8e063,#56ab2f)',
  'linear-gradient(135deg,#ece9e6,#ffffff)'
];
function coverCss(cover) {
  if (!cover) return '';
  const m = /^gradient:(\d+)$/.exec(cover);
  if (m) return COVERS[+m[1]] || COVERS[0];
  return `url("${cover}") center/cover no-repeat`;
}
function showFloat(panel, anchor, x, y) {
  panel.hidden = false;
  if (anchor) { const r = anchor.getBoundingClientRect(); x = r.left; y = r.bottom + 6; }
  panel.style.left = Math.max(8, Math.min(x, innerWidth - panel.offsetWidth - 8)) + 'px';
  panel.style.top = Math.max(8, Math.min(y, innerHeight - panel.offsetHeight - 8)) + 'px';
  const off = (e) => { if (!panel.contains(e.target)) close(); };
  const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  const close = () => { panel.hidden = true; document.removeEventListener('mousedown', off, true); document.removeEventListener('keydown', key, true); };
  setTimeout(() => { document.addEventListener('mousedown', off, true); document.addEventListener('keydown', key, true); }, 0);
  return close;
}
function showEmojiPicker(anchor, onPick, x = 0, y = 0) {
  const p = $('#emoji-panel');
  p.innerHTML = '';
  const grid = h('div', { class: 'emoji-grid' });
  let close;
  EMOJIS.forEach(em => { const b = h('button', { class: 'emoji' }, em); b.addEventListener('mousedown', e => e.preventDefault()); b.onclick = () => { close(); onPick(em); }; grid.append(b); });
  const rm = h('button', { class: 'btn small' }, esc(t('removeIcon')));
  rm.onclick = () => { close(); onPick(''); };
  p.append(grid, rm);
  close = showFloat(p, anchor, x, y);
}
function showCoverPicker(anchor, onPick) {
  const p = $('#emoji-panel');
  p.innerHTML = '';
  let close;
  const up = h('button', { class: 'btn small' }, `${icon('image')}${esc(t('uploadImage'))}`);
  up.onclick = () => { close(); onPick('upload'); };
  const grid = h('div', { class: 'cover-grid' });
  COVERS.forEach((c, i) => { const b = h('button', { class: 'cover-sw', style: `background:${c}` }); b.onclick = () => { close(); onPick('gradient:' + i); }; grid.append(b); });
  const rm = h('button', { class: 'btn small' }, esc(t('removeCover')));
  rm.onclick = () => { close(); onPick(''); };
  p.append(up, grid, rm);
  close = showFloat(p, anchor);
}

// ---- Paper colors ----
const PAPERS = ['', '#ffffff', '#fdf6e3', '#fff4c2', '#e7f5ff', '#e6fcf5', '#fff0f6', '#f1f3f5', '#2b2b2b', '#1e2a44', '#14213d', '#0b0b0b'];
function hexToRgb(hx) { const m = /^#?([0-9a-f]{6})$/i.exec(hx || ''); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
function paperIsDark(hx) {
  const c = hexToRgb(hx); if (!c) return false;
  const [r, g, b] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35;
}
function showPaperPicker(anchor, current, onPick) {
  const p = $('#emoji-panel');
  p.innerHTML = '';
  let close;
  const grid = h('div', { class: 'paper-grid' });
  PAPERS.forEach(c => {
    const b = h('button', { class: 'paper-sw' + (c === (current || '') ? ' on' : '') + (c ? '' : ' auto'), style: c ? `background:${c}` : '', title: c || t('paperDefault') }, c ? '' : 'A');
    b.addEventListener('mousedown', e => e.preventDefault());
    b.onclick = () => { close(); onPick(c); };
    grid.append(b);
  });
  const custom = h('input', { type: 'color', value: current && /^#[0-9a-f]{6}$/i.test(current) ? current : '#ffffff' });
  custom.addEventListener('change', () => { close(); onPick(custom.value); });
  const row = h('label', { class: 'paper-custom' }, `<span>${esc(t('customColor'))}</span>`);
  row.append(custom);
  p.append(h('div', { class: 'fp-title' }, esc(t('paperColor'))), grid, row);
  close = showFloat(p, anchor);
}
