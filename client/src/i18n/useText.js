import {useGame} from '../store/game.js';
import {translate} from './text.js';
export function useText() {
  const language=useGame(s=>s.settings.language);
  return (key,params)=>translate(language,key,params);
}
