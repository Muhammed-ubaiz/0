import { useSyncExternalStore } from 'react';
import { getProduct } from './catalog';

/**
 * A small list of product handles kept in localStorage and shared by every
 * component that reads it (compare list, recently viewed). Only handles are
 * stored; products are always read back from the catalogue.
 */
function storedList(key, max) {
  const listeners = new Set();
  let cache = null;

  const read = () => {
    if (cache) return cache;
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? '[]');
      cache = Array.isArray(raw) ? raw.filter((handle) => typeof handle === 'string' && getProduct(handle)).slice(0, max) : [];
    } catch {
      cache = [];
    }
    return cache;
  };

  const write = (next) => {
    cache = next.slice(0, max);
    try {
      localStorage.setItem(key, JSON.stringify(cache));
    } catch {
      // Storage can be blocked (private mode); the list still works for this visit.
    }
    listeners.forEach((listener) => listener());
  };

  const subscribe = (listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  return {
    use: () => useSyncExternalStore(subscribe, read, () => []),
    add: (handle) => write([handle, ...read().filter((item) => item !== handle)]),
    remove: (handle) => write(read().filter((item) => item !== handle)),
    toggle: (handle) => (read().includes(handle) ? write(read().filter((item) => item !== handle)) : read().length < max && write([...read(), handle])),
    clear: () => write([]),
    max,
  };
}

export const COMPARE_MAX = 4;
export const compareList = storedList('idealpack_compare', COMPARE_MAX);
export const recentlyViewed = storedList('idealpack_recent', 12);
