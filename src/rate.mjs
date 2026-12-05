// How many frames a second a take's page gave. Chrome sends a frame only when the page repaints, so the rate over the
// whole take counts every still moment as none; the busiest second says what the machine gave while the page moved.
export function rates({ frames, start, end }) {
  const seconds = (end - start) / 1000;
  let busiest = 0, from = 0;
  frames.forEach((f, to) => { while (frames[from].t <= f.t - 1000) from++; busiest = Math.max(busiest, to - from + 1); });
  return { frames: frames.length, seconds, overall: frames.length / seconds, busiest };
}

// The rate over the take is left out of the sentence: it reads as a fault and is not one.
export const describe = r => `${r.frames} frames in ${r.seconds.toFixed(1)} s (a page gives frames only while it changes), ${r.busiest} in its busiest second`;
