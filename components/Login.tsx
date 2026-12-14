'use client';
import { useState } from 'react';
import { Icon } from './Icon';
import { BrandLogo, type BrandInfo } from './Brand';
import { InstallButton } from './Install';
import { LegalLinks } from './Legal';

export function Login({ brand, error, onSubmit }: { brand: BrandInfo; error: string; onSubmit: (key: string) => void }) {
  const [key, setKey] = useState('');
  const go = () => key.trim() && onSubmit(key.trim());
  return (
    <div id="login">
      <div className="box">
        <BrandLogo brand={brand} full />
        <h2>{brand.subtitle}</h2>
        <div className="field">
          <Icon name="lock" />
          <input type="password" placeholder="مفتاح الدخول" autoComplete="current-password" value={key}
            onChange={e => setKey(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} />
        </div>
        <button onClick={go}><Icon name="login" />دخول</button>
        <p id="err">{error}</p>
        <InstallButton className="install" />
        <LegalLinks />
      </div>
    </div>
  );
}
