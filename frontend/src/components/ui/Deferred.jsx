import { useEffect, useRef, useState } from 'react';

/**
 * Renders its content once it comes within `margin` of the screen, and keeps it after that.
 * Until then an empty block of about the same height holds the place, so long pages start with
 * fewer elements and less work, and nothing visible moves when the content arrives.
 */
export default function Deferred({ children, minHeight = 480, margin = '800px' }) {
  const box = useRef(null);
  const [shown, setShown] = useState(() => typeof IntersectionObserver === 'undefined');

  useEffect(() => {
    if (shown) return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown(true);
      },
      { rootMargin: `${margin} 0px` },
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [shown, margin]);

  if (shown) return children;
  return <div ref={box} style={{ minHeight }} aria-hidden="true" />;
}
