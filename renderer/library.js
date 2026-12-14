// TakeNote — notes library (grid / list, folders, pinned, recycle bin)
const NOTE_COLORS = ['', '#e81123', '#ff8c00', '#ffb900', '#107c10', '#00b7c3', '#0078d4', '#8764b8', '#e3008c', '#7a7574'];

const Library = {
  app: null,
  data: { notes: [], trash: [], folders: [], root: '' },
  filter: { type: 'all', folder: '' },
  query: '',

  init(app) {
    this.app = app;
    $('#lib-search').addEventListener('input', debounce((e) => { this.query = e.target.value.trim(); this.render(); }, 120));
    $('#btn-new-note').onclick = () => app.newNote(this.filter.type === 'folder' ? this.filter.folder : '');
    $('#btn-open-dir').onclick = () => tn.openPathExternal(this.data.root);
    $$('#view-seg .cmd').forEach(b => b.onclick = async () => { await app.setSettings({ libraryView: b.dataset.view }); this.render(); });
    $$('#show-seg .cmd').forEach(b => b.onclick = async () => { await app.setSettings({ libraryShow: b.dataset.show }); this.render(); });
    $('#btn-sort').onclick = (e) => showMenu([
      { label: t('sortUpdated'), check: app.settings.librarySort === 'updated', action: async () => { await app.setSettings({ librarySort: 'updated' }); this.render(); } },
      { label: t('sortCreated'), check: app.settings.librarySort === 'created', action: async () => { await app.setSettings({ librarySort: 'created' }); this.render(); } },
      { label: t('sortTitle'), check: app.settings.librarySort === 'title', action: async () => { await app.setSettings({ librarySort: 'title' }); this.render(); } }
    ], 0, 0, e.currentTarget);
    $('#lib-list').addEventListener('contextmenu', (e) => {
      if (e.target.closest('.card,.row')) return;
      e.preventDefault();
      if (this.filter.type === 'trash') return;
      showMenu([{ label: t('newNote'), icon: 'note_add', action: () => $('#btn-new-note').click() }, { label: t('newFolder'), icon: 'folder_add', action: () => this.newFolder() }], e.clientX, e.clientY);
    });
  },

  async refresh() {
    this.data = await tn.notes.list();
    if (this.filter.type === 'folder' && !this.data.folders.includes(this.filter.folder)) this.filter = { type: 'all', folder: '' };
    this.app.libraryDirty = false;
    this.renderNav();
    this.render();
  },

  renderNav() {
    const nav = $('#lib-nav');
    nav.innerHTML = '';
    const { notes, trash, folders } = this.data;
    const item = (type, folder, ico, label, count) => {
      const em = type === 'folder' ? this.folderIcon(folder) : '';
      const el = h('div', { class: 'nav-item' + (this.filter.type === type && (type !== 'folder' || this.filter.folder === folder) ? ' active' : '') },
        `${em ? `<span class="n-emoji">${esc(em)}</span>` : icon(ico)}<span class="n-label"><bdi>${esc(label)}</bdi></span><span class="n-count">${count ?? ''}</span>`);
      el.onclick = () => { this.filter = { type, folder }; this.renderNav(); this.render(); };
      if (type === 'folder' || type === 'all') {
        el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/tn-note')) { e.preventDefault(); el.classList.add('drop'); } });
        el.addEventListener('dragleave', () => el.classList.remove('drop'));
        el.addEventListener('drop', async (e) => {
          el.classList.remove('drop');
          const id = e.dataTransfer.getData('text/tn-note');
          if (id) { e.preventDefault(); await this.app.moveNote(id, type === 'folder' ? folder : ''); }
        });
      }
      if (type === 'folder') el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showMenu([
          { label: t('newNote'), icon: 'note_add', action: () => this.app.newNote(folder) },
          { label: t('rename'), icon: 'rename', action: () => this.renameFolder(folder) },
          { label: t('changeIcon'), icon: 'emoji', action: () => this.pickFolderIcon(folder, e.clientX, e.clientY) },
          { label: t('showInExplorer'), icon: 'folder_open', action: () => tn.openPathExternal(this.data.root + (this.data.root.includes('\\') ? '\\' : '/') + folder) },
          '-',
          { label: t('delete'), icon: 'delete', danger: true, action: () => this.deleteFolder(folder) }
        ], e.clientX, e.clientY);
      });
      nav.append(el);
    };
    item('all', '', 'notebook', t('allNotes'), notes.length);
    item('pinned', '', 'pin', t('pinned'), notes.filter(n => n.pinned).length);
    const head = h('div', { class: 'nav-head' }, `<span>${esc(t('folders'))}</span>`);
    const add = h('button', { 'data-tip': 'newFolder' }, icon('add'));
    add.onclick = () => this.newFolder();
    head.append(add);
    nav.append(head);
    folders.forEach(f => item('folder', f, 'folder', f, notes.filter(n => n.folder === f).length));
    nav.append(h('div', { class: 'nav-head' }, '<span></span>'));
    item('trash', '', 'delete', t('trash'), trash.length || '');
  },

  currentList() {
    const { notes, trash } = this.data;
    let list;
    switch (this.filter.type) {
      case 'pinned': list = notes.filter(n => n.pinned); break;
      case 'folder': list = notes.filter(n => n.folder === this.filter.folder); break;
      case 'trash': list = trash.slice(); break;
      default: list = notes.slice();
    }
    if (this.query) {
      const q = this.query.toLocaleLowerCase();
      list = list.filter(n => (n.title + '\n' + n.preview).toLocaleLowerCase().includes(q));
    }
    const s = this.app.settings.librarySort;
    const title = (n) => (n.title || n.preview || '').toLocaleLowerCase();
    list.sort((a, b) => s === 'title' ? title(a).localeCompare(title(b)) : s === 'created' ? b.created - a.created : (b.trashedAt || b.updated) - (a.trashedAt || a.updated));
    return list;
  },

  title() {
    switch (this.filter.type) {
      case 'pinned': return t('pinned');
      case 'folder': return this.filter.folder;
      case 'trash': return t('trash');
      default: return t('allNotes');
    }
  },

  render() {
    $('#lib-title').innerHTML = `<bdi>${esc(this.title())}</bdi>`;
    const view = this.app.settings.libraryView || 'grid';
    $$('#view-seg .cmd').forEach(b => b.classList.toggle('active', b.dataset.view === view));
    const box = $('#lib-list');
    box.innerHTML = '';
    const list = this.currentList();
    const isTrash = this.filter.type === 'trash';
    if (isTrash && list.length) {
      const bar = h('div', { class: 'lib-section' });
      const btn = h('button', { class: 'btn small danger' }, `${icon('delete_dismiss')}${esc(t('emptyTrash'))}`);
      btn.onclick = async () => { if (await confirmBox(t('emptyTrashTitle'), t('emptyTrashText'), t('emptyTrash'), true)) { await tn.notes.emptyTrash(); this.refresh(); } };
      bar.append(btn); box.append(bar);
    }
    const showMode = this.filter.type === 'all' && !this.query ? (this.app.settings.libraryShow || 'both') : 'notes';
    $('#show-seg').hidden = this.filter.type !== 'all';
    $$('#show-seg .cmd').forEach(b => b.classList.toggle('active', b.dataset.show === (this.app.settings.libraryShow || 'both')));
    if (!list.length && !(showMode !== 'notes' && this.data.folders.length)) {
      box.append(h('div', { class: 'empty' }, this.query ? `${icon('search')}<h3>${esc(t('noResults'))}</h3>`
        : isTrash ? `${icon('delete')}<h3>${esc(t('trashEmpty'))}</h3>`
        : `${icon('note')}<h3>${esc(t('emptyTitle'))}</h3><div>${esc(t('emptyText'))}</div>`));
      return;
    }
    const groups = [];
    const show = this.filter.type === 'all' && !this.query ? (this.app.settings.libraryShow || 'both') : 'notes';
    if (show !== 'notes' && this.data.folders.length) {
      box.append(h('div', { class: 'lib-section' }, `${icon('folder')}${esc(t('folders'))}`));
      const fw = h('div', { class: view === 'grid' ? 'grid folders' : 'rows' });
      this.data.folders.forEach(f => fw.append(this.folderCard(f, view)));
      box.append(fw);
    }
    if (show === 'folders') return;
    if (this.filter.type === 'all' && !this.query) {
      const pins = list.filter(n => n.pinned), rest = list.filter(n => !n.pinned);
      if (pins.length) groups.push({ label: t('pinned'), ico: 'pin', items: pins });
      groups.push({ label: pins.length ? t('others') : '', items: rest });
    } else groups.push({ label: '', items: list });
    for (const g of groups) {
      if (!g.items.length) continue;
      if (g.label) box.append(h('div', { class: 'lib-section' }, `${g.ico ? icon(g.ico) : ''}${esc(g.label)}`));
      const wrap = h('div', { class: view === 'grid' ? 'grid' : 'rows' });
      g.items.forEach(n => wrap.append(view === 'grid' ? this.card(n) : this.row(n)));
      box.append(wrap);
    }
  },

  folderIcon(f) { return ((this.data.folderMeta || {})[f] || {}).icon || ''; },
  async pickFolderIcon(folder, x, y) {
    showEmojiPicker(null, async (em) => { await tn.folders.setMeta(folder, { icon: em }); this.refresh(); }, x, y);
  },
  folderCard(f, view) {
    const notes = this.data.notes.filter(n => n.folder === f);
    const em = this.folderIcon(f);
    const el = h('div', { class: view === 'grid' ? 'fcard' : 'row' });
    if (view === 'grid') {
      const thumbs = notes.filter(n => n.cover || n.thumb).slice(0, 3);
      el.innerHTML = `<div class="f-ico">${em ? esc(em) : icon('folder')}</div><div class="f-main"><div class="f-name" dir="auto">${esc(f)}</div><div class="f-count">${esc(notes.length === 1 ? t('itemsCount1') : t('itemsCount', notes.length))}</div></div>`;
      if (thumbs.length) { const tw = h('div', { class: 'f-thumbs' }); thumbs.forEach(n => tw.append(h('span', { style: `background:${n.cover ? coverCss(n.cover) : `url("${n.thumb}") center/cover`}` }))); el.append(tw); }
    } else {
      el.innerHTML = `<div class="r-ico">${em ? `<span class="r-emoji">${esc(em)}</span>` : icon('folder')}</div><div class="r-main"><div class="r-title" dir="auto">${esc(f)}</div></div><div class="r-meta">${esc(notes.length === 1 ? t('itemsCount1') : t('itemsCount', notes.length))}</div>`;
    }
    el.onclick = () => { this.filter = { type: 'folder', folder: f }; this.renderNav(); this.render(); };
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.$navMenu(f, e); });
    el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/tn-note')) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', async (e) => { el.classList.remove('drop'); const id = e.dataTransfer.getData('text/tn-note'); if (id) { e.preventDefault(); await this.app.moveNote(id, f); } });
    return el;
  },
  $navMenu(folder, e) {
    showMenu([
      { label: t('open'), icon: 'open', action: () => { this.filter = { type: 'folder', folder }; this.renderNav(); this.render(); } },
      { label: t('newNote'), icon: 'note_add', action: () => this.app.newNote(folder) },
      { label: t('rename'), icon: 'rename', action: () => this.renameFolder(folder) },
      { label: t('changeIcon'), icon: 'emoji', action: () => this.pickFolderIcon(folder, e.clientX, e.clientY) },
      '-',
      { label: t('delete'), icon: 'delete', danger: true, action: () => this.deleteFolder(folder) }
    ], e.clientX, e.clientY);
  },

  displayTitle(n) {
    if (n.title) return n.title;
    const first = (n.preview || '').split('\n').map(s => s.trim()).find(Boolean);
    return first ? first.slice(0, 60) : t('untitled');
  },
  previewText(n) {
    let p = n.preview || '';
    if (!n.title) { const lines = p.split('\n'); const i = lines.findIndex(l => l.trim()); if (i >= 0) lines.splice(i, 1); p = lines.join('\n'); }
    return p.replace(/\n{2,}/g, '\n').trim();
  },

  wire(el, n) {
    el.addEventListener('click', () => n.trashed ? null : this.app.openNote(n.id));
    el.addEventListener('dblclick', () => n.trashed ? this.restore(n) : null);
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.noteMenu(n, e.clientX, e.clientY); });
    if (!n.trashed) {
      el.draggable = true;
      el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/tn-note', n.id); e.dataTransfer.effectAllowed = 'move'; });
    }
  },

  card(n) {
    const el = h('div', { class: 'card' });
    if (n.color) el.append(h('div', { class: 'c-color', style: `background:${n.color}` }));
    if (n.cover) el.append(h('div', { class: 'c-thumb', style: `background:${coverCss(n.cover)}` }));
    else if (n.thumb) el.append(h('div', { class: 'c-thumb' + (n.hasSketch ? ' sketch' : ''), style: `background-image:url("${n.thumb}")` }));
    if (n.icon) el.append(h('div', { class: 'c-icon' + (n.cover || n.thumb ? ' on-cover' : '') }, esc(n.icon)));
    const body = h('div', { class: 'c-body' + (n.icon && !(n.cover || n.thumb) ? ' with-icon' : '') });
    body.append(h('div', { class: 'c-title', dir: 'auto' }, esc(this.displayTitle(n))));
    body.append(h('div', { class: 'c-prev' }, this.previewText(n).split('\n').slice(0, 8).map(l => `<div dir="auto">${esc(l) || '&nbsp;'}</div>`).join('')));
    const meta = [];
    meta.push(esc(fmtDate(n.trashedAt || n.updated, false)));
    if (n.folder && this.filter.type !== 'folder') meta.push(`${icon('folder')}${esc(n.folder)}`);
    body.append(h('div', { class: 'c-meta' }, meta.join(' <span>·</span> ')));
    el.append(body);
    if (n.pinned && !n.trashed) el.append(h('div', { class: 'c-pin' }, icon('pin')));
    this.wire(el, n);
    return el;
  },

  row(n) {
    const el = h('div', { class: 'row' });
    if (n.color) el.append(h('div', { class: 'c-color', style: `background:${n.color}` }));
    el.append(h('div', { class: 'r-ico', style: n.icon ? '' : (n.cover ? `background:${coverCss(n.cover)}` : (n.thumb ? `background-image:url("${n.thumb}")` : '')) }, n.icon ? `<span class="r-emoji">${esc(n.icon)}</span>` : (n.cover || n.thumb ? '' : icon('note'))));
    const main = h('div', { class: 'r-main' });
    main.append(h('div', { class: 'r-title', dir: 'auto' }, esc(this.displayTitle(n))));
    main.append(h('div', { class: 'r-prev', dir: 'auto' }, esc(this.previewText(n).replace(/\n/g, '  '))));
    el.append(main);
    el.append(h('div', { class: 'r-meta' }, `${n.pinned && !n.trashed ? icon('pin') : ''}${n.folder && this.filter.type !== 'folder' ? `<span>${esc(n.folder)}</span>` : ''}<span>${esc(fmtDate(n.trashedAt || n.updated))}</span>`));
    this.wire(el, n);
    return el;
  },

  noteMenu(n, x, y) {
    if (n.trashed) {
      showMenu([
        { label: t('restore'), icon: 'arrow_reset', action: () => this.restore(n) },
        { label: t('deleteForever'), icon: 'delete_dismiss', danger: true, action: async () => { if (await confirmBox(t('deleteForever'), t('deleteForeverText'), t('delete'), true)) { await tn.notes.deleteForever(n.id); this.refresh(); } } }
      ], x, y);
      return;
    }
    showMenu([
      { label: t('open'), icon: 'open', action: () => this.app.openNote(n.id) },
      { label: n.pinned ? t('unpin') : t('pin'), icon: n.pinned ? 'pin_off' : 'pin', action: () => this.app.setNoteProps(n.id, { pinned: !n.pinned }) },
      { label: t('moveTo') + '…', icon: 'folder_arrow_right', action: () => this.app.moveNoteMenu(n.id, null, null, x, y) },
      { label: t('duplicate'), icon: 'copy', action: async () => { await tn.notes.duplicate(n.id); this.refresh(); } },
      { label: t('showInExplorer'), icon: 'folder_open', action: () => tn.showItem(n.path) },
      '-',
      { colors: NOTE_COLORS, onPick: (c) => this.app.setNoteProps(n.id, { color: c }) },
      '-',
      { label: t('delete'), icon: 'delete', danger: true, action: () => this.app.trashNote(n.id) }
    ], x, y);
  },

  async restore(n) { await tn.notes.restore(n.id); this.refresh(); },
  async newFolder() {
    const name = await promptText(t('newFolder'), t('folderName'), '');
    if (!name) return;
    const f = await tn.folders.create(name);
    this.filter = { type: 'folder', folder: f };
    this.refresh();
  },
  async renameFolder(folder) {
    const name = await promptText(t('rename'), t('folderName'), folder);
    if (!name || name === folder) return;
    try {
      await this.app.flushAll();
      const nn = await tn.folders.rename(folder, name);
      if (this.filter.folder === folder) this.filter.folder = nn;
      this.app.forEachNoteEditor(ed => { if (ed.note.folder === folder) ed.note.folder = nn; ed.renderMeta(); });
      this.refresh();
    } catch (e) { toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
  },
  async deleteFolder(folder) {
    if (!(await confirmBox(t('deleteFolderTitle'), t('deleteFolderText', folder), t('delete'), true))) return;
    await this.app.flushAll();
    const affected = this.data.notes.filter(n => n.folder === folder).map(n => n.id);
    this.app.closeNoteTabs(affected);
    await tn.folders.remove(folder);
    this.refresh();
  }
};
