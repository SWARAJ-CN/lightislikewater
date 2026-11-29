import messages from './text.json' with {type:'json'};
import french from './text-fr.json' with {type:'json'};
import hindi from './text-hi.json' with {type:'json'};
import {languages} from '../../../shared/game-data/languages.js';
export {languages};
const additionalCatalogs={fr:french,hi:hindi};

export function deviceLanguage(preferences = []) {
  for (const locale of preferences) {
    const code = typeof locale==='string' && locale.toLowerCase().split('-')[0];
    const match = Object.keys(languages).find(name => languages[name] === code);
    if (match) return match;
  }
  return 'English';
}
export function translate(language,key,params={}) {
  if(!key) return '';
  const code=languages[language] ?? language;
  const pair=messages[key];
  const localized=code==='es'?pair?.[0]:code==='ml'?pair?.[1]:additionalCatalogs[code]?.[key];
  if(!localized && code!=='en' && !key.includes('{') && /^(Pick up|Set down) /.test(key)) {
    const [,action,item]=key.match(/^(Pick up|Set down) (.+)$/);
    return translate(language,action+' {item}',{item:translate(language,item)});
  }
  const text=localized ?? key;
  return text.replace(/\{(\w+)\}/g,(token,name)=>params[name] ?? token);
}
