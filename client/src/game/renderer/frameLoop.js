// Infer the display's upper refresh rate from a regular run of native rAF
// callbacks. Keep the fastest stable sample when rendering later gets heavy.
export function monitorDisplay(report) {
  const gaps = new Float64Array(16);
  let count = 0;
  let fastest = 0;
  report(60);
  return gap => {
    if (gap < 1 || gap > 35) {
      count = 0;
      return;
    }
    gaps[count++] = gap;
    if (count !== gaps.length) return;
    count = 0;
    gaps.sort();
    const median = (gaps[7] + gaps[8]) / 2;
    if (gaps[12] - gaps[3] > median * .12) return;
    const hz = Math.round(1000 / median);
    if (hz > fastest) {
      fastest = hz;
      report(hz);
    }
  };
}

// R3F's manual advance() takes elapsed seconds. rAF supplies milliseconds.
// Keep the presentation deadlines independent of simulation time so that
// non-divisible refresh rates and missed frames still account for real motion.
export function startFrameLoop(fps, elapsed, advance, measureGap, win = window, doc = document) {
  const interval = fps === 'native' ? 0 : 1000 / fps;
  const tolerance = 0.1; // rAF timestamps are rounded in some browsers.
  let handle = null;
  let previous = null;
  let lastPulse = null;
  let deadline = 0;
  let running = true;

  function frame(now) {
    handle = null;
    if (!running || doc.hidden) return;
    if (lastPulse !== null) measureGap(now - lastPulse);
    lastPulse = now;
    if (previous === null) {
      previous = now;
      deadline = now + interval;
    } else if (now > previous && (interval === 0 || now + tolerance >= deadline)) {
      elapsed += (now - previous) / 1000;
      previous = now;
      if (interval > 0) {
        const periods = 1 + Math.floor((now + tolerance - deadline) / interval);
        deadline += periods * interval;
      }
      advance(elapsed);
    }
    if (running) handle = win.requestAnimationFrame(frame);
  }
  function visibility() {
    if (handle !== null) win.cancelAnimationFrame(handle);
    handle = null;
    previous = null;
    lastPulse = null;
    if (running && !doc.hidden) handle = win.requestAnimationFrame(frame);
  }
  doc.addEventListener('visibilitychange', visibility);
  visibility();
  return () => {
    running = false;
    doc.removeEventListener('visibilitychange', visibility);
    if (handle !== null) win.cancelAnimationFrame(handle);
  };
}
