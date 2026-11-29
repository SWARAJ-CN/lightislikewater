import { useCallback, useEffect, useRef, useState } from 'react';
import { useGame } from '../../store/game.js';

// A single media element streams the full-length track while the menu is mounted.
export function useMenuMusic() {
  const track = useRef(null);
  const [audible, setAudible] = useState(false);
  const sync = useCallback(() => {
    const audio = track.current;
    if (!audio) return;
    const {settings: {muted, volume}, readingStory} = useGame.getState();
    audio.volume = readingStory ? volume * .16 : volume;
    if (document.hidden || muted || !volume) audio.pause();
    else if (audio.paused) audio.play().catch(() => {
      // Browsers can require a user gesture. The menu button also retries.
    });
  }, []);

  useEffect(() => {
    const audio = track.current;
    const onPlaying = () => setAudible(true);
    const onPause = () => setAudible(false);
    function onGesture(event) {
      if (!event.target.closest?.('[data-menu-sound]')) sync();
    }
    audio.addEventListener('playing', onPlaying);
    audio.addEventListener('pause', onPause);
    document.addEventListener('click', onGesture, true);
    document.addEventListener('keydown', onGesture, true);
    document.addEventListener('visibilitychange', sync);
    const unsubscribe = useGame.subscribe((state, previous) => {
      if (state.settings !== previous.settings || state.readingStory !== previous.readingStory) sync();
    });
    sync();
    return () => {
      unsubscribe();
      document.removeEventListener('click', onGesture, true);
      document.removeEventListener('keydown', onGesture, true);
      document.removeEventListener('visibilitychange', sync);
      audio.removeEventListener('playing', onPlaying);
      audio.removeEventListener('pause', onPause);
      audio.pause();
    };
  }, [sync]);

  function toggle() {
    const { settings, setSettings } = useGame.getState();
    if (settings.muted || !settings.volume) {
      setSettings({ muted: false, volume: settings.volume || .55 });
    } else if (track.current?.paused) {
      sync();
    } else {
      setSettings({ muted: true });
    }
  }
  return { track, audible, toggle };
}
