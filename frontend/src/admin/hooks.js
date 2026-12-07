// Small hooks and helpers shared by the admin components.
import { createContext, useContext, useEffect, useRef, useState } from 'react';

export const cx = (...parts) => parts.filter(Boolean).join(' ');

export function usePaged(rows, size = 25) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages);
  return { rows: rows.slice((current - 1) * size, current * size), page: current, pages, total: rows.length, setPage };
}

// Promise-based confirmation: `if (await confirm({...})) doIt()`. ConfirmProvider is in ui.jsx.
export const ConfirmContext = createContext(null);
export const useConfirm = () => useContext(ConfirmContext);

/** Closes a popover when clicking outside it or pressing Escape. */
export function useDismiss(open, onClose) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (event) => !ref.current?.contains(event.target) && onClose();
    const onKey = (event) => event.key === 'Escape' && onClose();
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);
  return ref;
}
