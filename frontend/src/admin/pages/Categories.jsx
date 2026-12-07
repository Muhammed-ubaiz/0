import { useState } from 'react';
import { ArrowDown, ArrowUp, FolderTree, Pencil, Plus, Star, Trash2 } from 'lucide-react';
import { imageUrl } from '../../lib/catalog';
import { toast } from '../../lib/toast';
import ImageManager from '../ImageManager';
import { useAdminData, useSession } from '../useSession';
import { AButton, Badge, Card, Empty, ErrorNote, Input, Modal, PageHeader, Select, Table, TableSkeleton, Textarea, Toggle, td } from '../ui';
import { useConfirm } from '../hooks';

const slugify = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '');

function CategoryDialog({ category, categories, onClose, onSaved }) {
  const { call } = useSession();
  const editing = Boolean(category?.handle);
  const [form, setForm] = useState({
    name: '', handle: '', description: '', image: '', order: categories.length, active: true, featured: false,
    ...category,
    visibility: { retail: true, wholesale: true, ...category?.visibility },
    parent: category?.parent ?? '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const parents = categories.filter((item) => !item.parent && item.handle !== category?.handle);

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await call(editing ? `/categories/${category.handle}` : '/categories', { method: editing ? 'PUT' : 'POST', body: { ...form, handle: form.handle || slugify(form.name), parent: form.parent || null } });
      toast(editing ? 'Category saved' : 'Category created');
      onSaved();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={editing ? `Edit ${category.name}` : 'Add category'}
      onClose={onClose}
      footer={<>{error && <p role="alert" className="mr-auto self-center text-[13px] font-medium text-red">{error}</p>}<AButton variant="secondary" onClick={onClose}>Cancel</AButton><AButton onClick={save} loading={saving}>Save</AButton></>}
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Name" required value={form.name} onChange={(event) => set({ name: event.target.value, ...(editing ? {} : { handle: slugify(event.target.value) }) })} />
          <Input label="Slug" value={form.handle} disabled={editing} hint={editing ? 'Slugs stay fixed so links keep working.' : undefined} onChange={(event) => set({ handle: slugify(event.target.value) })} />
          <Select label="Parent category" value={form.parent} onChange={(event) => set({ parent: event.target.value })} hint="Choose a parent to make this a subcategory.">
            <option value="">None (top-level)</option>
            {parents.map((item) => <option key={item.handle} value={item.handle}>{item.name}</option>)}
          </Select>
          <Input label="Display order" type="number" min="0" value={form.order} onChange={(event) => set({ order: event.target.value })} />
        </div>
        <Textarea label="Description" rows={2} maxLength={500} value={form.description} onChange={(event) => set({ description: event.target.value })} />
        <ImageManager label="Category image" max={1} folder="categories" value={form.image ? [form.image] : []} onChange={(list) => set({ image: list[0] ?? '' })} />
        <div className="divide-y divide-line rounded-md border border-line px-3">
          <Toggle label="Enabled" description="Disabled categories and their products are hidden from the store." checked={form.active} onChange={(active) => set({ active })} />
          <Toggle label="Show in the retail store" checked={form.visibility.retail} onChange={(retail) => set({ visibility: { ...form.visibility, retail } })} />
          <Toggle label="Show on the wholesale page" checked={form.visibility.wholesale} onChange={(wholesale) => set({ visibility: { ...form.visibility, wholesale } })} />
          <Toggle label="Featured on the homepage" description="Featured categories lead “Shop by Category”." checked={form.featured} onChange={(featured) => set({ featured })} />
        </div>
      </div>
    </Modal>
  );
}

export default function Categories() {
  const { can, call } = useSession();
  const confirm = useConfirm();
  const { data, error, loading, reload } = useAdminData('/products');
  const [editing, setEditing] = useState(null);
  const writable = can('categories.write') && data?.inDatabase;

  const categories = [...(data?.categories ?? [])].sort((a, b) => a.order - b.order);
  const top = categories.filter((item) => !item.parent);
  const counts = (handle) => {
    const list = (data?.products ?? []).filter((product) => product.status !== 'archived' && (product.category === handle || product.subcategory === handle));
    return { retail: list.filter((p) => p.channel !== 'wholesale').length, wholesale: list.filter((p) => p.channel !== 'retail').length };
  };

  const move = async (index, step) => {
    const order = top.map((item) => item.handle);
    [order[index], order[index + step]] = [order[index + step], order[index]];
    try {
      await call('/categories/reorder', { method: 'POST', body: { handles: [...order, ...categories.filter((item) => item.parent).map((item) => item.handle)] } });
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  const remove = async (category) => {
    if (!(await confirm({ title: `Delete ${category.name}?`, message: 'Only empty categories can be deleted. To hide one with products, switch it off instead.', danger: true, confirmLabel: 'Delete' }))) return;
    try {
      await call(`/categories/${category.handle}`, { method: 'DELETE' });
      toast('Category deleted');
      reload();
    } catch (err) {
      toast(err.message, { tone: 'error' });
    }
  };

  const row = (category, index, child = false) => {
    const count = counts(category.handle);
    return (
      <tr key={category.handle} className="hover:bg-mist/60">
        <td className={td}>
          <div className={`flex items-center gap-3 ${child ? 'pl-8' : ''}`}>
            {category.image ? <img src={imageUrl(category.image, 96)} alt="" width="40" height="40" className="size-10 rounded border border-line bg-white object-contain p-0.5" /> : <span className="grid size-10 place-items-center rounded border border-line bg-mist text-ink/40"><FolderTree size={16} /></span>}
            <span>
              <span className="flex items-center gap-1.5 font-semibold">{category.name}{category.featured && <Star size={13} className="fill-[#f2a600] text-[#f2a600]" aria-label="Featured" />}</span>
              <span className="block font-mono text-[11.5px] text-ink/50">/{category.handle}</span>
            </span>
          </div>
        </td>
        <td className={`${td} font-mono`}>{count.retail}</td>
        <td className={`${td} font-mono`}>{count.wholesale}</td>
        <td className={td}>
          <div className="flex flex-wrap gap-1">
            {category.visibility?.retail !== false && <Badge tone="blue">Retail</Badge>}
            {category.visibility?.wholesale !== false && <Badge tone="navy">Wholesale</Badge>}
          </div>
        </td>
        <td className={td}>{category.active ? <Badge tone="green">Enabled</Badge> : <Badge tone="red">Disabled</Badge>}</td>
        <td className={`${td} whitespace-nowrap text-right`}>
          {writable && (
            <>
              {!child && (
                <>
                  <AButton variant="ghost" size="icon" onClick={() => move(index, -1)} disabled={index === 0} aria-label={`Move ${category.name} up`}><ArrowUp size={15} /></AButton>
                  <AButton variant="ghost" size="icon" onClick={() => move(index, 1)} disabled={index === top.length - 1} aria-label={`Move ${category.name} down`}><ArrowDown size={15} /></AButton>
                </>
              )}
              <AButton variant="ghost" size="icon" onClick={() => setEditing(category)} aria-label={`Edit ${category.name}`}><Pencil size={15} /></AButton>
              <AButton variant="ghost" size="icon" className="text-red" onClick={() => remove(category)} aria-label={`Delete ${category.name}`}><Trash2 size={15} /></AButton>
            </>
          )}
        </td>
      </tr>
    );
  };

  return (
    <>
      <PageHeader
        title="Categories"
        description="Display order, visibility and images apply to the store straight away."
        actions={writable && <AButton onClick={() => setEditing({})}><Plus size={16} /> Add category</AButton>}
      />
      <ErrorNote error={error} onRetry={reload} />
      {data && !data.inDatabase && <p className="mb-4 rounded-lg border border-[#f2a600]/40 bg-[#fff4dc] p-3 text-[13.5px] text-[#5c3b00]">Import the catalogue (Retail products page) before editing categories.</p>}
      <Card bodyClass="p-0">
        {loading ? (
          <TableSkeleton columns={5} />
        ) : top.length ? (
          <Table head={['Category', 'Retail', 'Wholesale', 'Visible in', 'Status', '']} minWidth={760}>
            {top.flatMap((category, index) => [row(category, index), ...categories.filter((item) => item.parent === category.handle).map((child) => row(child, 0, true))])}
          </Table>
        ) : (
          <Empty title="No categories yet" />
        )}
      </Card>
      {editing && <CategoryDialog category={editing.handle ? editing : null} categories={categories} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}
