import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'game-router';
import { useGame } from '../store/game.js';
const panels = ['chapters', 'journal', 'settings', 'controls', 'hud', 'credits', 'developer', 'developer/donate', 'donate', 'account'];
export function Navigation() {
  const {
      pathname
    } = useLocation(),
    navigate = useNavigate(),
    last = useRef(null),
    {
      modal,
      playing
    } = useGame();
  useEffect(() => {
    if (last.current === pathname) return;
    const firstLocation=last.current===null;
    last.current = pathname;
    const panel = pathname.slice(1);
    const g = useGame.getState();
    if (panels.includes(panel) && !g.playing) g.open(panel);else if (pathname === '/play' && !g.playing && g.save.started) g.start();else if (pathname === '/') {
      // On cold startup the intro already owns the game. Let the URL effect
      // publish /play before interpreting a later visit to / as a menu request.
      if(firstLocation && g.playing && g.openingOrigin==='startup')return;
      if (g.playing) g.home();else g.close();
    }
  }, [pathname]);
  useEffect(() => {
    const g = useGame.getState(),
      to = g.playing ? '/play' : panels.includes(g.modal) ? '/' + g.modal : '/';
    if (to !== last.current) {
      last.current = to;
      navigate(to, {
        replace: to === '/' || playing
      });
    }
  }, [modal, playing, navigate]);
  return null;
}
