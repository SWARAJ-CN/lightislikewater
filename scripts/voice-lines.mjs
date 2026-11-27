import {chapters} from '../shared/game-data/chapters.js';
import {scenes, incidentalLines} from '../shared/game-data/scenes.js';

const lines = [
  ...scenes.flat().map(([speaker, , text]) => speaker + ': ' + text),
  ...chapters.flatMap(chapter => chapter.tasks.map(task => task.line)),
  ...Object.values(incidentalLines)
];
console.log(JSON.stringify([...new Set(lines)]));
