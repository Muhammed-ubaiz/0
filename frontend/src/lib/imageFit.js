import fit from '../data/image-fit.json';
import { hostedName } from './catalog';

/**
 * Many product photos carry a wide white margin. The photo is zoomed (and re-centred) by the amount
 * measured for it in data/image-fit.json (scripts/image-fit.py), so the product fills most of its tile
 * without being stretched or cropped. Photos not listed (already full, or not hosted) stay as they are.
 * Use as the style of a wrapper with `[transform:var(--fit,none)]` around the photo.
 */
export const fitStyle = (url) => {
  const zoom = fit[hostedName(url)];
  return zoom ? { '--fit': `translate(${zoom[1]}%, ${zoom[2]}%) scale(${zoom[0]})` } : undefined;
};
