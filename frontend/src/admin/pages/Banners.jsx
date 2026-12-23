import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, ImageOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { imageUrl } from '../../lib/catalog';
import { showError, toast } from '../../lib/alert';
import ImageManager from '../ImageManager';
import Picker from '../Picker';
import { date } from '../lib';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Empty, ErrorNote, Input, Modal, PageHeader, Select, Skeleton, Tabs, Textarea, Toggle } from '../ui';
import { useConfirm } from '../hooks';

const toLocal = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16) : '');
const liveState = (banner) => {
  const now = new Date().toISOString();
  if (!banner.active) return ['Off', 'neutral'];
  if (banner.startsAt && banner.startsAt > now) return [`Starts ${date(banner.startsAt)}`, 'amber'];
  if (banner.endsAt && banner.endsAt <= now) return ['Ended', 'red'];
  return ['Live', 'green'];
};

function Preview({ banner }) {
  const dark = banner.theme !== 'light';
  return (
    <div className={`relative aspect-[16/6] overflow-hidden rounded-md ${dark ? 'bg-navy' : 'bg-sky'}`}>
      {banner.desktopImage && <img src={imageUrl(banner.desktopImage, 900)} alt="" className="absolute inset-0 size-full object-cover" />}
      <div className={`absolute inset-0 ${dark ? 'bg-gradient-to-r from-navy/90 via-navy/50 to-transparent' : 'bg-gradient-to-r from-sky/95 via-sky/60 to-transparent'}`} />
      <div className="relative flex h-full max-w-[60%] flex-col justify-center p-4 sm:p-6">
        {banner.eyebrow && <p className={`text-[9px] font-bold uppercase tracking-[0.14em] sm:text-[10px] ${dark ? 'text-white/80' : 'text-blue'}`}>{banner.eyebrow}</p>}
        <p className={`mt-1 text-[14px] font-extrabold leading-tight sm:text-[20px] ${dark ? 'text-white' : 'text-navy'}`}>{banner.heading || 'Heading'}</p>
        {banner.subheading && <p className={`mt-1 line-clamp-2 text-[10px] sm:text-[12px] ${dark ? 'text-white/80' : 'text-ink/70'}`}>{banner.subheading}</p>}
        {banner.buttonText && <span className={`mt-2 inline-flex w-fit rounded px-2.5 py-1 text-[10px] font-bold sm:text-[11px] ${dark ? 'bg-white text-brand' : 'bg-brand text-white'}`}>{banner.buttonText}</span>}
      </div>
    </div>
  );
}

