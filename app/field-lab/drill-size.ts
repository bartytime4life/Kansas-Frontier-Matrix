/** How many feet the screen holds while drilling. A short log is drawn larger, so it is still worth looking at. */
export const windowOf = (depth: number) => Math.max(8, Math.min(64, depth * 0.44));
/** Half the column's width, in feet of the drawing. The width is only for looking; the real hole is a few inches across. */
export const radiusOf = (depth: number) => windowOf(depth) * 0.2;
