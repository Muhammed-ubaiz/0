import { Component } from 'react';
import { RefreshCw } from 'lucide-react';
import { whatsappLink } from '../../data/site';

/**
 * Catches render errors so one broken component shows a recovery screen
 * instead of a blank page. Also covers a page chunk that fails to load
 * (for example right after a new version is deployed).
 */
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Page error', error, info?.componentStack);
  }

  componentDidUpdate(previous) {
    // Navigating to another page clears the error.
    if (this.state.error && previous.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
        <h1 className="text-2xl font-bold">Something went wrong</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-ink/70">This page didn’t load properly. Reloading usually fixes it, or message us and we’ll help.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => window.location.reload()} className="inline-flex h-11 items-center gap-2 rounded-md bg-brand px-5 text-sm font-semibold text-white hover:bg-navy">
            <RefreshCw size={16} aria-hidden="true" /> Reload page
          </button>
          <a href={whatsappLink('Hello Ideal Pack, a page on your website did not load for me.')} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center rounded-md border border-navy/25 px-5 text-sm font-semibold text-navy hover:bg-mist">
            WhatsApp us
          </a>
        </div>
      </div>
    );
  }
}
