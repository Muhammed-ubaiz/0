const bar = 'animate-pulse rounded-sm bg-navy/[0.07] motion-reduce:animate-none';

/** Grey outlines of a page while its code or data loads. A full screen tall, so the footer doesn't jump. */
export default function PageSkeleton() {
  return (
    <div className="shell min-h-screen py-8" role="status">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true">
        <div className={`h-3.5 w-40 ${bar}`} />
        <div className={`mt-5 h-8 w-64 max-w-full ${bar}`} />
        <div className="mt-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index} className="rounded-md border border-line p-3">
              <div className={`aspect-square ${bar}`} />
              <div className={`mt-3 h-3 w-1/2 ${bar}`} />
              <div className={`mt-2 h-3 ${bar}`} />
              <div className={`mt-4 h-9 ${bar}`} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
