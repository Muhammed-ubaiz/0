import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ImagePlus, Link2, Loader2, Star, Trash2 } from 'lucide-react';
import { imageUrl } from '../lib/catalog';
import { toast } from '../lib/alert';
import { uploadImage } from './lib';
import { useSession } from './useSession';
import { AButton } from './ui';
import { cx } from './hooks';

/**
 * Image list with uploads, previews and ordering. The first image is the main one.
 * `max` 1 turns it into a single-image picker (categories, banners, logo).
 *
 * Uploads need Firebase Storage (new buckets need the Blaze plan). They are ready in the code and
 * switch on with VITE_STORAGE_ENABLED=true at build time once Storage exists. Until then, images
 * are added by link, from hosts the store's security policy (firebase.json, img-src) displays.
 */
const STORAGE_ENABLED = import.meta.env.VITE_STORAGE_ENABLED === 'true';
// The store's own photos (public/img) and Firebase Storage. The old Shopify store isn't accepted: it is being closed.
const IMAGE_HOSTS = ['idealpack-store.web.app', 'idealpack-store.firebaseapp.com', 'firebasestorage.googleapis.com'];
function linkProblem(link) {
  let parsed;
  try {
    parsed = new URL(link);
  } catch {
    return 'That isn’t a valid link.';
  }
  if (parsed.protocol !== 'https:') return 'Use an https:// link.';
  const host = parsed.hostname.toLowerCase();
  if (!IMAGE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
    return `The store can only show images from ${IMAGE_HOSTS.join(', ')}. Images from other sites would be blocked on the live store.`;
  }
  return '';
}
export default function ImageManager({ value, onChange, folder, max = 12, label = 'Images', hint }) {
  const { user } = useSession();
  const input = useRef(null);
  const [busy, setBusy] = useState(0);
  const [url, setUrl] = useState('');
  const list = value ?? [];

  const add = async (files) => {
    const room = max - list.length;
    const chosen = [...files].slice(0, Math.max(0, room));
    if (!chosen.length) return toast(`Up to ${max} ${max === 1 ? 'image' : 'images'}.`, { tone: 'error' });
    setBusy(chosen.length);
    const uploaded = [];
    for (const file of chosen) {
      try {
        uploaded.push(await uploadImage(user, file, folder));
      } catch (error) {
        toast(`${file.name}: ${error.message}`, { tone: 'error' });
      }
      setBusy((n) => n - 1);
    }
    if (uploaded.length) onChange(max === 1 ? uploaded.slice(0, 1) : [...list, ...uploaded]);
  };

  const move = (index, step) => {
    const next = [...list];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onChange(next);
  };

  return (
    <div>
      <p className="mb-1 text-[13px] font-semibold text-ink/80">{label}</p>
      <ul className={cx('grid gap-2', max === 1 ? 'grid-cols-1 sm:max-w-xs' : 'grid-cols-3 sm:grid-cols-4')}>
        {list.map((src, index) => (
          <li key={`${src}-${index}`} className="group relative overflow-hidden rounded-md border border-line bg-white">
            <img src={imageUrl(src, 300)} alt="" className={cx('w-full bg-white object-contain p-1.5', max === 1 ? 'aspect-[16/7]' : 'aspect-square')} />
            {index === 0 && max > 1 && <span className="absolute left-1 top-1 flex items-center gap-1 rounded bg-brand px-1.5 py-0.5 text-[10.5px] font-bold text-white"><Star size={10} aria-hidden="true" />Main</span>}
            <div className="absolute inset-x-0 bottom-0 flex justify-between bg-white/95 p-1 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              {max > 1 ? (
                <span className="flex">
                  <AButton variant="ghost" size="icon" className="size-7" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move earlier"><ArrowLeft size={14} /></AButton>
                  <AButton variant="ghost" size="icon" className="size-7" onClick={() => move(index, 1)} disabled={index === list.length - 1} aria-label="Move later"><ArrowRight size={14} /></AButton>
                </span>
              ) : <span />}
              <AButton variant="ghost" size="icon" className="size-7 text-red" onClick={() => onChange(list.filter((_, i) => i !== index))} aria-label="Remove image"><Trash2 size={14} /></AButton>
            </div>
          </li>
        ))}
        {list.length < max && (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                add(event.dataTransfer.files);
              }}
              disabled={busy > 0 || !STORAGE_ENABLED}
              title={STORAGE_ENABLED ? undefined : 'Uploads start once Firebase Storage is switched on'}
              className={cx('flex w-full flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-line bg-white text-[12px] font-semibold text-ink/65 transition-colors hover:border-brand/50 hover:text-brand', max === 1 ? 'aspect-[16/7]' : 'aspect-square')}
            >
              {busy ? <Loader2 size={20} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={20} aria-hidden="true" />}
              {busy ? `Uploading ${busy}…` : STORAGE_ENABLED ? 'Upload' : 'Uploads off'}
            </button>
          </li>
        )}
      </ul>
      <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple={max > 1} className="sr-only" tabIndex={-1} onChange={(event) => { add(event.target.files); event.target.value = ''; }} />
      {list.length < max && (
        <div className="mt-2 flex gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Image link</span>
            <Link2 size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink/40" aria-hidden="true" />
            <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="…or paste an https:// image link" className="h-9 w-full rounded-md border border-line pl-8 pr-2 text-[13px]" />
          </label>
          <AButton
            size="sm"
            variant="secondary"
            className="h-9"
            disabled={!/^https:\/\/\S+$/i.test(url.trim())}
            onClick={() => {
              const problem = linkProblem(url.trim());
              if (problem) return toast(problem, { tone: 'error' });
              onChange(max === 1 ? [url.trim()] : [...list, url.trim()]);
              setUrl('');
            }}
          >
            Add
          </AButton>
        </div>
      )}
      <p className="mt-1 text-[12px] text-ink/65">{hint ?? 'JPG, PNG or WebP, up to 5 MB each. Drag to the box or click to upload.'}</p>
      {!STORAGE_ENABLED && <p className="mt-1 text-[12px] text-[#8a5a00]">Image uploads start once Firebase Storage is switched on (it needs the Blaze plan). Until then, paste a link to an image already on idealpackstore.com.</p>}
    </div>
  );
}
