import timing from './tv-programme-cues.json' with {type:'json'};

export const tvCues = timing;
const lips = Uint8Array.from(atob(timing.news.mouth), char => char.charCodeAt(0));
const closed = [0, 0, 0];

// Interpolate the presenter's clean voice stem. Music and report cutaways have
// no influence over articulation, even while the television itself is muted.
export function tvMouthAt(id, time) {
  if (id !== 'news' || !Number.isFinite(time) || time < 0) return closed;
  const frame = (time % timing.news.duration)*timing.news.rate;
  const start = Math.floor(frame)*3;
  if (start+5 >= lips.length) return closed;
  const fraction = frame % 1;
  return [0, 1, 2].map(i => (lips[start+i]*(1-fraction) + lips[start+i+3]*fraction)/255);
}
