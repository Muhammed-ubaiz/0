import { useState } from 'react';
import { Plus, Trash2, TriangleAlert } from 'lucide-react';
import { showError, toast } from '../lib/alert';
import { formatAED, isPackQuantity, isValidPrice, originalPrice, pricePerPiece, productWarnings } from '../lib/productData';
import ImageManager from './ImageManager';
import { useSession } from './useSession';
import { AButton, Card, Drawer, Input, Select, Textarea, Toggle } from './ui';

const slugify = (text) =>
  String(text ?? '').toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120);

const blank = (channel, category) => ({
  title: '', handle: '', sku: '', channel, status: 'active', category: category ?? '', subcategory: '', shortDescription: '', description: '', images: [],
  regularPrice: '', salePrice: '', stock: '', lowStockThreshold: '10', size: '', material: '', color: '', packQuantity: '', variants: [],
  flags: { featured: false, bestSeller: false, newArrival: false }, seo: { title: '', description: '' }, vendor: 'Ideal Pack',
  promo: { hero: 'auto', title: '', priority: '', background: 'auto' },
  wholesale: { price: '', moq: '1', cartonQty: '', unitsPerCarton: '', bulkStock: '', tiers: [], quote: true, available: true, enquiryNote: '' },
});

/** The form's text fields from a stored product (prices map back from price / compare_at_price). */
function toForm(product) {
  const onSale = originalPrice(product) != null;
  const text = (value) => (value == null ? '' : String(value));
  return {
    ...blank(product.channel),
    ...product,
    subcategory: product.subcategory ?? '',
    regularPrice: product.channel === 'wholesale' && product.wholesale?.price != null ? '' : text(onSale ? product.compare_at_price : product.price),
    salePrice: onSale ? text(product.price) : '',
    stock: text(product.stock),
    lowStockThreshold: text(product.lowStockThreshold ?? 10),
    packQuantity: text(product.packQuantity),
    flags: { featured: false, bestSeller: false, newArrival: false, ...product.flags },
    promo: { ...blank().promo, ...product.promo, priority: text(product.promo?.priority) },
    seo: { title: product.seo?.title ?? '', description: product.seo?.description ?? '' },
    variants: product.variants ?? [],
    wholesale: {
      ...blank().wholesale,
      ...product.wholesale,
      // Older wholesale packs were priced with `price` only; it becomes their wholesale price.
      price: text(product.wholesale?.price ?? (product.channel !== 'retail' ? product.price : '')),
      moq: text(product.wholesale?.moq ?? 1),
      cartonQty: text(product.wholesale?.cartonQty),
      unitsPerCarton: text(product.wholesale?.unitsPerCarton),
      bulkStock: text(product.wholesale?.bulkStock),
      tiers: product.wholesale?.tiers ?? [],
    },
  };
}

/** Pack sizes or prices that don't add up. They don't stop the product from being saved. */
function Warnings({ form }) {
  const sale = isValidPrice(form.salePrice);
  const found = productWarnings({ ...form, price: sale ? form.salePrice : form.regularPrice, compare_at_price: sale ? form.regularPrice : null });
  if (!found.length) return null;
  return (
    <ul className="space-y-1.5 rounded-md border border-[#f2a600]/40 bg-[#fff4dc] p-3 text-[13px] text-[#5c3b00]">
      {found.map(({ code, message }) => <li key={code + message} className="flex items-start gap-2"><TriangleAlert size={15} className="mt-0.5 shrink-0" aria-hidden="true" /> {message}</li>)}
    </ul>
  );
}

/** What one piece costs, as the store will show it, so a wrong pack quantity is noticed here. */
const perPieceHint = (price, pieces, empty) => {
  if (pieces === '' || pieces == null) return empty;
  if (!isPackQuantity(pieces)) return 'Use a whole number, 1 or more.';
  const each = pricePerPiece(price, pieces);
  return each ? `${formatAED(each)} per piece` : 'Pieces in one pack';
};

function Counter({ value, max }) {
  return <span className={`text-[11.5px] ${value.length > max ? 'text-red' : 'text-ink/65'}`}>{value.length}/{max}</span>;
}

