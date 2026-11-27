// Load before React so a fast browser installability event survives game startup.
(() => {
  if (!window.isSecureContext || !/^https?:$/.test(location.protocol) || window.top !== window.self) return;
  const key = 'lumen.install.choice';
  const installedWindow = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let choice, invitation;
  try { choice = localStorage.getItem(key); } catch {}
  function remember(value) {
    choice = value;
    try { localStorage.setItem(key, value); } catch {}
  }
  if (installedWindow()) remember('installed');
  const iosSafari = (/iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
    /Safari\//.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
  const notify = () => window.dispatchEvent(new Event('lumeninstallchange'));
  function prepareOffline() {
    navigator.serviceWorker?.ready.then(registration => registration.active?.postMessage('cache-game')).catch(() => {});
  }
  function installed() {
    invitation = null;
    remember('installed');
    prepareOffline();
    notify();
  }
  window.addEventListener('beforeinstallprompt', event => {
    if (choice || installedWindow()) return;
    event.preventDefault();
    invitation = event;
    notify();
  });
  window.addEventListener('appinstalled', installed);
  window.lumenInstall = {
    get mode() {
      if (choice || installedWindow()) return null;
      if (invitation) return 'native';
      if (iosSafari) return 'ios';
      return 'onbeforeinstallprompt' in window ? 'menu' : null;
    },
    dismiss() { invitation = null; remember('dismissed'); notify(); },
    async request() {
      const event = invitation;
      if (!event) return false;
      invitation = null;
      try {
        await event.prompt();
        const { outcome } = await event.userChoice;
        if (outcome === 'accepted') installed();
        else if (choice !== 'installed') this.dismiss();
        return true;
      } catch { notify(); return false; }
    }
  };
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').then(() => {
      if (installedWindow() || choice === 'installed') prepareOffline();
    }).catch(() => {});
  }
})();
