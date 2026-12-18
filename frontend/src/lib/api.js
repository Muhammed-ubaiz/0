import { appCheckToken } from '../firebase';

// The order and enquiry API. Set VITE_API_URL at build time: either the API's
// full https URL, or "/" when Firebase Hosting rewrites /api/** to the backend.
// Development falls back to the local backend; a production build never calls localhost.
const configured = import.meta.env.VITE_API_URL;
const fallback = import.meta.env.DEV ? 'http://localhost:5000' : null;

export const API_BASE = (configured || fallback || '').replace(/\/$/, '');
export const isApiConfigured = Boolean(configured || fallback);

export class ApiError extends Error {
  constructor(message, { status = 0, unavailable = false, code } = {}) {
    super(message);
    this.status = status;
    // Set by the server for problems the page can fix, like 'prices_changed'.
    this.code = code;
    // True when the API could not be reached at all, so another channel (WhatsApp) should be offered.
    this.unavailable = unavailable;
  }
}

export async function api(path, { method = 'GET', body, token, timeout = 15000, headers = {} } = {}) {
  if (!isApiConfigured) throw new ApiError('Online ordering is not connected yet.', { unavailable: true });

  const check = await appCheckToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(check ? { 'X-Firebase-AppCheck': check } : {}),
        ...headers,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError('We could not reach the server.', { unavailable: true });
  } finally {
    clearTimeout(timer);
  }

  // A hosting fallback page (HTML) is not an API answer, even with status 200.
  const isJson = (response.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : null;
  if (!response.ok || !data) {
    throw new ApiError(data?.error || 'The request could not be completed.', {
      status: response.status,
      code: typeof data?.code === 'string' ? data.code : undefined,
      unavailable: !data || response.status >= 500,
    });
  }
  return data;
}

/** Downloads a file (an invoice PDF) from the API with the user's sign-in token. Resolves with a Blob. */
export async function apiFile(path, { token, timeout = 30000 } = {}) {
  if (!isApiConfigured) throw new ApiError('The order server is not connected yet.', { unavailable: true });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let response;
  try {
    const check = await appCheckToken();
    response = await fetch(`${API_BASE}${path}`, { signal: controller.signal, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(check ? { 'X-Firebase-AppCheck': check } : {}) } });
  } catch {
    throw new ApiError('We could not reach the server.', { unavailable: true });
  } finally {
    clearTimeout(timer);
  }
  const type = response.headers.get('content-type') || '';
  if (!response.ok || !type.includes('application/pdf')) {
    const data = type.includes('application/json') ? await response.json().catch(() => null) : null;
    throw new ApiError(data?.error || 'The file could not be downloaded.', { status: response.status, unavailable: !data || response.status >= 500 });
  }
  return response.blob();
}

/** Saves a Blob as a file, or opens it in a new tab (to print). */
export function saveBlob(blob, filename, { open = false } = {}) {
  const url = URL.createObjectURL(blob);
  if (open) {
    window.open(url, '_blank', 'noopener');
  } else {
    const link = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.append(link);
    link.click();
    link.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
