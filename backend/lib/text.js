// Copy of frontend/src/lib/text.js (the backend is deployed on its own).
const NAMED = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', times: '×', deg: '°', reg: '®', trade: '™', hellip: '…' };

/**
 * Turns HTML entities left over from the Shopify export ("Hot &amp; Cold")
 * into plain text. Runs twice to undo double encoding ("&amp;amp;").
 */
export function decodeEntities(value) {
  if (typeof value !== 'string' || !value.includes('&')) return value;
  const once = (text) =>
    text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
      if (code[0] === '#') {
        const point = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(point) && point > 0 && point < 0x110000 ? String.fromCodePoint(point) : match;
      }
      return NAMED[code.toLowerCase()] ?? match;
    });
  return once(once(value));
}
