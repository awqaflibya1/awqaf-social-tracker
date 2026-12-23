'use client';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../Icon';
import { readQr } from './Papers';

// قراءة رمز المعدة بثلاث طرق: قارئ USB (يكتب في الخانة)، أو كاميرا مباشرة (تحتاج HTTPS أو نفس الجهاز)، أو صورة من الهاتف.
async function decode(src: CanvasImageSource, w: number, h: number): Promise<number> {
  const k = Math.min(1, 1000 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(src, 0, 0, c.width, c.height);
  const { default: jsQR } = await import('jsqr');
  const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
  return r ? readQr(r.data) : 0;
}

export function Scan({ items, onItem }: { items: { id: number; code: string }[]; onItem: (id: number) => string | void }) {
  const [text, setText] = useState(''), [msg, setMsg] = useState(''), [cam, setCam] = useState(false);
  const video = useRef<HTMLVideoElement>(null), file = useRef<HTMLInputElement>(null);
  const cb = useRef<(id: number) => void>(() => {});
  cb.current = id => { const i = items.find(x => x.id === id); setMsg(i ? onItem(id) || i.code : 'هذا الرمز ليس لمعدة في المخزن'); };
  const enter = () => {
    const t = text.trim(); if (!t) return;
    const id = readQr(t) || items.find(i => i.code.toLowerCase() === t.toLowerCase())?.id || 0;
    setText(''); cb.current(id);
  };
  useEffect(() => {
    if (!cam) return;
    let stream: MediaStream | null = null, off = false, last = 0, at = 0;
    (async () => {
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); } catch { setMsg('تعذر فتح الكاميرا. اسمح بها من المتصفح'); setCam(false); return; }
      if (off) return stream.getTracks().forEach(t => t.stop());
      const v = video.current!; v.srcObject = stream; await v.play().catch(() => {});
      while (!off) {
        if (v.videoWidth) { const id = await decode(v, v.videoWidth, v.videoHeight); if (id && (id !== last || Date.now() - at > 3000)) { last = id; at = Date.now(); cb.current(id); } }
        await new Promise(r => setTimeout(r, 200));
      }
    })();
    return () => { off = true; stream?.getTracks().forEach(t => t.stop()); };
  }, [cam]);
  const open = () => { setMsg(''); if (cam) setCam(false); else if (window.isSecureContext && navigator.mediaDevices) setCam(true); else file.current!.click(); };
  return (
    <div className="wscan">
      <div className="field"><Icon name="qr" /><input placeholder="مرّر قارئ QR أو اكتب رقم المعدة ثم Enter" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && enter()} />
        <button className="chip" onClick={open}><Icon name="video" />{cam ? 'إغلاق' : 'الكاميرا'}</button></div>
      <input ref={file} type="file" accept="image/*" capture="environment" hidden onChange={async e => {
        const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
        try { const b = await createImageBitmap(f); const id = await decode(b, b.width, b.height); if (id) cb.current(id); else setMsg('لم يظهر الرمز في الصورة. قرّب الكاميرا وصوّر مرة أخرى'); } catch { setMsg('تعذرت قراءة الصورة'); }
      }} />
      {cam && <video ref={video} muted playsInline />}
      {msg && <p className="note" role="status">{msg}</p>}
    </div>
  );
}
