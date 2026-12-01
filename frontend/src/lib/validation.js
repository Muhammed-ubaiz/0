// Form checks shared by checkout and the contact form. backend/lib/orders.js repeats them on the server.

const PHONE_SEPARATORS = /[\s\-().]/g;

/** UAE mobile (05x xxx xxxx) or landline (0x xxx xxxx), with or without +971 / 00971. */
export function isUaePhone(value) {
  const digits = String(value ?? '').replace(PHONE_SEPARATORS, '');
  return /^(?:\+971|00971|0)(?:5[024568]\d{7}|[234679]\d{7})$/.test(digits);
}

export function isEmail(value) {
  return /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)*\.[a-z]{2,}$/i.test(String(value ?? '').trim());
}

export const hasText = (value, min = 2) => String(value ?? '').trim().length >= min;

/** Returns { field: message } for every problem; an empty object means the values are fine. */
export function validate(values, rules) {
  const errors = {};
  for (const [field, check] of Object.entries(rules)) {
    const message = check(values[field] ?? '', values);
    if (message) errors[field] = message;
  }
  return errors;
}

export const rules = {
  name: (value) => (hasText(value) ? '' : 'Please enter your name.'),
  email: (value) => (isEmail(value) ? '' : 'Please enter a valid email address, like name@company.com.'),
  phone: (value) => (isUaePhone(value) ? '' : 'Please enter a UAE phone number, like 050 123 4567 or +971 50 123 4567.'),
  address: (value) => (hasText(value, 5) ? '' : 'Please enter your street address.'),
  message: (value) => (hasText(value, 5) ? '' : 'Please tell us a little about what you need.'),
};

export const EMIRATES = ['Dubai', 'Abu Dhabi', 'Sharjah', 'Ajman', 'Umm Al Quwain', 'Ras Al Khaimah', 'Fujairah'];

/** Checks for the business details that unlock wholesale packs (the server repeats them). */
export const businessRules = {
  businessName: (value) => (hasText(value) ? '' : 'Please enter your shop or business name.'),
  phone: rules.phone,
  area: (value) => (hasText(value) ? '' : 'Please enter the area or city of your shop.'),
  address: (value) => (hasText(value, 5) ? '' : 'Please enter your shop address.'),
};

export const emptyBusiness = { businessName: '', contactName: '', phone: '', emirate: 'Dubai', area: '', address: '' };
