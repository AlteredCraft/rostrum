// A PNG's size in pixels, from its header.
export const pngSize = png => [png.readUInt32BE(16), png.readUInt32BE(20)];
// Chrome rounds a fractional size either way.
export const sized = (png, w, h) => { const [pw, ph] = pngSize(png); return Math.abs(pw - w) <= 1 && Math.abs(ph - h) <= 1; };
