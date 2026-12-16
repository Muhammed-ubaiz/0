import { passwordStrength } from '../../lib/validation';

const LABELS = ['Too weak', 'Fair', 'Good', 'Strong'];
const COLOURS = ['bg-red', 'bg-blue/50', 'bg-blue', 'bg-success'];

export default function PasswordStrength({ value }) {
  if (!value) return null;
  const score = passwordStrength(value);
  return (
    <div className="mt-2 flex items-center gap-3" role="status">
      <span className="grid flex-1 grid-cols-4 gap-1" aria-hidden="true">
        {LABELS.map((label, index) => (
          <span key={label} className={`h-1.5 rounded-full transition-colors ${index <= score ? COLOURS[score] : 'bg-line'}`} />
        ))}
      </span>
      <span className="text-[12.5px] font-semibold text-ink/75"><span className="sr-only">Password strength: </span>{LABELS[score]}</span>
    </div>
  );
}
