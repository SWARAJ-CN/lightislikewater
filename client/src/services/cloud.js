import { useGame, read } from '../store/game.js';
import { cleanSave, mergeSave } from '../../../shared/game-data/progress.js';
async function request(path, method = 'GET', body, token) {
  if (location.protocol === 'file:') throw Error('Cloud profiles are available in the server edition. Your guest journey saves on this device.');
  const r = await fetch('/api/' + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? {
        Authorization: 'Bearer ' + token
      } : {})
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(6500)
  });
  const result = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(result.error || 'Cloud service is unavailable. Your device save is ready.');
  return result;
}
export async function authenticate(mode, form, language) {
  const user = await request('auth/' + mode, 'POST', form);
  const remote = await request('player', 'GET', null, user.token),
    s = useGame.getState();
  const local = cleanSave(read('save.' + user.id, {}));
  const save = mergeSave(mergeSave(remote.progress, local), s.save);
  s.setAccount(user, save);
  if (remote.settings) s.setSettings({...remote.settings,...(language ? {language} : {})});
  await flush();
}
let timer,
  queue = Promise.resolve();
function flush() {
  const {
    account,
    save,
    settings
  } = useGame.getState();
  if (!account) return;
  queue = queue.catch(() => {}).then(async () => {
    if (useGame.getState().account?.id !== account.id) return;
    try {
      await request('player', 'PUT', {
        progress: save,
        settings
      }, account.token);
      useGame.setState({
        sync: 'Cloud saved'
      });
    } catch (e) {
      useGame.setState({
        sync: e.message
      });
    }
  });
  return queue;
}
export function startSync() {
  const unsub = useGame.subscribe((s, p) => {
    if (s.account && (s.save !== p.save || s.settings !== p.settings)) {
      clearTimeout(timer);
      timer = setTimeout(flush, 700);
    }
  });
  const restore = async () => {
    const s = useGame.getState();
    if (!s.account) return;
    try {
      const r = await request('player', 'GET', null, s.account.token);
      if (useGame.getState().account?.id === s.account.id) s.setAccount(s.account, mergeSave(useGame.getState().save, r.progress));
    } catch (e) {
      useGame.setState({
        sync: e.message
      });
    }
  };
  restore();
  window.addEventListener('online', restore);
  return () => {
    clearTimeout(timer);
    unsub();
    window.removeEventListener('online', restore);
  };
}
export const logout = () => useGame.getState().setAccount(null, cleanSave(read('save.guest', {})));
