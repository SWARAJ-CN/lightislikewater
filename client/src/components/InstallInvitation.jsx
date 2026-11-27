import React,{useState} from 'react';
import {Download} from 'lucide-react';
import {useText} from '../i18n/useText.js';

export function InstallInvitation({mode}) {
  const t=useText(), [help,setHelp]=useState(false), [busy,setBusy]=useState(false);
  async function install() {
    if(mode!=='native'){setHelp(true);return;}
    setBusy(true);
    if(!await window.lumenInstall.request())setHelp(true);
    setBusy(false);
  }
  const instructions=mode==='ios'?'In Safari, tap Share, then Add to Home Screen.':'Open your browser menu and look for the install option.';
  return <section className="install-invitation" aria-labelledby="install-question">
    <h1 id="install-question">{t('Install the game?')}</h1>
    <p aria-live="polite">{t(help?instructions:'Launch your adventure from its own app icon.')}</p>
    <div>
      {(!help || mode==='native') && <button className="gold-button" disabled={busy} onClick={install}><Download size={16}/>{t('Install game')}</button>}
      <button className="secondary" onClick={()=>window.lumenInstall.dismiss()}>{t('Continue in browser')}</button>
    </div>
  </section>;
}
