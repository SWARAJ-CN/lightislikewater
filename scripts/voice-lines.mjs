import {chapters} from '../shared/game-data/chapters.js';
import {scenes, incidentalLines} from '../shared/game-data/scenes.js';
import {departureLines} from '../shared/game-data/departure.js';

const lines = [
  ...scenes.flat().map(([speaker, , text]) => speaker + ': ' + text),
  ...chapters.flatMap(chapter => chapter.tasks.map(task => task.line)),
  ...Object.values(incidentalLines),
  ...departureLines
];
console.log(JSON.stringify([...new Set(lines)]));
