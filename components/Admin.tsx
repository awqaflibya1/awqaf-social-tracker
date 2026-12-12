'use client';
import { useState } from 'react';
import { Icon } from './Icon';

// مفتاح الأدمن يبقى في هذه الجلسة فقط (sessionStorage)، ويشترك فيه قسما الإعدادات والجدولة.
export const ADMIN_SKEY = 'awqafAdmin';

export function AdminLogin({ error, onSubmit, note }: { error: string; onSubmit: (k: string) => void; note?: string }) {
  const [input, setInput] = useState('');
  const go = () => { const k = input.trim(); setInput(''); if (k) onSubmit(k); };
  return (
    <div className="card" id="adminLogin">
      <h3 style={{ margin: 0 }}><span className="bubble gold"><Icon name="shield" /></span>دخول الأدمن</h3>
      <p className="note" style={{ margin: 0 }}>{note || 'هذا القسم للأدمن فقط ويحتاج مفتاح الأدمن، وهو غير مفتاح الدخول إلى اللوحة.'}</p>
      <div className="field"><Icon name="lock" /><input type="password" placeholder="مفتاح الأدمن" autoComplete="off" value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} /></div>
      <button className="btn" onClick={go}><Icon name="login" />دخول</button>
      <p className="err">{error}</p>
    </div>
  );
}
