import messages from './text.json' with {type:'json'};
export const languages={'English':'en','മലയാളം':'ml','Español':'es'};
export function translate(language,key,params={}) {
  const pair=messages[key],code=languages[language] || language;
  if(!key) return '';
  if(!pair && /^(Pick up|Set down) /.test(key)) {
    const [,action,item]=key.match(/^(Pick up|Set down) (.+)$/);
    return translate(language,action+' {item}',{item:translate(language,item)});
  }
  const text=pair && code!=='en' ? pair[code==='es'?0:1] : key;
  return text.replace(/\{(\w+)\}/g,(token,name)=>params[name] ?? token);
}
