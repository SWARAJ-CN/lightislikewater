import React, { useState, useSyncExternalStore } from 'react';
import { Maximize, Minimize, Monitor } from 'lucide-react';
import { useText } from '../i18n/useText.js';
import { setFullscreen, fullscreenMode, subscribeFullscreen } from '../services/fullscreen.js';
import '../styles/fullscreen.css';

export function useFullscreenMode() {
  return useSyncExternalStore(subscribeFullscreen, fullscreenMode);
}

export function FullscreenControl({ compact = false }) {
  const t = useText();
  const mode = useFullscreenMode();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const active = mode === 'active' || mode === 'external';
  const Icon = active ? Minimize : Maximize;
  const label = t({
    active: 'Exit fullscreen',
    external: 'Your browser or app controls fullscreen.',
    windowed: 'Enter fullscreen',
    unavailable: 'Fullscreen is unavailable in this browser.'
  }[mode]);

  async function toggle() {
    setBusy(true);
    const message = await setFullscreen(!active);
    setNotice(message ? { mode, message } : null);
    setBusy(false);
  }

  return <span className={'fullscreen-control' + (compact ? ' compact' : '')}>
    <button type="button" className="fullscreen-toggle" aria-label={label} title={label}
      disabled={busy} onClick={toggle} onBlur={() => setNotice(null)}>
      <Icon aria-hidden="true" size={compact ? 19 : 15} />
      {!compact && label}
    </button>
    <span className="fullscreen-notice" role="status">{notice?.mode === mode && t(notice.message)}</span>
  </span>;
}

export function FullscreenInvitation({ choose }) {
  const t = useText();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function enter() {
    setBusy(true);
    const error = await setFullscreen(true);
    if (!error) { choose(); return; }
    setMessage(error);
    setBusy(false);
  }

  return <section className="install-invitation fullscreen-invitation" aria-labelledby="fullscreen-question">
    <h1 id="fullscreen-question">{t('Play in fullscreen?')}</h1>
    <div className="screen-choices">
      <button type="button" className="secondary" disabled={busy} onClick={enter}><Maximize size={16} />{t('Enter fullscreen')}</button>
      <button type="button" className="secondary" disabled={busy} onClick={choose}><Monitor size={16} />{t('Stay in window')}</button>
    </div>
    <p className="fullscreen-notice" role="status">{t(message)}</p>
  </section>;
}
