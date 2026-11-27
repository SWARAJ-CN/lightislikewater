import React from 'react';
import {useText} from '../i18n/useText.js';

// Mirrors the first-paint markup in index.html, then shows actual loader counts.
export function SiteIntro({loaded=0,total=0,children}) {
  const t=useText();
  return <div className="site-loading" role={children?undefined:'status'}><i aria-hidden="true"/><strong>Light Is Like Water</strong>
    {children || <><p>{t('Opening the apartment…')}</p>{total>0 && <small>{loaded} / {total}</small>}</>}
  </div>;
}
