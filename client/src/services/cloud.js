import { isPlayerAccount, useGame, read } from '../store/game.js';
import { cleanSave, mergeSave } from '../../../shared/game-data/progress.js';

const unavailable = 'Cloud service is unavailable. Your device save is ready.';
async function request(path, method = 'GET', body, token) {
  if (location.protocol === 'file:') throw Error('Cloud profiles are available in the server edition. Your guest journey saves on this device.');
  const r = await fetch('/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? {Authorization: 'Bearer ' + token} : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6500)
  });
  const result = await r.json().catch(() => null);
  if (!r.ok || !result) throw Error(result?.error || unavailable);
  return result;
}

export async function authenticate(mode, form, languageChoices) {
  const account = await request('auth/' + mode, 'POST', form);
  if (!isPlayerAccount(account)) throw Error(unavailable);
  const game = useGame.getState();
  const local = read('save.' + account.id, {});
  game.setAccount(account, mergeSave(local, game.save));
  connect(account, game.settings, languageChoices);
}

let session, timer;
let writes = Promise.resolve();

function current(profile) {
  return session === profile && useGame.getState().account === profile.account;
}
function upload(profile) {
  writes = writes.then(async () => {
    if (!current(profile) || !profile.ready) return;
    const {save, settings} = useGame.getState();
    try {
      await request('player', 'PUT', {progress: save, settings}, profile.account.token);
      if (current(profile)) useGame.setState({sync: 'Cloud saved'});
    } catch (e) {
      if (current(profile)) useGame.setState({sync: e.message});
    }
  });
}
async function restore() {
  const profile = session;
  if (!profile || profile.loading) return;
  profile.loading = true;
  // Until the first download succeeds, edits stay in the account's device slot.
  profile.ready = false;
  try {
    const remote = await request('player', 'GET', null, profile.account.token);
    if (!remote.progress || typeof remote.progress !== 'object') throw Error(unavailable);
    if (!current(profile)) return;
    const game = useGame.getState();
    game.setAccount(profile.account, mergeSave(remote.progress, game.save));
    if (remote.settings && game.settings === profile.settingsAtLogin) {
      game.setSettings({...remote.settings, ...profile.languageChoices});
    }
    profile.settingsAtLogin = null;
    profile.ready = true;
    clearTimeout(timer);
    upload(profile);
  } catch (e) {
    if (current(profile)) useGame.setState({sync: e.message});
  } finally {
    profile.loading = false;
  }
}
function connect(account, settingsAtLogin, languageChoices) {
  clearTimeout(timer);
  session = account && {account, settingsAtLogin, languageChoices, ready: false, loading: false};
  void restore();
}
export function startSync() {
  const unsub = useGame.subscribe((game, previous) => {
    if (!session || game.account !== session.account) return;
    if (game.save !== previous.save || game.settings !== previous.settings) {
      clearTimeout(timer);
      const profile = session;
      timer = setTimeout(() => profile.ready ? upload(profile) : restore(), 700);
    }
  });
  connect(useGame.getState().account);
  window.addEventListener('online', restore);
  return () => {
    connect(null);
    unsub();
    window.removeEventListener('online', restore);
  };
}
export function logout() {
  connect(null);
  useGame.getState().setAccount(null, cleanSave(read('save.guest', {})));
}
