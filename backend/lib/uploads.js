// Image uploads from the admin dashboard. Files are checked by their content (not the
// name or the browser's claim), limited in size, and stored in backend/.data/uploads during
// local development. TODO(storage): production object storage (S3-compatible or similar).
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { DATA_DIR } from './store.js';
import { InvalidRequest } from './orders.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const UPLOAD_FOLDERS = ['products', 'categories', 'banners', 'brand'];

/** The real image type from the file's first bytes; SVG is refused (it can carry scripts). */
export function sniffImage(buffer) {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0x89 && buffer.toString('ascii', 1, 4) === 'PNG') return { type: 'image/png', ext: 'png' };
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { type: 'image/jpeg', ext: 'jpg' };
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return { type: 'image/webp', ext: 'webp' };
  return null;
}

export function createUploader({ driver }) {
  return async function saveImage(buffer, folder, publicBase) {
    if (!UPLOAD_FOLDERS.includes(folder)) throw new InvalidRequest('Unknown upload folder.');
    if (!buffer?.length) throw new InvalidRequest('The file is empty.');
    if (buffer.length > MAX_IMAGE_BYTES) throw new InvalidRequest('Images can be up to 5 MB.', 413);
    const kind = sniffImage(buffer);
    if (!kind) throw new InvalidRequest('Please upload a JPG, PNG or WebP image.', 415);
    const name = `${folder}/${Date.now().toString(36)}-${randomBytes(6).toString('hex')}.${kind.ext}`;

    if (driver === 'file') {
      const full = path.join(DATA_DIR, 'uploads', name);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, buffer);
      return `${publicBase}/uploads/${name}`;
    }

    // Placeholder until production image storage exists.
    throw new InvalidRequest('Image uploads are not available on this server yet. Paste an image link instead.', 503);
  };
}