/** Add or edit a product. `product` null = new; `channel` presets the sales channel. */
export default function ProductForm({ product, channel, categories, onClose, onSaved }) {
  const { call, can } = useSession();
  const editing = Boolean(product);
  const [form, setForm] = useState(() => (product ? toForm(product) : blank(channel, categories.find((item) => !item.parent)?.handle)));
  const [slugTouched, setSlugTouched] = useState(editing);
  const [saving, setSaving] = useState(false);

  const set = (patch) => setForm((current) => ({ ...current, ...patch }));
  const setW = (patch) => setForm((current) => ({ ...current, wholesale: { ...current.wholesale, ...patch } }));
  const bind = (key) => ({ value: form[key] ?? '', onChange: (event) => set({ [key]: event.target.value }) });
  const bindW = (key) => ({ value: form.wholesale[key] ?? '', onChange: (event) => setW({ [key]: event.target.value }) });

  const top = categories.filter((item) => !item.parent);
  const subs = categories.filter((item) => item.parent === form.category);
  const retail = form.channel !== 'wholesale';
  const trade = form.channel !== 'retail';
  const readOnly = !can('products.write');

  const save = async () => {
    setSaving(true);
    try {
      const body = {
        ...form,
        handle: form.handle || slugify(form.title),
        variants: form.variants.filter((variant) => variant.name?.trim()),
        wholesale: { ...form.wholesale, tiers: form.wholesale.tiers.filter((tier) => tier.minQty !== '' && tier.price !== '') },
      };
      const saved = await call(editing ? `/products/${product.handle}` : '/products', { method: editing ? 'PUT' : 'POST', body });
      toast(editing ? 'Product saved' : 'Product created');
      onSaved(saved);
    } catch (err) {
      showError(err.message, 'Product not saved');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer
      title={editing ? `Edit ${product.title}` : 'Add product'}
      subtitle={editing ? `/${product.handle}` : form.channel === 'wholesale' ? 'Wholesale product' : 'Retail product'}
      onClose={onClose}
      width="max-w-3xl"
      footer={
        <>
          <AButton variant="secondary" onClick={onClose}>Cancel</AButton>
          {!readOnly && <AButton onClick={save} loading={saving}>{editing ? 'Save changes' : 'Create product'}</AButton>}
        </>
      }
    >
      <fieldset disabled={readOnly} className="space-y-4">
        <Warnings form={form} />
        <Card title="Basic details">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Product name" required className="sm:col-span-2" value={form.title} onChange={(event) => set({ title: event.target.value, ...(slugTouched ? {} : { handle: slugify(event.target.value) }) })} />
            <Input label="Product slug" hint="Used in the product’s web address." value={form.handle} onChange={(event) => { setSlugTouched(true); set({ handle: slugify(event.target.value) }); }} />
            <Input label="SKU" {...bind('sku')} />
            <Select label="Sold in" required {...bind('channel')} hint="“Both” lists it in each store, each at its own price.">
              <option value="retail">Retail store only</option>
              <option value="wholesale">Wholesale only</option>
              <option value="both">Retail and wholesale</option>
            </Select>
            <Select label="Status" {...bind('status')}>
              <option value="active">Active (visible)</option>
              <option value="draft">Draft (hidden)</option>
              <option value="archived">Archived</option>
            </Select>
            <Select label="Category" required value={form.category} onChange={(event) => set({ category: event.target.value, subcategory: '' })}>
              {top.map((item) => <option key={item.handle} value={item.handle}>{item.name}</option>)}
            </Select>
            <Select label="Subcategory" {...bind('subcategory')} disabled={!subs.length} hint={subs.length ? undefined : 'This category has no subcategories.'}>
              <option value="">None</option>
              {subs.map((item) => <option key={item.handle} value={item.handle}>{item.name}</option>)}
            </Select>
          </div>
        </Card>

        <Card title="Description">
          <div className="space-y-3">
            <Input label="Short description" maxLength={300} {...bind('shortDescription')} />
            <Textarea label="Product description" rows={5} maxLength={5000} {...bind('description')} />
          </div>
        </Card>

        <Card title="Images">
          <ImageManager value={form.images} onChange={(images) => set({ images })} folder="products" />
        </Card>

        {retail && (
          <Card title="Retail pricing">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Regular price (AED)" required type="number" min="0" step="0.01" inputMode="decimal" {...bind('regularPrice')} />
              <Input label="Sale price (AED)" type="number" min="0" step="0.01" inputMode="decimal" hint="Leave empty when not on sale. Must be below the regular price." {...bind('salePrice')} />
            </div>
          </Card>
        )}

        {retail && (
          <Card title="Homepage offer poster">
            <p className="mb-3 text-[12.5px] text-ink/65">
              {form.salePrice
                ? 'This product is on sale, so it can appear in the homepage offer posters and the hero deals slide while it is in stock.'
                : 'Posters only show while the product has a sale price and is in stock. These settings are kept for when it does.'}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select label="Show as an offer poster" value={form.promo.hero} onChange={(event) => set({ promo: { ...form.promo, hero: event.target.value } })} hint="Once any product is featured, only featured products show.">
                <option value="auto">Automatic: show while on sale</option>
                <option value="show">Featured: always show while on sale</option>
                <option value="hide">Poster off</option>
              </Select>
              <Input label="Poster title" maxLength={40} placeholder={form.title.slice(0, 40)} value={form.promo.title} onChange={(event) => set({ promo: { ...form.promo, title: event.target.value } })} hint="Short name on the poster. Empty uses the product name." />
              <Input label="Display priority" type="number" min="1" max="99" step="1" inputMode="numeric" value={form.promo.priority} onChange={(event) => set({ promo: { ...form.promo, priority: event.target.value } })} hint="1 shows first. Empty: after numbered ones, biggest discount first." />
              <Select label="Card background" value={form.promo.background} onChange={(event) => set({ promo: { ...form.promo, background: event.target.value } })}>
                <option value="auto">Automatic (colours take turns)</option>
                <option value="ice">Ice blue</option>
                <option value="cream">Cream</option>
                <option value="mint">Mint green</option>
                <option value="lavender">Lavender</option>
                <option value="peach">Peach</option>
              </Select>
            </div>
          </Card>
        )}

        {trade && (
          <Card title="Wholesale">
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Wholesale price per pack (AED)" required type="number" min="0" step="0.01" inputMode="decimal" {...bindW('price')} />
              <Input label="Minimum order quantity" type="number" min="1" step="1" hint="In packs" {...bindW('moq')} />
              <Input label="Bulk stock quantity" type="number" min="0" step="1" hint="Optional, for reference" {...bindW('bulkStock')} />
              <Input label="Carton quantity" type="number" min="1" step="1" hint="Packs per carton" {...bindW('cartonQty')} />
              <Input label="Units per pack" type="number" min="1" step="1" hint={perPieceHint(form.wholesale.price, form.wholesale.unitsPerCarton, 'Pieces in one pack')} {...bindW('unitsPerCarton')} />
            </div>
            <div className="mt-4">
              <p className="text-[13px] font-semibold text-ink/80">Quantity-based pricing</p>
              <p className="text-[12px] text-ink/65">From a number of packs, each pack costs less. Each tier must be cheaper than the one before.</p>
              <ul className="mt-2 space-y-2">
                {form.wholesale.tiers.map((tier, index) => (
                  <li key={index} className="flex items-end gap-2">
                    <Input label={index ? undefined : 'From packs'} type="number" min="2" className="w-32" value={tier.minQty} onChange={(event) => setW({ tiers: form.wholesale.tiers.map((t, i) => (i === index ? { ...t, minQty: event.target.value } : t)) })} />
                    <Input label={index ? undefined : 'Price per pack (AED)'} type="number" min="0" step="0.01" className="w-40" value={tier.price} onChange={(event) => setW({ tiers: form.wholesale.tiers.map((t, i) => (i === index ? { ...t, price: event.target.value } : t)) })} />
                    <AButton variant="ghost" size="icon" className="text-red" onClick={() => setW({ tiers: form.wholesale.tiers.filter((_, i) => i !== index) })} aria-label="Remove tier"><Trash2 size={16} /></AButton>
                  </li>
                ))}
              </ul>
              {form.wholesale.tiers.length < 10 && (
                <AButton variant="secondary" size="sm" className="mt-2" onClick={() => setW({ tiers: [...form.wholesale.tiers, { minQty: '', price: '' }] })}><Plus size={14} /> Add tier</AButton>
              )}
            </div>
            <div className="mt-4 divide-y divide-line border-t border-line">
              <Toggle label="Available for wholesale" description="Off hides it from the wholesale page without changing anything else." checked={form.wholesale.available} onChange={(available) => setW({ available })} />
              <Toggle label="“Request a quote” button" description="Lets buyers add it to a quote list for volume pricing." checked={form.wholesale.quote} onChange={(quote) => setW({ quote })} />
            </div>
            <Input className="mt-3" label="Bulk order enquiry note" maxLength={300} hint="Shown to buyers, e.g. “Custom printing from 50 cartons.”" {...bindW('enquiryNote')} />
          </Card>
        )}

        <Card title="Inventory">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Stock quantity" type="number" min="0" step="1" hint="Leave empty to not track stock (always available)." {...bind('stock')} />
            <Input label="Low stock threshold" type="number" min="0" step="1" {...bind('lowStockThreshold')} />
          </div>
        </Card>

        <Card title="Attributes and variants">
          <div className="grid gap-3 sm:grid-cols-4">
            <Input label="Size" {...bind('size')} />
            <Input label="Material" {...bind('material')} />
            <Input label="Colour" {...bind('color')} />
            <Input label="Pack quantity" type="number" min="1" step="1" hint={perPieceHint(isValidPrice(form.salePrice) ? form.salePrice : form.regularPrice, form.packQuantity, 'Pieces in one pack')} {...bind('packQuantity')} />
          </div>
          <p className="mt-4 text-[13px] font-semibold text-ink/80">Variants</p>
          <p className="text-[12px] text-ink/65">Sizes, colours or pack sizes customers choose from. For pack sizes, add one variant each (for example “10 pcs”) with its pack quantity and price. Leave price, pack quantity or stock empty to use the product’s own. Wholesale packs always use the wholesale price above.</p>
          <ul className="mt-2 space-y-2">
            {form.variants.map((variant, index) => {
              const update = (patch) => set({ variants: form.variants.map((v, i) => (i === index ? { ...v, ...patch } : v)) });
              return (
                <li key={index} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1.5fr_1fr_1fr_1fr_1fr_auto]">
                  <Input label={index ? undefined : 'Name'} value={variant.name ?? ''} onChange={(event) => update({ name: event.target.value })} placeholder="500 ml" />
                  <Input label={index ? undefined : 'SKU'} value={variant.sku ?? ''} onChange={(event) => update({ sku: event.target.value })} />
                  <Input label={index ? undefined : 'Price'} type="number" min="0" step="0.01" value={variant.price ?? ''} onChange={(event) => update({ price: event.target.value })} />
                  <Input label={index ? undefined : 'Pack qty'} type="number" min="1" step="1" value={variant.packQuantity ?? ''} onChange={(event) => update({ packQuantity: event.target.value })} />
                  <Input label={index ? undefined : 'Stock'} type="number" min="0" step="1" value={variant.stock ?? ''} onChange={(event) => update({ stock: event.target.value })} />
                  <AButton variant="ghost" size="icon" className="text-red" onClick={() => set({ variants: form.variants.filter((_, i) => i !== index) })} aria-label="Remove variant"><Trash2 size={16} /></AButton>
                </li>
              );
            })}
          </ul>
          <AButton variant="secondary" size="sm" className="mt-2" onClick={() => set({ variants: [...form.variants, { name: '', sku: '', price: '', packQuantity: '', stock: '' }] })}><Plus size={14} /> Add variant</AButton>
        </Card>

        <Card title="Merchandising">
          <div className="divide-y divide-line">
            <Toggle label="Featured product" description="Leads Featured Products on the homepage." checked={form.flags.featured} onChange={(featured) => set({ flags: { ...form.flags, featured } })} />
            <Toggle label="Best seller" description="Shown in Best Sellers." checked={form.flags.bestSeller} onChange={(bestSeller) => set({ flags: { ...form.flags, bestSeller } })} />
            <Toggle label="New arrival" description="Listed first in New Arrivals." checked={form.flags.newArrival} onChange={(newArrival) => set({ flags: { ...form.flags, newArrival } })} />
          </div>
        </Card>

        <Card title="Search engine listing">
          <div className="space-y-3">
            <div>
              <Input label="SEO title" maxLength={70} value={form.seo.title} onChange={(event) => set({ seo: { ...form.seo, title: event.target.value } })} />
              <Counter value={form.seo.title} max={70} />
            </div>
            <div>
              <Textarea label="Meta description" rows={2} maxLength={160} value={form.seo.description} onChange={(event) => set({ seo: { ...form.seo, description: event.target.value } })} />
              <Counter value={form.seo.description} max={160} />
            </div>
          </div>
        </Card>
      </fieldset>
    </Drawer>
  );
}
