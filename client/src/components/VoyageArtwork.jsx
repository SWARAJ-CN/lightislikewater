import React, { useEffect, useRef } from 'react';
import { asset } from '../services/assets.js';

export function VoyageArtwork() {
  const ref = useRef(null);
  useEffect(() => {
    const video = ref.current;
    if (!video.canPlayType('video/mp4')) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const connection = navigator.connection;
    let inView = !window.IntersectionObserver;
    let failed = false;
    let disposed = false;

    function clearSource() {
      video.classList.remove('has-frame');
      if (video.hasAttribute('src')) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    }
    function sync() {
      if (disposed || failed) return;
      if (motion.matches || connection?.saveData) {
        clearSource();
        return;
      }
      if (!inView || document.hidden) {
        video.pause();
        return;
      }
      if (!video.hasAttribute('src')) video.src = asset('/art/golden-voyage-motion.mp4');
      if (video.paused) video.play()?.catch(() => {
        // A trusted input gesture can retry muted playback on restricted browsers.
      });
    }
    function playing() { video.classList.add('has-frame'); }
    function error() {
      if (!video.hasAttribute('src')) return;
      failed = true;
      clearSource();
    }
    video.muted = true;
    video.addEventListener('playing', playing);
    video.addEventListener('error', error);
    const observer = window.IntersectionObserver && new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer?.observe(video);
    motion.addEventListener?.('change', sync);
    connection?.addEventListener('change', sync);
    document.addEventListener('visibilitychange', sync);
    document.addEventListener('click', sync);
    sync();
    return () => {
      disposed = true;
      observer?.disconnect();
      motion.removeEventListener?.('change', sync);
      connection?.removeEventListener('change', sync);
      document.removeEventListener('visibilitychange', sync);
      document.removeEventListener('click', sync);
      video.removeEventListener('playing', playing);
      video.removeEventListener('error', error);
      clearSource();
    };
  }, []);
  return <div className="hero-art" aria-hidden="true">
    <video ref={ref} className="voyage-motion" muted loop playsInline disablePictureInPicture preload="none" tabIndex={-1}/>
  </div>;
}
