import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGame } from '../../store/game.js';
import { createResolutionMonitor } from './adaptiveResolution.js';

export function AdaptiveResolution({ enabled, fps, onChange }) {
  const monitor = useMemo(createResolutionMonitor, []);
  useEffect(() => monitor.resetSamples(), [monitor, enabled, fps]);
  useFrame(({ gl }, delta) => {
    if (!enabled || !useGame.getState().ready) return;
    const displayHz = gl.userData?.displayHz || 60;
    const target = fps === 'native' ? displayHz : Math.min(displayHz, fps);
    const factor = monitor.sample(delta, target);
    if (factor !== undefined) onChange(factor);
  }, -2);
  return null;
}
