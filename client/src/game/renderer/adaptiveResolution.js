// Decide from a window of delivered frames. A single missed refresh or a
// 90 FPS cap alternating between refresh slots should not resize the canvas.
export function createResolutionMonitor() {
  let step = 0;
  let frames = 0;
  let seconds = 0;
  let stableSeconds = 0;
  let recoveryDelay = 9;
  let lastWasIncrease = false;

  function resetSamples() {
    frames = 0;
    seconds = 0;
    stableSeconds = 0;
  }

  function sample(delta, targetHz) {
    if (!(delta > 0) || !(targetHz > 0)) return;
    if (delta > 1) {
      resetSamples();
      return;
    }
    seconds += delta;
    frames++;
    if (seconds < 1.5 || frames < 6) return;

    const frameCost = seconds * targetHz / frames;
    stableSeconds = frameCost <= 1.06 ? stableSeconds + seconds : 0;
    frames = 0;
    seconds = 0;

    // Fast relief under sustained load, slow recovery after the scene settles.
    // Back off a failed increase to avoid repeatedly resizing at the same spot.
    if (frameCost > 1.19 && step < 4) {
      if (lastWasIncrease) recoveryDelay = Math.min(60, recoveryDelay * 2);
      step++;
      lastWasIncrease = false;
    } else if (step > 0 && stableSeconds >= recoveryDelay) {
      step--;
      lastWasIncrease = true;
      stableSeconds = 0;
    } else return;

    return (10 - step) / 10;
  }

  return { sample, resetSamples };
}