function BannerDialog({ banner, onClose, onSaved }) {
  const { call } = useSession();
  const editing = Boolean(banner.id);
  const [form, setForm] = useState({ eyebrow: '', heading: '', subheading: '', buttonText: '', buttonLink: '', desktopImage: '', mobileImage: '', theme: 'dark', order: 0, active: true, ...banner, startsAt: toLocal(banner.startsAt), endsAt: toLocal(banner.endsAt) });
  const [saving, setSaving] = useState(false);
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const bind = (key) => ({ value: form[key] ?? '', onChange: (event) => set({ [key]: event.target.value }) });

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...form, startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null, endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null };
      await call(editing ? `/banners/${banner.id}` : '/banners', { method: editing ? 'PUT' : 'POST', body });
      toast('Banner saved');
      onSaved();
    } catch (err) {
      showError(err.message, 'Banner not saved');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      size="lg"
      title={`${editing ? 'Edit' : 'Add'} ${form.placement === 'wholesale' ? 'wholesale banner' : 'homepage slide'}`}
      onClose={onClose}
      footer={<><AButton variant="secondary" onClick={onClose}>Cancel</AButton><AButton onClick={save} loading={saving}>Save banner</AButton></>}
    >
      <div className="space-y-4">
        <div>
          <p className="mb-1 text-[13px] font-semibold text-ink/80">Preview</p>
          <Preview banner={form} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <ImageManager label="Desktop image" hint="1920 × 800 px or similar, JPG or WebP." max={1} folder="banners" value={form.desktopImage ? [form.desktopImage] : []} onChange={(list) => set({ desktopImage: list[0] ?? '' })} />
          <ImageManager label="Mobile image (optional)" hint="768 × 1000 px. The desktop image is used if empty." max={1} folder="banners" value={form.mobileImage ? [form.mobileImage] : []} onChange={(list) => set({ mobileImage: list[0] ?? '' })} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Small label" maxLength={60} placeholder="Everyday packaging essentials" {...bind('eyebrow')} />
          <Select label="Text colour" {...bind('theme')}>
            <option value="dark">White text on a dark photo</option>
            <option value="light">Dark text on a light photo</option>
          </Select>
          <Input className="sm:col-span-2" label="Heading" required maxLength={90} {...bind('heading')} />
          <Textarea className="sm:col-span-2" rows={2} label="Subheading" maxLength={200} {...bind('subheading')} />
          <Input label="Button text" maxLength={40} {...bind('buttonText')} />
          <Input label="Button link" placeholder="/shop or https://…" hint="A page on this site starts with /." {...bind('buttonLink')} />
          <Input label="Starts (optional)" type="datetime-local" {...bind('startsAt')} />
          <Input label="Ends (optional)" type="datetime-local" {...bind('endsAt')} />
          <Input label="Display order" type="number" min="0" {...bind('order')} />
          <div className="self-end"><Toggle label="Active" checked={form.active} onChange={(active) => set({ active })} /></div>
        </div>
      </div>
    </Modal>
  );
}

