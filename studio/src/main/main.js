import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, net, powerSaveBlocker, protocol, safeStorage, session, shell } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EXT } from '../shared/kinds.js';
import { APP } from '../shared/brand.js';
import { Engine } from './engine.js';
import { Project } from './project.js';
import { Studio } from './studio.js';
import { Hub } from './hub.js';

const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, '..'), mods = path.join(src, '..', 'node_modules');
const SERVER = process.argv.includes('--server'); // نفس البرنامج بوجه ثانٍ: يستقبل البث في المكتب ويوزعه
// مجلد ثابت لا يتبع اسم البرنامج، فلا تضيع الإعدادات إن تغير الاسم.
app.setPath('userData', process.env.MINBAR_DATA || path.join(app.getPath('appData'), SERVER ? 'awqaf-broadcast-server' : 'awqaf-broadcast'));
if (!app.requestSingleInstanceLock()) app.quit();
// app:// ملفات البرنامج فقط، ولا يصل إلى أي ملف آخر على الجهاز.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let win, project, studio, start, busy, leaving = false;
const push = (what, x) => { if (win && !win.isDestroyed()) win.webContents.send('push', what, x); };
// المحرك مرفق مع البرنامج. على لينكس يستعمل مكتبة OBS المثبتة في النظام.
const root = app.isPackaged ? process.resourcesPath : path.join(src, '..');
const BOOT = process.platform === 'win32'
  ? { exe: path.join(root, 'obs/bin/64bit/studio-engine.exe'), plugins: path.join(root, 'obs/obs-plugins/64bit'), data: path.join(root, 'obs/data/obs-plugins/%module%'), core: `${path.join(root, 'obs/data/libobs')}/` }
  : { exe: process.env.STUDIO_ENGINE || path.join(root, 'engine/studio-engine'), plugins: '/usr/lib/x86_64-linux-gnu/obs-plugins', data: '/usr/share/obs/obs-plugins/%module%' };
const seal = s => { if (!safeStorage.isEncryptionAvailable()) throw new Error('تشفير المفاتيح غير متاح على هذا الجهاز'); return safeStorage.encryptString(s).toString('base64'); };

const API = {
  state: () => ({ project: project.view(), status: studio.view() }),
  devices: k => studio.devices(k), checks: () => studio.checks(), goLive: () => studio.goLive(), endLive: () => studio.endLive(), record: on => studio.record(!!on), putImage: (n, b) => studio.putImage(n, b),
  openFolder: () => shell.openPath(studio.videos).then(() => true),
  address: () => Object.values(os.networkInterfaces()).flat().filter(i => i.family === 'IPv4' && !i.internal).map(i => i.address),
  pick: async (kind, many) => {
    if (!Object.hasOwn(EXT, kind)) return [];
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(many ? ['multiSelections'] : [])], filters: [{ name: kind, extensions: EXT[kind] }] });
    return r.filePaths;
  },
};
for (const m of ['addSource', 'editSource', 'removeSource', 'setPreview', 'take', 'setAudio', 'setRundown', 'next', 'resetRundown', 'setLayer', 'setInfo', 'setPlatform', 'setRelay']) API[m] = (...a) => m === 'addSource' && a[0].kind === 'still' ? studio.addStill(a[0], png) : studio.do(m, ...a);
// المحرك يرسل RGBA، ونظام التشغيل ينتظر BGRA.
const png = p => { const b = Buffer.from(p.data); for (let i = 0; i < b.length; i += 4) { const x = b[i]; b[i] = b[i + 2]; b[i + 2] = x; b[i + 3] = 255; } return nativeImage.createFromBitmap(b, { width: p.w, height: p.h }).toPNG(); };

// لا تصل مفاتيح البث ولا كلمات السر إلى السجل.
const hide = t => t.replace(/(rtmps?:\/\/[^\s/]+)\S*/g, '$1/…').replace(/passphrase=[^&\s'"]*/g, 'passphrase=…');
const open = s => safeStorage.decryptString(Buffer.from(s, 'base64'));
function makeStudio(dir, videos, feed) {
  const p = new Project(dir, { seal, open }), { exe, ...boot } = BOOT, logs = fs.createWriteStream(path.join(dir, 'engine.log')), engine = new Engine({ exe, log: t => logs.write(hide(t)) });
  return new Studio({ project: p, engine, boot: { ...boot, config: path.join(dir, 'engine') }, dir, videos, feed });
}
app.whenReady().then(() => {
  // للتطوير على لينكس بلا سلسلة مفاتيح. لا أثر له في النسخة المثبتة.
  if (!app.isPackaged && process.env.STUDIO_DEV_KEYS && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true);
  const dir = app.getPath('userData'), videos = path.join(app.getPath('videos'), APP); let calls = API, stop;
  if (SERVER) { const hub = new Hub({ dir, videos, makeStudio, seal, open, push }); calls = { ...hub.api(), copyCode: id => { clipboard.writeText(hub.code(id)); return true; },  openFolder: () => shell.openPath(videos).then(() => true) }; stop = () => hub.stop(); start = () => hub.start(); busy = () => hub.busy(); } else {
    studio = makeStudio(dir, videos); project = studio.project; const { engine } = studio;
    for (const k of ['state', 'status', 'note', 'picture']) studio.on(k, x => push(k, x));
    setInterval(async () => { if (studio.ready) try { push('levels', (await engine.call('levels')).levels); } catch {} }, 100);
    setInterval(async () => { if (studio.ready) try { push('stats', await engine.call('stats')); } catch {} }, 1000);
    stop = () => studio.endLive().catch(() => {}).then(() => engine.stop()); start = () => studio.start().catch(e => { studio.note(e.message, true); studio.status(); }); busy = () => studio.live;
  }
  protocol.handle('app', req => {
    const p = decodeURIComponent(new URL(req.url).pathname), base = p.startsWith('/node_modules/') ? mods : src;
    const f = path.join(base, p.replace('/node_modules/', '/'));
    return f.startsWith(base + path.sep) ? net.fetch(pathToFileURL(f).href) : new Response('', { status: 404 });
  });
  session.defaultSession.setPermissionRequestHandler((wc, what, done) => done(false));
  ipcMain.handle('call', async (e, name, args) => {
    if (e.senderFrame !== win?.webContents.mainFrame || !Object.hasOwn(calls, name)) return { error: 'طلب غير مسموح' };
    try { return { ok: await calls[name](...args) }; } catch (x) { return { error: x.message }; }
  });
  powerSaveBlocker.start('prevent-display-sleep');
  win = new BrowserWindow({ width: 1600, height: 900, minWidth: 1180, minHeight: 680, backgroundColor: '#0c110f', autoHideMenuBar: true, title: SERVER ? `${APP}: السيرفر` : APP, icon: path.join(src, 'ui/assets/emblem.png'), webPreferences: { preload: path.join(here, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.on('close', e => {
    if (leaving) return; e.preventDefault();
    if (busy() && dialog.showMessageBoxSync(win, { type: 'warning', title: APP, message: 'البث شغال. إغلاق البرنامج ينهي البث.', buttons: ['رجوع', 'إنهاء البث والإغلاق'], defaultId: 0, cancelId: 0, noLink: true }) !== 1) return;
    leaving = true; stop().finally(() => app.quit());
  });
  // الواجهة ترسم صور النصوص والطبقات أولاً، ثم يبدأ المحرك ويجدها جاهزة.
  win.webContents.once('did-finish-load', () => setTimeout(() => start(), 800));
  win.loadURL(`app://minbar/ui/${SERVER ? 'server' : 'index'}.html`);
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
