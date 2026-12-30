// The admin dashboard's data layer: the order server's admin API (/api/admin/*, backend/routes/admin.js),
// which checks the staff member's role and permission on every request. The pages call
// `call('/products', { method: 'POST', body })` and never care where data lives.
// (This replaced the old Firestore and Firebase Storage layer.)
import { API_BASE, ApiError, api, isApiConfigured } from '../lib/api';
import { InvalidRequest } from './shared/errors';

const UPLOAD_FOLDERS = ['products', 'categories', 'banners', 'brand'];

/** The API's refusals as the errors the pages already show. */
function explain(error) {
  if (error instanceof InvalidRequest) return error;
  const status = error?.status || (error?.unavailable ? 503 : 500);
  return Object.assign(new InvalidRequest(error?.message || 'Something went wrong. Please try again.', status), { unavailable: Boolean(error?.unavailable) });
}

/** The admin data layer for one signed-in staff member (`user.getIdToken()` gives their session token). */
export function createAdminApi(user) {
  return async function call(path, { method = 'GET', body } = {}) {
    try {
      return await api(`/api/admin${path}`, { method, body, token: await user.getIdToken(), timeout: 30000 });
    } catch (error) {
      throw explain(error);
    }
  };
}

/** The staff record for a signed-in user ({ role, ... }), or null when they have no admin access. */
export async function readStaff(user) {
  try {
    const me = await api('/api/admin/me', { token: await user.getIdToken() });
    return me?.role ? me : null;
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return null;
    throw explain(error);
  }
}

/** Uploads one image through the order server (it checks the role, type and size) and returns its URL. */
export async function uploadImage(user, file, folder) {
  if (!UPLOAD_FOLDERS.includes(folder)) throw new Error('Unknown upload folder.');
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Please choose a JPG, PNG or WebP image.');
  if (file.size > 5 * 1024 * 1024) throw new Error('Images can be up to 5 MB.');
  if (!isApiConfigured || !user) throw new Error('Image uploads are not available yet. Paste an image link instead.');
  let response;
  try {
    response = await fetch(`${API_BASE}/api/admin/uploads?folder=${encodeURIComponent(folder)}`, {
      method: 'POST',
      headers: { 'Content-Type': file.type, Authorization: `Bearer ${await user.getIdToken()}` },
      body: file,
    });
  } catch {
    throw new Error('We could not reach the server.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.url) throw new Error(data?.error || 'The image could not be uploaded.');
  return data.url;
}
