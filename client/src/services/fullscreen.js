const choiceKey = 'lumen.fullscreen.choice';
const displayQuery = '(display-mode: fullscreen)';

export function hasScreenChoice() {
  try { return sessionStorage.getItem(choiceKey) === 'chosen'; }
  catch { return false; }
}

export function rememberScreenChoice() {
  try { sessionStorage.setItem(choiceKey, 'chosen'); } catch {}
}

export function fullscreenMode() {
  if (document.fullscreenElement || document.webkitFullscreenElement) return 'active';
  if (window.matchMedia(displayQuery).matches) return 'external';
  const root = document.documentElement;
  const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
  return enabled !== false && (root.requestFullscreen || root.webkitRequestFullscreen)
    ? 'windowed' : 'unavailable';
}

export function subscribeFullscreen(notify) {
  const display = window.matchMedia(displayQuery);
  display.addListener(notify);
  document.addEventListener('fullscreenchange', notify);
  document.addEventListener('webkitfullscreenchange', notify);
  return () => {
    display.removeListener(notify);
    document.removeEventListener('fullscreenchange', notify);
    document.removeEventListener('webkitfullscreenchange', notify);
  };
}

// Older WebKit reports completion through events instead of returning a promise.
function changeWebkitFullscreen(enter) {
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener('webkitfullscreenchange', finish);
      document.removeEventListener('webkitfullscreenerror', finish);
      if (Boolean(document.webkitFullscreenElement) === enter) resolve();
      else reject();
    };
    const timer = setTimeout(finish, 2000);
    document.addEventListener('webkitfullscreenchange', finish);
    document.addEventListener('webkitfullscreenerror', finish);
    try {
      if (enter) document.documentElement.webkitRequestFullscreen();
      else document.webkitExitFullscreen();
    } catch { finish(); }
  });
}

// Call directly from button activation to preserve the browser's user gesture.
export async function setFullscreen(enter) {
  const mode = fullscreenMode();
  const active = mode === 'active' || mode === 'external';
  if (active === enter) return '';
  if (mode === 'external') return 'Your browser or app controls fullscreen.';
  if (mode === 'unavailable') return 'Fullscreen is unavailable in this browser.';
  const root = document.documentElement;
  try {
    if (mode === 'active' && document.exitFullscreen) await document.exitFullscreen();
    else if (mode === 'windowed' && root.requestFullscreen) await root.requestFullscreen();
    else await changeWebkitFullscreen(mode === 'windowed');
    return '';
  } catch {
    return 'Fullscreen is unavailable in this window.';
  }
}
