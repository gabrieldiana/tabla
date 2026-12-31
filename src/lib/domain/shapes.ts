import type { TableShape } from "./types";

/** Default footprint of each table shape on the 1000×620 floor canvas. */
export const SHAPE_SIZE: Record<TableShape, { w: number; h: number }> = {
  round2: { w: 120, h: 120 },
  square4: { w: 145, h: 145 },
  round6: { w: 180, h: 180 },
  long8: { w: 280, h: 180 },
  booth: { w: 165, h: 165 },
  hightop: { w: 110, h: 110 },
  lounge: { w: 190, h: 190 },
};
