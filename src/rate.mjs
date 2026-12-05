// How many frames a second a take's page gave. Chrome sends a frame only when the page repaints, so the rate over the
// whole take counts every still moment as none; the busiest second says what the machine gave while the page moved.
export function rates({ frames, start, end }) {
  const seconds = (end - start) / 1000;
  let busiest = 0, from = 0;
  frames.forEach((f, to) => { while (frames[from].t <= f.t - 1000) from++; busiest = Math.max(busiest, to - from + 1); });
  return { frames: frames.length, seconds, overall: frames.length / seconds, busiest };
}

export const describe = r => `${r.frames} frames in ${r.seconds.toFixed(1)} s: ${r.overall.toFixed(1)} a second over the take, ${r.busiest} in its busiest second`;
