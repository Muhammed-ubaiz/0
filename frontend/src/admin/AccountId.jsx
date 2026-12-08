import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** The signed-in account's ID, which a super admin needs to grant access (Settings → Team). */
export default function AccountId({ uid }) {
  const [copied, setCopied] = useState(false);
  if (!uid) return null;
  return (
    <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
      <span className="whitespace-nowrap text-ink/55">Account ID:</span>
      <code className="select-all break-all rounded bg-white px-1.5 py-0.5 font-mono text-ink ring-1 ring-line">{uid}</code>
      <button
        type="button"
        onClick={() => navigator.clipboard?.writeText(uid).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
        className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold text-blue hover:bg-sky"
      >
        {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />} {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}
