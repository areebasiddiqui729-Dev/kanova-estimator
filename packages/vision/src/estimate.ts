// Node entry point: prepares raw photos with sharp, then runs the runtime-neutral core.
import sharp from 'sharp';
import { estimateFromJpegs, type EstimateOptions } from './core.ts';
import type { VisionResult } from './schema.ts';

/** Longest edge sent to the model; larger images cost more without adding detail. */
const MAX_EDGE_PX = 1568;

/** Auto-rotates from EXIF, shrinks to MAX_EDGE_PX and re-encodes as JPEG. Returns base64. */
export async function preparePhoto(data: Buffer): Promise<string> {
  const jpeg = await sharp(data)
    .rotate()
    .resize({ width: MAX_EDGE_PX, height: MAX_EDGE_PX, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return jpeg.toString('base64');
}

export async function estimateSurfaces(photos: Buffer[], opts: EstimateOptions): Promise<VisionResult> {
  return estimateFromJpegs(await Promise.all(photos.map(preparePhoto)), opts);
}
