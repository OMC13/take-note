// TakeNote — notes library (grid / list, folders & groups, pinned, recycle bin, multi-select)
const NOTE_COLORS = ['', '#e81123', '#ff8c00', '#ffb900', '#107c10', '#00b7c3', '#0078d4', '#8764b8', '#e3008c', '#7a7574'];

const Library = {
  app: null,
  data: { notes: [], trash: [], folders: [], folderMeta: {}, groups: [], root: '' },
  filter: { type: 'all', folder: '' },
  query: '',
  sel: new Set(),          // 'n:<id>' or 'f:<folder>'
  lastSel: null,
  collapsed: new Set(),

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
      if (e.target.closest('.card,.row,.fcard,.group-head')) return;
      e.preventDefault();
      if (this.filter.type === 'trash') return;
      showMenu([
        { label: t('newNote'), icon: 'note_add', action: () => $('#btn-new-note').click() },
        { label: t('newFolder'), icon: 'folder_add', action: () => this.newFolder(this.filter.type === 'group' ? this.filter.group : '') },
        { label: t('newGroup'), icon: 'apps', action: () => this.newGroup() },
        '-',
        { label: t('selectAll'), key: 'Ctrl+A', action: () => this.selectAll() }
      ], e.clientX, e.clientY);
    });
    $('#lib-list').addEventListener('mousedown', (e) => { if (e.target.id === 'lib-list' && this.sel.size && !e.ctrlKey) this.clearSel(); });
    document.addEventListener('keydown', (e) => {
      if (this.app.view !== 'library' || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
      if (!$('#dialog').hidden) return;
      if (e.key === 'Escape' && this.sel.size) { this.clearSel(); }
      if (e.ctrlKey && e.key.toLowerCase() === 'a') { e.preventDefault(); this.selectAll(); }
      if (e.key === 'Delete' && this.sel.size) { e.preventDefault(); this.bulkDelete(); }
    });
  },

  async refresh() {
    this.data = await tn.notes.list();
    this.data.groups = this.data.groups || [];
    this.data.folderMeta = this.data.folderMeta || {};
    if (this.filter.type === 'folder' && !this.data.folders.includes(this.filter.folder)) this.filter = { type: 'all', folder: '' };
    if (this.filter.type === 'group' && !this.group(this.filter.group)) this.filter = { type: 'all', folder: '' };
    for (const k of Array.from(this.sel)) if (!this.keyExists(k)) this.sel.delete(k);
    this.app.libraryDirty = false;
    this.renderNav();
    this.render();
  },

  // ------------------------------------------------ helpers
  fmeta(f) { return (this.data.folderMeta || {})[f] || {}; },
  folderIcon(f) { return this.fmeta(f).icon || ''; },
  group(id) { return this.data.groups.find(g => g.id === id); },
  folderGroup(f) { const g = this.fmeta(f).group; return g && this.group(g) ? g : ''; },
  foldersOf(gid) { return this.data.folders.filter(f => this.folderGroup(f) === gid); },
  countIn(f) { return this.data.notes.filter(n => n.folder === f).length; },
  countText(n) { return n === 1 ? t('itemsCount1') : t('itemsCount', n); },
  keyExists(k) { return k.startsWith('n:') ? this.data.notes.concat(this.data.trash).some(n => 'n:' + n.id === k) : this.data.folders.includes(k.slice(2)); },
  setFilter(f) { this.filter = f; this.clearSel(false); this.renderNav(); this.render(); },
  folderPath(f) { return this.data.root + (this.data.root.includes('\\') ? '\\' : '/') + f; },

  // ------------------------------------------------ sidebar
  renderNav() {
    const nav = $('#lib-nav');
    nav.innerHTML = '';
    const { notes, trash } = this.data;
    const f = this.filter;
    const item = (opts) => {
      const { active, ico, emoji, label, count, onClick, onMenu, dropFolder, indent, chevron } = opts;
      const el = h('div', { class: 'nav-item' + (active ? ' active' : '') + (indent ? ' indent' : '') },
        `${chevron != null ? `<span class="chev${chevron ? '' : ' closed'}">${icon('chevron_right')}</span>` : ''}${emoji ? `<span class="n-emoji">${esc(emoji)}</span>` : icon(ico)}<span class="n-label"><bdi>${esc(label)}</bdi></span><span class="n-count">${count ?? ''}</span>`);
      el.onclick = (e) => { if (e.target.closest('.chev')) { opts.onChevron && opts.onChevron(); return; } onClick(); };
      if (onMenu) el.addEventListener('contextmenu', (e) => { e.preventDefault(); onMenu(e); });
      if (dropFolder != null) this.makeDrop(el, dropFolder);
      nav.append(el);
      return el;
    };
    item({ active: f.type === 'all', ico: 'notebook', label: t('allNotes'), count: notes.length, onClick: () => this.setFilter({ type: 'all' }), dropFolder: '' });
    item({ active: f.type === 'pinned', ico: 'pin', label: t('pinned'), count: notes.filter(n => n.pinned).length, onClick: () => this.setFilter({ type: 'pinned' }) });
    const head = h('div', { class: 'nav-head' }, `<span>${esc(t('folders'))}</span>`);
    const btns = h('span', { class: 'nav-head-btns' });
    const addG = h('button', { 'data-tip': 'newGroup' }, icon('apps')); addG.onclick = () => this.newGroup();
    const addF = h('button', { 'data-tip': 'newFolder' }, icon('folder_add')); addF.onclick = () => this.newFolder();
    btns.append(addG, addF); head.append(btns);
    nav.append(head);
    const folderItem = (name, indent) => item({
      active: f.type === 'folder' && f.folder === name, ico: 'folder', emoji: this.folderIcon(name), label: name, count: this.countIn(name), indent,
      onClick: () => this.setFilter({ type: 'folder', folder: name }), onMenu: (e) => this.folderMenu(name, e.clientX, e.clientY), dropFolder: name
    });
    for (const g of this.data.groups) {
      const open = !this.collapsed.has(g.id);
      const fs = this.foldersOf(g.id);
      item({
        active: f.type === 'group' && f.group === g.id, ico: 'apps', emoji: g.icon, label: g.name, count: fs.reduce((a, x) => a + this.countIn(x), 0), chevron: open,
        onChevron: () => { open ? this.collapsed.add(g.id) : this.collapsed.delete(g.id); this.renderNav(); },
        onClick: () => this.setFilter({ type: 'group', group: g.id }), onMenu: (e) => this.groupMenu(g, e.clientX, e.clientY)
      });
      if (open) fs.forEach(x => folderItem(x, true));
    }
    this.data.folders.filter(x => !this.folderGroup(x)).forEach(x => folderItem(x, false));
    nav.append(h('div', { class: 'nav-head' }, '<span></span>'));
    item({ active: f.type === 'trash', ico: 'delete', label: t('trash'), count: trash.length || '', onClick: () => this.setFilter({ type: 'trash' }) });
  },

  makeDrop(el, folder) {
    el.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('text/tn-note')) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', async (e) => {
      el.classList.remove('drop');
      const id = e.dataTransfer.getData('text/tn-note');
      if (!id) return;
      e.preventDefault();
      const ids = this.sel.has('n:' + id) ? this.selectedNotes() : [id];
      for (const x of ids) await this.app.moveNote(x, folder, true);
      this.clearSel(false);
      this.refresh();
    });
  },

  // ------------------------------------------------ menus
  folderMenu(folder, x, y) {
    if (this.sel.size > 1 && this.sel.has('f:' + folder)) return this.bulkMenu(x, y);
    const cur = this.folderGroup(folder);
    showMenu([
      { label: t('open'), icon: 'open', action: () => this.setFilter({ type: 'folder', folder }) },
      { label: t('newNote'), icon: 'note_add', action: () => this.app.newNote(folder) },
      '-',
      { label: t('rename'), icon: 'rename', action: () => this.renameFolder(folder) },
      { label: t('changeIcon'), icon: 'emoji', action: () => showEmojiPicker(null, async (em) => { await tn.folders.setMeta(folder, { icon: em }); this.refresh(); }, x, y) },
      { label: this.fmeta(folder).cover ? t('changeCover') : t('addCover'), icon: 'image', action: () => this.pickCover(null, 'folders', async (c) => { await tn.folders.setMeta(folder, { cover: c }); this.refresh(); }, x, y) },
      { label: t('moveToGroup') + '…', icon: 'apps', action: () => this.groupPickMenu([folder], x, y) },
      cur ? { label: t('removeFromGroup'), action: async () => { await tn.folders.setMeta(folder, { group: '' }); this.refresh(); } } : null,
      { label: t('showInExplorer'), icon: 'folder_open', action: () => tn.openPathExternal(this.folderPath(folder)) },
      { label: t('select'), icon: 'checkbox_checked', action: () => this.toggleSel('f:' + folder) },
      '-',
      { label: t('delete'), icon: 'delete', danger: true, action: () => this.deleteFolder(folder) }
    ], x, y);
  },
  groupMenu(g, x, y) {
    showMenu([
      { label: t('open'), icon: 'open', action: () => this.setFilter({ type: 'group', group: g.id }) },
      { label: t('newFolder'), icon: 'folder_add', action: () => this.newFolder(g.id) },
      '-',
      { label: t('rename'), icon: 'rename', action: () => this.renameGroup(g) },
      { label: t('changeIcon'), icon: 'emoji', action: () => showEmojiPicker(null, (em) => this.updateGroup(g.id, { icon: em }), x, y) },
      { label: g.cover ? t('changeCover') : t('addCover'), icon: 'image', action: () => this.pickCover(null, 'groups', (c) => this.updateGroup(g.id, { cover: c }), x, y) },
      '-',
      { label: t('deleteGroup'), icon: 'delete', danger: true, action: () => this.deleteGroup(g) }
    ], x, y);
  },
  groupPickMenu(folders, x, y) {
    const go = async (gid) => { for (const f of folders) await tn.folders.setMeta(f, { group: gid }); this.clearSel(false); this.refresh(); };
    showMenu([
      { label: t('noGroup'), icon: 'folder', action: () => go('') },
      ...this.data.groups.map(g => ({ label: (g.icon ? g.icon + '  ' : '') + g.name, icon: g.icon ? null : 'apps', action: () => go(g.id) })),
      '-',
      { label: t('newGroup') + '…', icon: 'add', action: async () => { const g = await this.newGroup(true); if (g) go(g.id); } }
    ], x, y);
  },
  pickCover(anchor, bucket, cb, x, y) {
    const panelAnchor = anchor || { getBoundingClientRect: () => ({ left: x, bottom: y, right: x, top: y }) };
    showCoverPicker(panelAnchor, async (v) => {
      if (v === 'upload') {
        const files = await tn.pickImages();
        if (!files.length) return;
        v = await tn.assets.saveFile(bucket, files[0]);
      }
      cb(v);
    });
  },

  // ------------------------------------------------ groups
  async saveGroups() { await tn.groups.save(this.data.groups); },
  async newGroup(silent) {
    const name = await promptText(t('newGroup'), t('groupName'), '');
    if (!name) return null;
    const g = { id: 'g' + Date.now().toString(36), name, icon: '', cover: '' };
    this.data.groups.push(g);
    await this.saveGroups();
    if (!silent) this.filter = { type: 'group', group: g.id };
    await this.refresh();
    return g;
  },
  async updateGroup(id, patch) { Object.assign(this.group(id), patch); await this.saveGroups(); this.refresh(); },
  async renameGroup(g) { const n = await promptText(t('rename'), t('groupName'), g.name); if (n) this.updateGroup(g.id, { name: n }); },
  async deleteGroup(g) {
    if (!(await confirmBox(t('deleteGroup'), t('deleteGroupText', g.name), t('delete'), true))) return;
    for (const f of this.foldersOf(g.id)) await tn.folders.setMeta(f, { group: '' });
    this.data.groups = this.data.groups.filter(x => x.id !== g.id);
    await this.saveGroups();
    if (this.filter.group === g.id) this.filter = { type: 'all' };
    this.refresh();
  },

  // ------------------------------------------------ selection
  toggleSel(k, range) {
    if (range && this.lastSel) {
      const keys = $$('#lib-list [data-key]').map(e => e.dataset.key);
      const a = keys.indexOf(this.lastSel), b = keys.indexOf(k);
      if (a >= 0 && b >= 0) { for (let i = Math.min(a, b); i <= Math.max(a, b); i++) this.sel.add(keys[i]); this.updateSelUI(); return; }
    }
    this.sel.has(k) ? this.sel.delete(k) : this.sel.add(k);
    this.lastSel = k;
    this.updateSelUI();
  },
  selectAll() { $$('#lib-list [data-key]').forEach(e => this.sel.add(e.dataset.key)); this.updateSelUI(); },
  clearSel(update = true) { this.sel.clear(); this.lastSel = null; if (update) this.updateSelUI(); else { $('#bulk-bar').hidden = true; $('#lib-list').classList.remove('selecting'); } },
  selectedNotes() { return Array.from(this.sel).filter(k => k.startsWith('n:')).map(k => k.slice(2)); },
  selectedFolders() { return Array.from(this.sel).filter(k => k.startsWith('f:')).map(k => k.slice(2)); },
  updateSelUI() {
    $$('#lib-list [data-key]').forEach(e => e.classList.toggle('selected', this.sel.has(e.dataset.key)));
    $('#lib-list').classList.toggle('selecting', this.sel.size > 0);
    const bar = $('#bulk-bar');
    if (!this.sel.size) { bar.hidden = true; return; }
    const ns = this.selectedNotes(), fs = this.selectedFolders();
    bar.innerHTML = `<span class="b-count">${esc(t('selectedCount', this.sel.size))}</span>`;
    const btn = (ico, label, fn, danger) => { const b = h('button', { class: 'btn small' + (danger ? ' danger' : '') }, `${icon(ico)}${esc(label)}`); b.onclick = (e) => fn(e); bar.append(b); };
    const trash = this.filter.type === 'trash';
    if (ns.length && !fs.length && !trash) {
      btn('folder_arrow_right', t('moveTo'), (e) => this.bulkMoveMenu(e));
      btn('pin', t('pin'), () => this.bulkPin());
    }
    if (fs.length && !ns.length) btn('apps', t('moveToGroup'), (e) => { const r = e.currentTarget.getBoundingClientRect(); this.groupPickMenu(fs, r.left, r.top - 8); });
    if (trash) btn('arrow_reset', t('restore'), () => this.bulkRestore());
    btn('delete', trash ? t('deleteForever') : t('delete'), () => this.bulkDelete(), true);
    const x = h('button', { class: 'cmd icon', 'data-tip': 'clearSelection' }, icon('dismiss')); x.onclick = () => this.clearSel(); bar.append(x);
    bar.hidden = false;
  },
  bulkMenu(x, y) {
    const ns = this.selectedNotes(), fs = this.selectedFolders();
    const trash = this.filter.type === 'trash';
    showMenu([
      ns.length && !fs.length && !trash ? { label: t('moveTo') + '…', icon: 'folder_arrow_right', action: () => this.bulkMoveMenu(null, x, y) } : null,
      ns.length && !fs.length && !trash ? { label: t('pin'), icon: 'pin', action: () => this.bulkPin() } : null,
      fs.length && !ns.length ? { label: t('moveToGroup') + '…', icon: 'apps', action: () => this.groupPickMenu(fs, x, y) } : null,
      trash ? { label: t('restore'), icon: 'arrow_reset', action: () => this.bulkRestore() } : null,
      { label: (trash ? t('deleteForever') : t('delete')) + ` (${this.sel.size})`, icon: 'delete', danger: true, action: () => this.bulkDelete() },
      { label: t('clearSelection'), icon: 'dismiss', action: () => this.clearSel() }
    ], x, y);
  },
  bulkMoveMenu(e, x = 0, y = 0) {
    const ids = this.selectedNotes();
    const go = async (f) => { for (const id of ids) await this.app.moveNote(id, f, true); this.clearSel(false); this.refresh(); };
    if (e) { const r = e.currentTarget.getBoundingClientRect(); x = r.left; y = r.top - 8; }
    showMenu([
      { label: t('noFolder'), icon: 'notebook', action: () => go('') },
      ...this.data.folders.map(f => ({ label: (this.folderIcon(f) ? this.folderIcon(f) + '  ' : '') + f, icon: this.folderIcon(f) ? null : 'folder', action: () => go(f) }))
    ], x, y);
  },
  async bulkPin() { for (const id of this.selectedNotes()) await this.app.setNoteProps(id, { pinned: true }, true); this.clearSel(false); this.refresh(); },
  async bulkRestore() { for (const id of this.selectedNotes()) await tn.notes.restore(id); this.clearSel(false); this.refresh(); },
  async bulkDelete() {
    const ns = this.selectedNotes(), fs = this.selectedFolders();
    if (this.filter.type === 'trash') {
      if (!(await confirmBox(t('deleteForever'), t('deleteForeverText'), t('delete'), true))) return;
      for (const id of ns) await tn.notes.deleteForever(id);
    } else {
      if (fs.length && !(await confirmBox(t('deleteFolderTitle'), t('deleteFolderText', fs.join('، ')), t('delete'), true))) return;
      await this.app.flushAll();
      for (const id of ns) { this.app.closeNoteTabs([id]); await tn.notes.trash(id); }
      for (const f of fs) { this.app.closeNoteTabs(this.data.notes.filter(n => n.folder === f).map(n => n.id)); await tn.folders.remove(f); }
      if (ns.length) toast(t('movedToTrash'));
    }
    this.clearSel(false);
    this.refresh();
  },
  attachSelect(el, key, open) {
    el.dataset.key = key;
    const box = h('span', { class: 'sel-box', role: 'checkbox' }, icon('checkbox_checked'));
    box.addEventListener('click', (e) => { e.stopPropagation(); this.toggleSel(key, e.shiftKey); });
    el.append(box);
    el.addEventListener('click', (e) => {
      if (e.ctrlKey || e.shiftKey || this.sel.size) { e.preventDefault(); this.toggleSel(key, e.shiftKey); return; }
      open();
    });
    if (this.sel.has(key)) el.classList.add('selected');
  },

  // ------------------------------------------------ main list
  currentList() {
    const { notes, trash } = this.data;
    let list;
    switch (this.filter.type) {
      case 'pinned': list = notes.filter(n => n.pinned); break;
      case 'folder': list = notes.filter(n => n.folder === this.filter.folder); break;
      case 'group': { const fs = this.foldersOf(this.filter.group); list = notes.filter(n => fs.includes(n.folder)); break; }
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
      case 'folder': return (this.folderIcon(this.filter.folder) ? this.folderIcon(this.filter.folder) + ' ' : '') + this.filter.folder;
      case 'group': { const g = this.group(this.filter.group); return g ? (g.icon ? g.icon + ' ' : '') + g.name : ''; }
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
    // banner for folders / groups with a cover
    const cov = this.filter.type === 'folder' ? this.fmeta(this.filter.folder).cover : this.filter.type === 'group' ? (this.group(this.filter.group) || {}).cover : '';
    $('#lib-banner').hidden = !cov;
    $('#lib-banner').style.background = coverCss(cov);
    const list = this.currentList();
    const isTrash = this.filter.type === 'trash';
    if (isTrash && list.length) {
      const bar = h('div', { class: 'lib-section' });
      const btn = h('button', { class: 'btn small danger' }, `${icon('delete_dismiss')}${esc(t('emptyTrash'))}`);
      btn.onclick = async () => { if (await confirmBox(t('emptyTrashTitle'), t('emptyTrashText'), t('emptyTrash'), true)) { await tn.notes.emptyTrash(); this.refresh(); } };
      bar.append(btn); box.append(bar);
    }
    const isAll = this.filter.type === 'all' && !this.query;
    let show = isAll ? (this.app.settings.libraryShow || 'both') : this.filter.type === 'group' && !this.query ? 'both' : 'notes';
    if (show === 'folders' && !this.data.folders.length && !this.data.groups.length) show = 'both'; // nothing to show: don't hide the notes
    $('#show-seg').hidden = this.filter.type !== 'all';
    $$('#show-seg .cmd').forEach(b => b.classList.toggle('active', b.dataset.show === (this.app.settings.libraryShow || 'both')));

    let shownFolders = 0;
    if (show !== 'notes') {
      const sections = [];
      if (this.filter.type === 'group') sections.push({ folders: this.foldersOf(this.filter.group) });
      else {
        for (const g of this.data.groups) sections.push({ g, folders: this.foldersOf(g.id) });
        sections.push({ label: t('folders'), folders: this.data.folders.filter(f => !this.folderGroup(f)) });
      }
      for (const sct of sections) {
        if (!sct.folders.length && !sct.g) continue;
        if (sct.g) box.append(this.groupHead(sct.g, sct.folders));
        else if (sct.label) box.append(h('div', { class: 'lib-section' }, `${icon('folder')}${esc(sct.label)}`));
        if (!sct.folders.length) continue;
        const fw = h('div', { class: view === 'grid' ? 'grid folders' : 'rows' });
        sct.folders.forEach(f => fw.append(this.folderCard(f, view)));
        box.append(fw);
        shownFolders += sct.folders.length;
      }
    }
    if (!list.length && !shownFolders && !(show !== 'notes' && this.data.groups.length)) {
      box.append(h('div', { class: 'empty' }, this.query ? `${icon('search')}<h3>${esc(t('noResults'))}</h3>`
        : isTrash ? `${icon('delete')}<h3>${esc(t('trashEmpty'))}</h3>`
        : `${icon('note')}<h3>${esc(t('emptyTitle'))}</h3><div>${esc(t('emptyText'))}</div>`));
      this.updateSelUI();
      return;
    }
    if (show === 'folders' && list.length) {
      const hint = h('div', { class: 'lib-hint' }, `${icon('info')}<span>${esc(t('notesHidden', list.length))}</span>`);
      const b = h('button', { class: 'btn small' }, esc(t('showBoth')));
      b.onclick = async () => { await this.app.setSettings({ libraryShow: 'both' }); this.render(); };
      hint.append(b); box.append(hint);
    }
    if (show !== 'folders') {
      const groups = [];
      if (isAll) {
        const pins = list.filter(n => n.pinned), rest = list.filter(n => !n.pinned);
        if (pins.length) groups.push({ label: t('pinned'), ico: 'pin', items: pins });
        groups.push({ label: pins.length || shownFolders ? t('notes') : '', ico: 'note', items: rest });
      } else groups.push({ label: shownFolders ? t('notes') : '', ico: 'note', items: list });
      for (const g of groups) {
        if (!g.items.length) continue;
        if (g.label) box.append(h('div', { class: 'lib-section' }, `${g.ico ? icon(g.ico) : ''}${esc(g.label)}`));
        const wrap = h('div', { class: view === 'grid' ? 'grid' : 'rows' });
        g.items.forEach(n => wrap.append(view === 'grid' ? this.card(n) : this.row(n)));
        box.append(wrap);
      }
    }
    this.updateSelUI();
  },

  groupHead(g, folders) {
    const el = h('div', { class: 'group-head' + (g.cover ? ' with-cover' : '') });
    if (g.cover) el.append(h('div', { class: 'gh-cover', style: `background:${coverCss(g.cover)}` }));
    el.append(h('div', { class: 'gh-row' }, `<span class="gh-ico">${g.icon ? esc(g.icon) : icon('apps')}</span><span class="gh-name" dir="auto">${esc(g.name)}</span><span class="gh-count">${folders.length} · ${esc(t('folders'))}</span>`));
    el.onclick = () => this.setFilter({ type: 'group', group: g.id });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.groupMenu(g, e.clientX, e.clientY); });
    return el;
  },

  folderCard(f, view) {
    const notes = this.data.notes.filter(n => n.folder === f);
    const em = this.folderIcon(f);
    const cover = this.fmeta(f).cover;
    const el = h('div', { class: view === 'grid' ? 'fcard' + (cover ? ' with-cover' : '') : 'row' });
    if (view === 'grid') {
      if (cover) el.append(h('div', { class: 'f-cover', style: `background:${coverCss(cover)}` }));
      const main = h('div', { class: 'f-body' });
      main.innerHTML = `<div class="f-ico">${em ? esc(em) : icon('folder')}</div><div class="f-main"><div class="f-name" dir="auto">${esc(f)}</div><div class="f-count">${esc(this.countText(notes.length))}</div></div>`;
      const thumbs = notes.filter(n => n.cover || n.thumb).slice(0, 3);
      if (thumbs.length && !cover) { const tw = h('div', { class: 'f-thumbs' }); thumbs.forEach(n => tw.append(h('span', { style: `background:${n.cover ? coverCss(n.cover) : `url("${n.thumb}") center/cover`}` }))); main.append(tw); }
      el.append(main);
    } else {
      el.innerHTML = `<div class="r-ico" style="${cover ? `background:${coverCss(cover)}` : ''}">${em ? `<span class="r-emoji">${esc(em)}</span>` : (cover ? '' : icon('folder'))}</div><div class="r-main"><div class="r-title" dir="auto">${esc(f)}</div></div><div class="r-meta">${esc(this.countText(notes.length))}</div>`;
    }
    this.attachSelect(el, 'f:' + f, () => this.setFilter({ type: 'folder', folder: f }));
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.folderMenu(f, e.clientX, e.clientY); });
    this.makeDrop(el, f);
    return el;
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
    this.attachSelect(el, 'n:' + n.id, () => n.trashed ? null : this.app.openNote(n.id));
    el.addEventListener('dblclick', () => n.trashed && !this.sel.size ? this.restore(n) : null);
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); this.noteMenu(n, e.clientX, e.clientY); });
    if (!n.trashed) {
      el.draggable = true;
      el.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/tn-note', n.id); e.dataTransfer.effectAllowed = 'move'; });
    }
  },

  card(n) {
    const el = h('div', { class: 'card' });
    if (n.paper) { el.style.setProperty('--paper', n.paper); el.classList.add('papered', paperIsDark(n.paper) ? 'paper-dark' : 'paper-light'); }
    if (n.pattern) applyPattern(el, n.pattern);
    if (n.color) el.append(h('div', { class: 'c-color', style: `background:${n.color}` }));
    if (n.cover) el.append(h('div', { class: 'c-thumb', style: `background:${coverCss(n.cover)}` }));
    else if (n.thumb) el.append(h('div', { class: 'c-thumb' + (n.hasSketch ? ' sketch' : ''), style: `background-image:url("${n.thumb}")` }));
    if (n.icon) el.append(h('div', { class: 'c-icon' + (n.cover || n.thumb ? ' on-cover' : '') }, esc(n.icon)));
    const body = h('div', { class: 'c-body' + (n.icon && !(n.cover || n.thumb) ? ' with-icon' : '') });
    body.append(h('div', { class: 'c-title', dir: 'auto' }, esc(this.displayTitle(n))));
    body.append(h('div', { class: 'c-prev' }, this.previewText(n).split('\n').slice(0, 8).map(l => `<div dir="auto">${esc(l) || '&nbsp;'}</div>`).join('')));
    const meta = [];
    meta.push(esc(fmtDate(n.trashedAt || n.updated, false)));
    if (n.folder && this.filter.type !== 'folder') meta.push(`${this.folderIcon(n.folder) ? esc(this.folderIcon(n.folder)) : icon('folder')}${esc(n.folder)}`);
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
    if (this.sel.size > 1 && this.sel.has('n:' + n.id)) return this.bulkMenu(x, y);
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
      { label: t('saveTnote'), icon: 'save', action: () => tn.notes.exportTnote(n.id, this.displayTitle(n).replace(/[\\/:*?"<>|]/g, '')) },
      { label: t('showInExplorer'), icon: 'folder_open', action: () => tn.showItem(n.path) },
      { label: t('select'), icon: 'checkbox_checked', action: () => this.toggleSel('n:' + n.id) },
      '-',
      { colors: NOTE_COLORS, onPick: (c) => this.app.setNoteProps(n.id, { color: c }) },
      '-',
      { label: t('delete'), icon: 'delete', danger: true, action: () => this.app.trashNote(n.id) }
    ], x, y);
  },

  async restore(n) { await tn.notes.restore(n.id); this.refresh(); },
  async newFolder(groupId) {
    const name = await promptText(t('newFolder'), t('folderName'), '');
    if (!name) return;
    const f = await tn.folders.create(name);
    if (groupId) await tn.folders.setMeta(f, { group: groupId });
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
