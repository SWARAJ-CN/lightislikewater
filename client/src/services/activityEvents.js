// Game systems publish completed actions by their game IDs. The standalone
// edition has no subscriber and continues to work entirely on the device.
const listeners = new Set();
export function onGameActivity(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function gameActivity(type, save, value) {
  if (!listeners.size) return;
  const event = {type, level:save.level + 1, step:save.step + 1};
  if (value !== undefined) event.value = value;
  for (const listener of listeners) listener(event);
}