function BannerList({ banners, placement, reload }) {
  const { call } = useSession();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(null);
  const list = banners.filter((banner) => banner.placement === placement).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const activeCount = list.filter((banner) => banner.active).length;

  const remove = async (banner) => {
    if (!(await confirm({ title: 'Delete this banner?', message: `“${banner.heading}” will be removed. This cannot be undone.`, danger: true, confirmLabel: 'Delete' }))) return;
    try {
      await call(`/banners/${banner.id}`, { method: 'DELETE' });
      toast('Banner deleted');
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13.5px] text-ink/65">
          {placement === 'home' ? `The retail homepage shows up to two slides (${activeCount}/2 active). With none, the built-in slides show.` : 'Shown at the top of the wholesale page only. With none, the built-in banner shows.'}
        </p>
        <AButton onClick={() => setEditing({ placement, order: list.length, theme: 'dark', active: placement === 'home' ? activeCount < 2 : true })}><Plus size={16} /> Add banner</AButton>
      </div>
      {list.length ? (
        <ul className="grid gap-4 md:grid-cols-2">
          {list.map((banner) => {
            const [label, tone] = liveState(banner);
            return (
              <li key={banner.id}>
                <Card bodyClass="p-3">
                  <Preview banner={banner} />
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-[14px] font-semibold">{banner.heading}</p>
                      <p className="text-[12px] text-ink/65">Order {banner.order}{banner.endsAt ? ` · until ${date(banner.endsAt)}` : ''}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <Badge tone={tone}>{label}</Badge>
                      <AButton variant="ghost" size="icon" onClick={() => setEditing(banner)} aria-label="Edit banner"><Pencil size={15} /></AButton>
                      <AButton variant="ghost" size="icon" className="text-red" onClick={() => remove(banner)} aria-label="Delete banner"><Trash2 size={15} /></AButton>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      ) : (
        <Card><Empty icon={ImageOff} title="No banners yet" text="The store is showing its built-in banner." /></Card>
      )}
      {editing && <BannerDialog banner={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

const SECTION_NAMES = {
  categories: 'Shop by Category', trending: 'Featured Products', offers: 'Special Offers', best: 'Best Sellers', promo: 'Promotional banners',
  new: 'New Arrivals', food: 'Food Packaging Essentials', eco: 'Eco-Friendly Packaging', recommended: 'Recommended Products', why: 'Why Choose Ideal Pack',
};
const PICKS = ['trending', 'offers', 'best', 'new', 'food', 'eco', 'recommended'];

function HomepageEditor() {
  const { call } = useSession();
  const homepage = useAdminData('/homepage');
  const catalogue = useAdminData('/products');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);

  const base = homepage.data;
  const form = draft ?? (base && {
    announcements: base.announcements ?? [],
    saleHero: { enabled: true, heading: 'GRAND PACKAGING SALE', subtitle: 'Big Deals. Better Packaging.', popularHeading: 'POPULAR PACKAGING PICKS', popularSubtitle: 'Quality packaging for every business.', ...base.saleHero },
    sections: Object.keys(SECTION_NAMES).map((key, index) => ({ key, visible: true, title: '', handles: [], order: index, ...(base.sections ?? []).find((section) => section.key === key) })).sort((a, b) => a.order - b.order),
  });
  const update = (patch) => setDraft({ ...form, ...patch });
  const updateSection = (key, patch) => update({ sections: form.sections.map((section) => (section.key === key ? { ...section, ...patch } : section)) });
  const move = (index, step) => {
    const sections = [...form.sections];
    [sections[index], sections[index + step]] = [sections[index + step], sections[index]];
    update({ sections });
  };

  // Only active retail products can be picked: wholesale-only items never reach the retail homepage.
  const retailItems = useMemo(() => (catalogue.data?.products ?? []).filter((p) => p.status === 'active' && p.channel !== 'wholesale').map((p) => ({ id: p.handle, label: `${p.title}${p.sku ? ` · ${p.sku}` : ''}` })), [catalogue.data]);
  const categoryItems = useMemo(() => (catalogue.data?.categories ?? []).filter((c) => !c.parent && c.active).map((c) => ({ id: c.handle, label: c.name })), [catalogue.data]);

  const save = async () => {
    setSaving(true);
    try {
      await call('/homepage', { method: 'PUT', body: { announcements: form.announcements.filter((text) => text.trim()), sections: form.sections, saleHero: form.saleHero } });
      toast('Homepage saved. It shows on the store within a minute.');
      setDraft(null);
      homepage.reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  if (homepage.loading || catalogue.loading || !form) return <Skeleton className="h-96" />;
  return (
    <div className="space-y-4">
      <ErrorNote error={homepage.error || catalogue.error} />
      <Card title="Sale hero" actions={<span className="text-[12px] text-ink/65">Top of the homepage</span>}>
        <Toggle
          label="Show the poster hero"
          description="Shows posters for products on sale, with their discount (set a sale price, and the poster options, in each product). With no product on sale it shows popular products at their normal price under the second heading. With this off, the homepage slides show instead."
          checked={form.saleHero.enabled}
          onChange={(enabled) => update({ saleHero: { ...form.saleHero, enabled } })}
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Input label="Main heading" value={form.saleHero.heading} maxLength={40} onChange={(event) => update({ saleHero: { ...form.saleHero, heading: event.target.value } })} hint="For example GRAND PACKAGING SALE" />
          <Input label="Subtitle" value={form.saleHero.subtitle} maxLength={60} onChange={(event) => update({ saleHero: { ...form.saleHero, subtitle: event.target.value } })} hint="For example Big Deals. Better Packaging." />
          <Input label="Heading when nothing is on sale" value={form.saleHero.popularHeading} maxLength={40} onChange={(event) => update({ saleHero: { ...form.saleHero, popularHeading: event.target.value } })} hint="For example POPULAR PACKAGING PICKS" />
          <Input label="Subtitle when nothing is on sale" value={form.saleHero.popularSubtitle} maxLength={60} onChange={(event) => update({ saleHero: { ...form.saleHero, popularSubtitle: event.target.value } })} hint="For example Quality packaging for every business." />
        </div>
      </Card>
      <Card title="Announcement bar" actions={<span className="text-[12px] text-ink/65">Up to 6 rotating messages</span>}>
        <ul className="space-y-2">
          {form.announcements.map((text, index) => (
            <li key={index} className="flex gap-2">
              <Input className="flex-1" aria-label={`Announcement ${index + 1}`} value={text} maxLength={120} onChange={(event) => update({ announcements: form.announcements.map((t, i) => (i === index ? event.target.value : t)) })} />
              <AButton variant="ghost" size="icon" className="mt-0.5 text-red" onClick={() => update({ announcements: form.announcements.filter((_, i) => i !== index) })} aria-label="Remove message"><Trash2 size={15} /></AButton>
            </li>
          ))}
        </ul>
        {form.announcements.length < 6 && <AButton variant="secondary" size="sm" className="mt-2" onClick={() => update({ announcements: [...form.announcements, ''] })}><Plus size={14} /> Add message</AButton>}
      </Card>

      <Card title="Homepage sections" actions={<span className="text-[12px] text-ink/65">Top to bottom, after the hero</span>} bodyClass="p-0">
        <ul className="divide-y divide-line">
          {form.sections.map((section, index) => (
            <li key={section.key} className={`p-4 ${section.visible ? '' : 'bg-mist/60'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] text-ink/65">{index + 1}</span>
                <p className={`min-w-0 flex-1 text-[14px] font-semibold ${section.visible ? '' : 'text-ink/65 line-through'}`}>{SECTION_NAMES[section.key]}</p>
                <AButton variant="ghost" size="icon" onClick={() => move(index, -1)} disabled={index === 0} aria-label="Move up"><ArrowUp size={15} /></AButton>
                <AButton variant="ghost" size="icon" onClick={() => move(index, 1)} disabled={index === form.sections.length - 1} aria-label="Move down"><ArrowDown size={15} /></AButton>
                <AButton variant="secondary" size="sm" onClick={() => updateSection(section.key, { visible: !section.visible })}>
                  {section.visible ? <><EyeOff size={14} /> Hide</> : <><Eye size={14} /> Show</>}
                </AButton>
              </div>
              {section.visible && !['promo', 'why'].includes(section.key) && (
                <div className="mt-3 grid gap-3 md:grid-cols-[240px_1fr]">
                  <Input aria-label="Section title" placeholder={`Title (default: ${SECTION_NAMES[section.key]})`} maxLength={60} value={section.title} onChange={(event) => updateSection(section.key, { title: event.target.value })} />
                  <Picker
                    items={section.key === 'categories' ? categoryItems : retailItems}
                    value={section.handles}
                    onChange={(handles) => updateSection(section.key, { handles })}
                    placeholder={section.key === 'categories' ? 'Featured categories (empty = automatic)' : PICKS.includes(section.key) ? 'Hand-pick retail products (empty = automatic)' : ''}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>
      <div className="sticky bottom-3 flex justify-end gap-2">
        {draft && <AButton variant="secondary" onClick={() => setDraft(null)}>Discard changes</AButton>}
        <AButton onClick={save} loading={saving} disabled={!draft}>Save homepage</AButton>
      </div>
    </div>
  );
}

export default function Banners() {
  const { data, error, loading, reload } = useAdminData('/banners');
  const [tab, setTab] = useState('home');
  return (
    <>
      <PageHeader title="Banners & homepage" description="Change hero banners and homepage content without editing code. Changes reach the store within a minute." />
      <div className="mb-4"><Tabs tabs={[['home', 'Retail homepage slides'], ['wholesale', 'Wholesale page banner'], ['content', 'Homepage content']]} value={tab} onChange={setTab} /></div>
      <ErrorNote error={error} onRetry={reload} />
      {tab === 'content' ? <HomepageEditor /> : loading ? <Skeleton className="h-72" /> : <BannerList key={tab} banners={data ?? []} placement={tab} reload={reload} />}
    </>
  );
}
