import { chapters, landmarks } from '../../../../shared/game-data/chapters.js';
export function objective(save) {
  return save.free ? null : chapters[save.level].tasks[save.step];
}
export function targetPoint(save, boat) {
  const task = objective(save);
  if (!task) return null;
  return task.target === 'boat' ? boat : landmarks[task.target];
}
export function checkTask(save, pos, target) {
  const t = objective(save);
  if (!t || !target) return {
    ok: false,
    message: ''
  };
  if (Math.hypot(target.x - pos.x, target.z - pos.z) > 1.72) return {
    ok: false,
    message: 'Move closer to the golden marker.'
  };
  if (save.level === 4 && t.target === 'star' && pos.z > -3.91) return {
    ok: false,
    message: 'Step through the open pantry panel to find the scale.'
  };
  if (t.minLight !== undefined && save.light < t.minLight) return {
    ok: false,
    message: 'Raise the light with + at the brass switch.'
  };
  if (t.maxLight !== undefined && save.light > t.maxLight) return {
    ok: false,
    message: 'Lower the light with − at the brass switch.'
  };
  if (t.brother && save.brother !== t.brother) return {
    ok: false,
    message: 'Switch to Joel to reach inside.'
  };
  if (t.sailing && !save.sailing) return {
    ok: false,
    message: 'Board the little boat to cross this current.'
  };
  return {
    ok: true,
    message: t.line
  };
}
export const correctBearing = angle => Number.isFinite(angle) && Math.abs(angle - 68) <= 2;
