import french from './story-fr.json' with {type:'json'};
import hindi from './story-hi.json' with {type:'json'};

export function openingText(row,code) {
  const [, , en, es, ml]=row;
  if (code==='ml') return ml;
  if (code==='es') return es;
  if (code==='hi') return hindi[en];
  if (code==='fr') return french[en];
  return en;
}
