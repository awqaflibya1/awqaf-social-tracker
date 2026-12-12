'use client';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';

interface InstallEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }>; }
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();

// يلتقط عرض التثبيت من المتصفح (Chrome وEdge).
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e as InstallEvent; listeners.forEach(f => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach(f => f()); });
}

export function useInstall() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick(n => n + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  const install = async () => { if (!deferred) return; await deferred.prompt(); await deferred.userChoice; deferred = null; listeners.forEach(f => f()); };
  return { canInstall: !!deferred, install };
}

// زر "تثبيت كتطبيق": يظهر فقط إذا كان المتصفح يسمح بالتثبيت واللوحة غير مثبتة بعد.
export function InstallButton({ className }: { className?: string }) {
  const { canInstall, install } = useInstall();
  if (!canInstall) return null;
  return <button type="button" className={className} onClick={install}><Icon name="download" />تثبيت اللوحة كتطبيق على الجهاز</button>;
}

// يسجّل عامل الخدمة (يوضع مرة واحدة في التخطيط العام).
export function ServiceWorker() {
  useEffect(() => { if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); }, []);
  return null;
}
