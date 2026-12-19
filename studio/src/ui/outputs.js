// اختيار الدقة والسرعة لكل مخرج. يستعمله برنامج البث والسيرفر.
import { h } from 'preact';
import { useState } from 'preact/hooks';
import htm from 'htm';
import { SIZES } from '../shared/quality.js';
const html = htm.bind(h);
export const Quality = ({ o, set, name, off, same }) => html`<span class="q"><select class="in" disabled=${off} aria-label=${`دقة ${name}`} value=${o.size} onChange=${e => set({ size: e.target.value })}>${same && html`<option value="same">نفس البث</option>`}${SIZES.map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select>${o.size !== 'same' && html`<input class="in" type="number" min="300" max="80000" step="100" disabled=${off} aria-label=${`سرعة ${name}`} value=${o.kbps} onChange=${e => set({ size: o.size, kbps: e.target.value })} /><small>kb/s</small>`}</span>`;
export function Outputs({ list, set, off, toggle }) {
  const [k, setK] = useState({}), put = (id, x) => setK({ ...k, [id]: { ...k[id], ...x } });
  return list.map(p => html`<div class="out" key=${p.id}><b>${p.name}</b><input class="in" dir="ltr" aria-label=${`خادم ${p.name}`} placeholder="rtmps://" value=${k[p.id]?.server ?? p.server} onInput=${e => put(p.id, { server: e.target.value })} /><input class="in" dir="ltr" type="password" autocomplete="off" aria-label=${`مفتاح ${p.name}`} placeholder=${p.hasKey ? 'المفتاح محفوظ' : 'مفتاح البث'} value=${k[p.id]?.key ?? ''} onInput=${e => put(p.id, { key: e.target.value })} /><${Quality} o=${p} off=${off} set=${v => set(p.id, v)} name=${p.name} /><button class="b ok" disabled=${!k[p.id]} onClick=${async () => { if (await set(p.id, k[p.id])) setK(({ [p.id]: _, ...x }) => x); }}>حفظ</button>${toggle && html`<button class=${`b ${p.on ? 'ok' : ''}`} style="width:64px" aria-pressed=${p.on} aria-label=${`تشغيل ${p.name}`} onClick=${() => set(p.id, { on: !p.on })}>${p.on ? 'شغال' : 'مطفي'}</button>`}</div>`);
}
