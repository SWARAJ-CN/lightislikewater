import malayalam from '../../../../shared/game-data/dialogue-ml.json' with {type:'json'};
import spanish from '../../../../shared/game-data/dialogue-es.json' with {type:'json'};
import {translate} from '../../i18n/text.js';
const roles = {Mother:'അമ്മ', Father:'അച്ഛൻ', Toto:'ടോട്ടോ', Joel:'ജോയൽ'};

export function caption(line, language) {
  const split = line.indexOf(': ');
  if (split === -1) return {speaker:'', text:translate(language,line)};
  const speaker = line.slice(0, split);
  if (language === 'ml' && malayalam[line]) return {speaker:roles[speaker], text:malayalam[line]};
  if(language==='es' && spanish[line]) return {speaker:translate(language,speaker),text:spanish[line]};
  return {speaker, text:line.slice(split + 2)};
}

export function spokenLine(line, language) {
  const {speaker, text} = caption(line, language);
  return speaker ? speaker + ': ' + text : text;
}
