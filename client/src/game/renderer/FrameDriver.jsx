import { useEffect, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import { monitorDisplay, startFrameLoop } from './frameLoop.js';

export function FrameDriver({ fps }) {
  const advance = useThree(state => state.advance);
  const clock = useThree(state => state.clock);
  const gl = useThree(state => state.gl);
  const monitor = useRef(null);
  useEffect(() => {
    gl.userData ??= {};
    monitor.current = monitorDisplay(hz => { gl.userData.displayHz = hz; });
    return () => { delete gl.userData.displayHz; };
  }, [gl]);
  useEffect(() => startFrameLoop(fps, clock.elapsedTime, advance, monitor.current), [fps, gl, advance, clock]);
  return null;
}
