const { contextBridge, ipcRenderer, webUtils } = require('electron');

const inv = (ch) => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('tn', {
  info: inv('app:info'),
  readyToClose: inv('app:ready-to-close'),
  openExternal: inv('app:open-external'),
  showItem: inv('app:show-item'),
  openPathExternal: inv('app:open-path'),
  settings: { get: inv('settings:get'), set: inv('settings:set') },
  setOverlay: inv('theme:overlay'),
  session: { load: inv('session:load'), save: inv('session:save') },
  notes: {
    list: inv('notes:list'), read: inv('notes:read'), save: inv('notes:save'), create: inv('notes:create'),
    move: inv('notes:move'), duplicate: inv('notes:duplicate'), trash: inv('notes:trash'), restore: inv('notes:restore'),
    deleteForever: inv('notes:delete-forever'), emptyTrash: inv('notes:empty-trash'), path: inv('notes:path'),
    exportTxt: inv('notes:export-txt'), exportTnote: inv('notes:export-tnote'), importFile: inv('notes:import')
  },
  folders: { list: inv('folders:list'), create: inv('folders:create'), rename: inv('folders:rename'), remove: inv('folders:delete'), setMeta: inv('folders:set-meta') },
  groups: { save: inv('groups:save') },
  assets: { saveData: inv('assets:save-data'), saveFile: inv('assets:save-file') },
  pickImages: inv('dialog:pick-images'),
  pickDir: inv('dialog:pick-dir'),
  changeNotesDir: inv('notesdir:change'),
  file: { openDialog: inv('file:open-dialog'), read: inv('file:read'), write: inv('file:write'), saveDialog: inv('file:save-dialog'), stat: inv('file:stat') },
  find: { start: inv('find:start'), stop: inv('find:stop') },
  update: { check: inv('update:check'), download: inv('update:download'), install: inv('update:install'), openPage: inv('update:open-page') },
  pathForFile: (f) => { try { return webUtils.getPathForFile(f); } catch { return f.path || ''; } },
  on: (ch, fn) => {
    const ok = ['open-path', 'before-close', 'find-result', 'update-available', 'update-progress', 'notes-changed'];
    if (ok.includes(ch)) ipcRenderer.on(ch, (_e, ...a) => fn(...a));
  }
});
