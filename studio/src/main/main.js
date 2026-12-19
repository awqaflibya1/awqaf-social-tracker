import { app, BrowserWindow, dialog, ipcMain, net, powerSaveBlocker, protocol, safeStorage, session, shell } from 'electron';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXT } from '../shared/kinds.js';
import { Project } from './project.js';

const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, '..'), mods = path.join(src, '..', 'node_modules');
if (process.env.MINBAR_DATA) app.setPath('userData', process.env.MINBAR_DATA);
if (!app.requestSingleInstanceLock()) app.quit();
// app:// ملفات البرنامج. media:// ملفات اختارها الموظف في مشروعه فقط، لا أي ملف على الجهاز.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }, { scheme: 'media', privileges: { standard: true, secure: true, stream: true } }]);

let win, project;
const picked = new Set();
const allowed = () => new Set([...picked, ...project.state.sources.flatMap(s => [s.opts.path, ...(s.opts.paths || [])]).filter(Boolean)]);
const seal = s => { if (!safeStorage.isEncryptionAvailable()) throw new Error('تشفير المفاتيح غير متاح على هذا الجهاز'); return safeStorage.encryptString(s).toString('base64'); };

const API = {
  state: () => project.view(),
  pick: async (kind, many) => {
    if (!Object.hasOwn(EXT, kind)) return [];
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(many ? ['multiSelections'] : [])], filters: [{ name: kind, extensions: EXT[kind] }] });
    r.filePaths.forEach(f => picked.add(f)); return r.filePaths;
  },
};
for (const m of ['addSource', 'editSource', 'removeSource', 'setPreview', 'take', 'setAudio', 'setRundown', 'next', 'resetRundown', 'setLayer', 'setInfo', 'setPlatform']) API[m] = (...a) => { const r = project[m](...a); return m === 'addSource' ? project.view() : r; };

app.whenReady().then(() => {
  project = new Project(app.getPath('userData'), { seal, open: s => safeStorage.decryptString(Buffer.from(s, 'base64')) });
  protocol.handle('app', req => {
    const p = decodeURIComponent(new URL(req.url).pathname), base = p.startsWith('/node_modules/') ? mods : src;
    const f = path.join(base, p.replace('/node_modules/', '/'));
    return f.startsWith(base + path.sep) ? net.fetch(pathToFileURL(f).href) : new Response('', { status: 404 });
  });
  protocol.handle('media', req => {
    const f = Buffer.from(new URL(req.url).pathname.slice(1), 'base64url').toString();
    return allowed().has(f) ? net.fetch(pathToFileURL(f).href, { headers: req.headers }) : new Response('', { status: 404 });
  });
  session.defaultSession.setPermissionRequestHandler((wc, what, done) => done(wc === win?.webContents && what === 'media'));
  ipcMain.handle('call', async (e, name, args) => {
    if (e.senderFrame !== win?.webContents.mainFrame || !Object.hasOwn(API, name)) return { error: 'طلب غير مسموح' };
    try { return { ok: await API[name](...args) }; } catch (x) { return { error: x.message }; }
  });
  powerSaveBlocker.start('prevent-display-sleep');
  win = new BrowserWindow({ width: 1600, height: 900, minWidth: 1180, minHeight: 680, backgroundColor: '#0c110f', autoHideMenuBar: true, title: 'منبر', icon: path.join(src, 'ui/assets/emblem.png'), webPreferences: { preload: path.join(here, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadURL('app://minbar/ui/index.html');
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
