// Errors the admin data layer throws; `status` matches what the old API returned,
// so pages handle them the same way (403 = role not allowed, 404 = not found, 409 = conflict).
export class InvalidRequest extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export const isEmail = (value) => /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[a-z]{2,}$/i.test(String(value ?? '').trim()) && String(value).length <= 254;
