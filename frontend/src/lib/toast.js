import { useSyncExternalStore } from 'react';

// A tiny toast queue: toast('Saved to wishlist') from anywhere, rendered by <Toaster />.
let toasts = [];
let nextId = 1;
const listeners = new Set();
const emit = () => listeners.forEach((listener) => listener());

export function dismissToast(id) {
  toasts = toasts.filter((item) => item.id !== id);
  emit();
}

export function toast(message, { tone = 'info', action } = {}) {
  const id = nextId++;
  toasts = [...toasts.slice(-2), { id, message, tone, action }];
  emit();
  setTimeout(() => dismissToast(id), 3200);
}

export const useToasts = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => toasts,
    () => toasts,
  );
