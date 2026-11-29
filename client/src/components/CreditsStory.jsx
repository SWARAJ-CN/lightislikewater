import React, {useEffect, useRef, useState} from 'react';
import {Square, Volume2} from 'lucide-react';
import {creditsStory} from '../i18n/creditsStory.js';
import {useText} from '../i18n/useText.js';
import {asset} from '../services/assets.js';
import {useGame} from '../store/game.js';

export function CreditsStory({language = 'en'}) {
  const t = useText();
  const {muted, volume} = useGame(state => state.settings);
  const player = useRef(null);
  const request = useRef(0);
  const [reading, setReading] = useState(false);
  const [failed, setFailed] = useState(false);
  const code = Object.hasOwn(creditsStory, language) ? language : 'en';
  const label = reading ? 'Stop reading' : muted || !volume ? 'Enable sound and read the story aloud' : 'Read the story aloud';

  useEffect(() => {
    const audio = player.current;
    function stop() {
      ++request.current;
      audio.pause();
      audio.currentTime = 0;
      setReading(false);
      useGame.setState({readingStory: false});
    }
    const hide = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      ++request.current;
      audio.pause();
      useGame.setState({readingStory: false});
    };
  }, []);

  useEffect(() => {
    player.current.volume = volume;
    if (muted || !volume) player.current.pause();
  }, [muted, volume]);

  function toggle() {
    const audio = player.current;
    const attempt = ++request.current;
    setFailed(false);
    if (reading) {
      audio.pause();
      audio.currentTime = 0;
      setReading(false);
      useGame.setState({readingStory: false});
      return;
    }
    if (muted || !volume) useGame.getState().setSettings({muted: false, volume: volume || .55});
    if (audio.error) audio.load();
    audio.volume = useGame.getState().settings.volume;
    audio.currentTime = 0;
    setReading(true);
    audio.play().catch(() => {
      if (attempt !== request.current) return;
      setReading(false);
      setFailed(true);
      useGame.setState({readingStory: false});
    });
  }

  function finished() {
    if (!player.current?.paused && !player.current?.ended) return;
    setReading(false);
    useGame.setState({readingStory: false});
  }

  return <article className="credits-story" lang={code}>
    <button type="button" className="credits-read" aria-label={t(label)} title={t(label)} onClick={toggle}>
      {reading ? <Square size={17} aria-hidden="true" /> : <Volume2 size={21} aria-hidden="true" />}
    </button>
    {creditsStory[code].map(paragraph => <p key={paragraph}>{paragraph}</p>)}
    {failed && <small role="status">{t('The narration could not play. Try again.')}</small>}
    <audio ref={player} src={asset('/voices/credits-story-' + code + '.mp3')} preload="none"
      onPlaying={() => { if (!player.current.paused) useGame.setState({readingStory: true}); }}
      onEnded={finished} onPause={finished}
      onError={() => { finished(); setFailed(true); }} />
  </article>;
}
