import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Open dialogs, newest last. Only the top one handles the keyboard.
const stack = [];
let pageOverflow = '';

/**
 * Keyboard behaviour for a modal dialog: moves focus inside when it opens,
 * keeps Tab inside, closes on Escape, locks page scroll and puts focus back
 * where it was on close. Attach the returned ref to the dialog element.
 */
export function useDialog(onClose, open = true) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);

  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const node = ref.current;
    if (!node) return undefined;
    const previous = document.activeElement;
    stack.push(node);

    const focusables = () => [...node.querySelectorAll(FOCUSABLE)].filter((element) => element.getClientRects().length > 0);
    const initial = node.querySelector('[autofocus], [data-autofocus]') ?? focusables()[0] ?? node;
    if (initial === node && !node.hasAttribute('tabindex')) node.setAttribute('tabindex', '-1');
    initial.focus({ preventScroll: true });

    const onKey = (event) => {
      if (stack[stack.length - 1] !== node) return;
      // A question or alert on top of this dialog handles its own keys (lib/alert.js).
      if (document.querySelector('.swal2-popup.swal2-modal')) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!node.contains(active)) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    if (stack.length === 1) pageOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);

    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(node), 1);
      if (!stack.length) document.body.style.overflow = pageOverflow;
      // Hand focus back only when no other dialog has taken over (e.g. a menu that opened a pop-up).
      if (!stack.length && previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [open]);

  return ref;
}
