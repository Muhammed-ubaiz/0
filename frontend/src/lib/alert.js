// Every pop-up message on the site and in the admin dashboard, shown with SweetAlert2:
//   toast(message, { tone, action })        a short note in the corner that goes away by itself
//   showAlert({ tone, title, text, ... })   a message to read and close
//   askConfirm({ title, message, ... })     a question; resolves true or false
//
// Messages are always set as text, never as HTML, so names and server messages can't inject
// markup. SweetAlert2 is downloaded the first time a message is needed. It shows one pop-up at
// a time, so messages wait while a question or alert is open instead of closing it.
// The look is in index.css (.ip-alert, .ip-toast).

let library;
const load = () => {
  library ??= import('sweetalert2').then((module) => module.default);
  library.catch(() => {
    library = undefined; // try again next time (for example after a lost connection)
  });
  return library;
};

// The router's navigate function, set by <AlertHost />, so a message's link doesn't reload the page.
let navigate = null;
export const setAlertNavigate = (fn) => {
  navigate = fn;
};
const follow = (action) => {
  if (action.href) window.open(action.href, '_blank', 'noopener,noreferrer');
  else if (navigate) navigate(action.to);
  else if (typeof action.to === 'string') window.location.assign(action.to);
};

// Alerts and questions are shown one after another; toasts wait for the open one to close.
let queue = Promise.resolve();
const modal = (options) => {
  const result = queue.then(load).then((Swal) =>
    Swal.fire({
      heightAuto: false, // don't change the page's own height
      buttonsStyling: false,
      reverseButtons: true,
      ...options,
      customClass: { popup: 'ip-alert', confirmButton: 'ip-alert-button', cancelButton: 'ip-alert-button ip-alert-cancel', ...options.customClass },
    }),
  );
  queue = result.catch(() => {});
  return result;
};

const ICONS = { error: 'error', success: 'success', warning: 'warning' };

export function toast(message, { tone = 'success', action } = {}) {
  queue
    .then(load)
    .then((Swal) =>
      Swal.fire({
        toast: true,
        position: 'top-end',
        icon: ICONS[tone] ?? 'info',
        titleText: message,
        timer: tone === 'error' ? 6000 : 3500,
        timerProgressBar: true,
        buttonsStyling: false,
        showConfirmButton: Boolean(action),
        confirmButtonText: action?.label,
        showCloseButton: true,
        customClass: { popup: 'ip-toast', confirmButton: 'ip-toast-action' },
        didOpen: (popup) => {
          popup.addEventListener('mouseenter', Swal.stopTimer);
          popup.addEventListener('mouseleave', Swal.resumeTimer);
        },
      }),
    )
    .then((result) => {
      if (action && result.isConfirmed) follow(action);
    })
    .catch(() => {
      // The pop-up couldn't be downloaded: an error must still be seen.
      if (tone === 'error') window.alert(message);
    });
}

/** `action` ({ label, to } or { label, href }) adds a second button, for example WhatsApp. */
export async function showAlert({ tone = 'info', title, text, confirmLabel = 'OK', action }) {
  try {
    const result = await modal({
      icon: ICONS[tone] ?? 'info',
      titleText: title,
      text,
      showCancelButton: Boolean(action),
      confirmButtonText: action?.label ?? confirmLabel,
      cancelButtonText: 'Close',
    });
    if (action && result.isConfirmed) follow(action);
  } catch {
    window.alert([title, text].filter(Boolean).join('\n\n'));
  }
}

export const showError = (text, title = 'Something went wrong') => showAlert({ tone: 'error', title, text });

export async function askConfirm({ title, message, danger = false, confirmLabel = 'Confirm', cancelLabel = 'Cancel' }) {
  try {
    const result = await modal({
      icon: danger ? 'warning' : 'question',
      titleText: title,
      text: message,
      showCancelButton: true,
      confirmButtonText: confirmLabel,
      cancelButtonText: cancelLabel,
      focusCancel: danger, // Enter never deletes by accident
      customClass: danger ? { confirmButton: 'ip-alert-button ip-alert-danger' } : {},
    });
    return result.isConfirmed;
  } catch {
    return window.confirm([title, message].filter(Boolean).join('\n\n'));
  }
}

/** A visitor who isn't signed in chose "Add to cart". Signing in brings them back to this page. */
export async function askSignIn() {
  const from = `${window.location.pathname}${window.location.search}`;
  const ok = await askConfirm({ title: 'Please sign in', message: 'Sign in or create an account to add products to your cart.', confirmLabel: 'Sign in', cancelLabel: 'Not now' });
  if (ok) navigate?.('/login', { state: { from } });
}
