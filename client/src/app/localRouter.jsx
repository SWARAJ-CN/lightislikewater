// Lightweight history adapter for offline installations without react-router-dom.
import React, { useMemo, useSyncExternalStore } from 'react';
const subscribe = cb => {
  window.addEventListener('hashchange', cb);
  window.addEventListener('popstate', cb);
  return () => {
    window.removeEventListener('hashchange', cb);
    window.removeEventListener('popstate', cb);
  };
};
const snapshot = () => location.hash.slice(1) || '/';
export function HashRouter({
  children
}) {
  return children;
}
export function useLocation() {
  const pathname = useSyncExternalStore(subscribe, snapshot, () => '/');
  return {
    pathname
  };
}
export function useNavigate() {
  return useMemo(() => (path, {
    replace = false
  } = {}) => {
    history[replace ? 'replaceState' : 'pushState'](null, '', '#' + path);
    window.dispatchEvent(new Event('popstate'));
  }, []);
}
