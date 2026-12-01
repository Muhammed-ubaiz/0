// Use heading="h1" when the empty state is the whole page (not found, empty cart page).
export default function EmptyState({ icon: Icon, title, text, heading: Heading = 'h2', children }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-20 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-mist text-blue">
        <Icon size={26} aria-hidden="true" />
      </span>
      <Heading className="mt-5 text-2xl font-bold">{title}</Heading>
      <p className="mt-2 text-[15px] leading-relaxed text-ink/70">{text}</p>
      {children && <div className="mt-6 flex flex-wrap justify-center gap-3">{children}</div>}
    </div>
  );
}
