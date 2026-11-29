import React from 'react';
import {languages} from '../../../shared/game-data/languages.js';
import {useText} from '../i18n/useText.js';
import {useGame} from '../store/game.js';

export function LanguagePreferences({onChoice}) {
  const t=useText(), settings=useGame(s=>s.settings);
  return <>{[['language','Language'],['voiceLanguage','Spoken dialogue']].map(([field,label])=>
    <label className="row language-choice" key={field}>{t(label)}
      <select value={settings[field]} aria-label={t(label)} onChange={event=>{
        const value=event.target.value;
        useGame.getState().setSettings({[field]:value});
        onChoice?.(field,value);
      }}>
        {Object.entries(languages).map(([name,code])=>
          <option key={code} lang={code} value={field==='language'?name:code}>{name}</option>)}
      </select>
    </label>)}</>;
}
