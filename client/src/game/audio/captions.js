import malayalam from '../../../../shared/game-data/dialogue-ml.json' with {type:'json'};
import spanish from '../../../../shared/game-data/dialogue-es.json' with {type:'json'};
import hindi from '../../../../shared/game-data/dialogue-hi.json' with {type:'json'};
import french from '../../../../shared/game-data/dialogue-fr.json' with {type:'json'};
import {translate} from '../../i18n/text.js';
const dialogue={ml:malayalam,es:spanish,hi:hindi,fr:french};

export function caption(line, language) {
  const split = line.indexOf(': ');
  if (split === -1) return {speaker:'', text:translate(language,line)};
  const speaker = line.slice(0, split);
  return {speaker:translate(language,speaker),text:dialogue[language]?.[line] ?? line.slice(split+2)};
}

export function spokenLine(line, language) {
  const {speaker, text} = caption(line, language);
  return speaker ? speaker + ': ' + text : text;
}
