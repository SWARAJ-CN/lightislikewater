import {chapters} from './chapters.js';

export const departureLines = [
  chapters[0].tasks.find(task => task.target === 'kitchen').line,
  'Toto: Okay, Dad. Bye, Mum!',
  'Joel: Bye! Enjoy the movie!'
];
