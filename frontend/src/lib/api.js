// The order and enquiry API. Set VITE_API_URL at build time: either the API's
// full https URL, or "/" when Firebase Hosting rewrites /api/** to the backend.
// Development falls back to the local backend; a production build never calls localhost.
const configured = import.meta.env.VITE_API_URL;
const fallback = import.meta.env.DEV ? 'http://localhost:5000' : null;

export const API_BASE = (configured || fallback || '').replace(/\/$/, '');
export const isApiConfigured = Boolean(configured || fallback);

export class ApiError extends Error {
  constructor(message, { status = 0, unavailable = false } = {}) {
    super(message);
    this.status = status;
    // True when the API could not be reached at all, so another channel (WhatsApp) should be offered.
    this.unavailable = unavailable;
  }
}

export async function api(path, { method = 'GET', body, token, timeout = 15000, headers = {} } = {}) {
  if (!isApiConfigured) throw new ApiError('Online ordering is not connected yet.', { unavailable: true });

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
      unavailable: !data || response.status >= 500,
    });
  }
  return data;
}
