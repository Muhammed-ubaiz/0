import { Link } from 'react-router-dom';
import {
  ArrowRight, BadgeCheck, Calendar, ChevronRight, CircleHelp, Clock, FileText, Heart, Mail, MapPin, MessageCircle, Package, PackageCheck, PackageX, Pencil, Phone, ShoppingBag,
  ShoppingCart, Store, Trash2, Truck, User,
} from 'lucide-react';
import { useAuth } from '../../context/auth';
import { useCart, useWishlist } from '../../context/cart';
import { contact, whatsappLink } from '../../data/site';
import { PLACEHOLDER_IMAGE, formatAED, imageUrl } from '../../lib/catalog';
import { lineTotal } from '../../lib/productData';
import Button from '../ui/Button';
import { Loading, NoOrders, Problem, StatusPill } from './AccountOrders';
import { initialsOf, isOpen, itemsLabel, lineInfo, when } from './orderInfo';


const card = 'rounded-xl border border-line bg-white shadow-card';

function Stat({ icon: Icon, label, value, tone, onClick }) {
  return (
    <button type="button" onClick={onClick} className={`${card} group flex min-w-0 items-center gap-3 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-blue/40 hover:shadow-[0_10px_24px_rgb(0_35_77/0.08)] sm:gap-3.5 sm:p-4`}>
      <span className={`grid size-11 shrink-0 place-items-center rounded-lg ${tone}`}><Icon size={20} aria-hidden="true" /></span>
      <span className="min-w-0">
        <span className="block font-mono text-[24px] font-bold leading-none text-navy">{value}</span>
        <span className="mt-1 block text-[13px] font-semibold text-ink/65 group-hover:text-blue">{label}</span>
      </span>
    </button>
  );
}

/** The account's front page: who you are, your order numbers and your latest orders. */
export function AccountOverview({ orders, go }) {
  const { user, account, canBuyWholesale } = useAuth();
  const { totalItems } = useCart();
  const { wishlistCount } = useWishlist();
  const profile = account.profile ?? {};
  const name = profile.name || user.displayName || '';
  const since = user.metadata?.creationTime ? when(new Date(user.metadata.creationTime).toISOString()) : '';
  const list = orders.list;
  const ready = orders.status === 'ready';
  const count = (test) => (ready ? list.filter((o) => test(o.orderStatus)).length : '–');
  const recent = [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 3);

  const fact = 'flex min-w-0 items-center gap-2 text-[14px] text-ink/75';
  return (
    <div className="space-y-6">
      <section className={`${card} overflow-hidden`}>
        <div className="h-20 bg-gradient-to-r from-brand via-blue to-brand sm:h-24" aria-hidden="true" />
        <div className="px-5 pb-5 sm:px-6">
          <div className="-mt-10 flex flex-wrap items-end justify-between gap-4">
            <span aria-hidden="true" className="grid size-20 place-items-center rounded-full border-4 border-white bg-navy text-2xl font-bold text-white shadow-card">
              {user.photoURL ? <img src={user.photoURL} alt="" className="size-full rounded-full object-cover" referrerPolicy="no-referrer" /> : initialsOf(name, user.email) || <User size={28} />}
            </span>
            <Button size="sm" variant="outline" onClick={() => go('profile')}><Pencil size={15} aria-hidden="true" /> Edit profile</Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <h2 className="text-[22px] font-bold leading-tight text-navy">{name || 'Your account'}</h2>
            {canBuyWholesale && <span className="inline-flex items-center gap-1 rounded-full bg-sky px-2.5 py-0.5 text-[12px] font-bold text-blue"><BadgeCheck size={13} aria-hidden="true" /> Wholesale approved</span>}
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            <p className={fact}><Mail size={16} className="shrink-0 text-blue" aria-hidden="true" /><span className="truncate">{user.email}</span>{user.emailVerified && <BadgeCheck size={15} className="shrink-0 text-success" aria-label="Confirmed" />}</p>
            <p className={fact}><Phone size={16} className="shrink-0 text-blue" aria-hidden="true" />{profile.phone ? <span>{profile.phone}</span> : <button type="button" onClick={() => go('profile')} className="font-semibold text-blue hover:text-navy">Add a phone number</button>}</p>
            {since && <p className={fact}><Calendar size={16} className="shrink-0 text-blue" aria-hidden="true" /><span>Member since {since}</span></p>}
          </div>
        </div>
      </section>

      <section aria-label="Your orders in numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon={Package} label="Total orders" value={ready ? list.length : '–'} tone="bg-sky text-blue" onClick={() => go('orders')} />
        <Stat icon={Clock} label="In progress" value={count(isOpen)} tone="bg-[#fff4dc] text-[#8a5a00]" onClick={() => go('orders', 'processing')} />
        <Stat icon={PackageCheck} label="Delivered" value={count((s) => s === 'delivered')} tone="bg-[#e9f7ef] text-success" onClick={() => go('orders', 'delivered')} />
        <Stat icon={PackageX} label="Cancelled" value={count((s) => s === 'cancelled' || s === 'returned')} tone="bg-[#fdecee] text-red" onClick={() => go('orders', 'cancelled')} />
      </section>

      <section className={`${card} p-5 sm:p-6`} aria-labelledby="recent-orders">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id="recent-orders" className="text-[18px] font-bold text-navy">Recent orders</h2>
          {ready && list.length > 0 && <button type="button" onClick={() => go('orders')} className="inline-flex items-center gap-1 text-[14px] font-semibold text-blue hover:text-navy">View all <ArrowRight size={15} aria-hidden="true" /></button>}
        </div>
        {orders.status === 'loading' && <Loading text="Loading your orders…" />}
        {orders.status === 'error' && <Problem error={orders.error} onRetry={orders.reload} />}
        {ready && !list.length && <NoOrders />}
        {ready && list.length > 0 && (
          <ul className="divide-y divide-line">
            {recent.map((order) => (
              <li key={order.orderId}>
                <button type="button" onClick={() => go('orders', null, order.orderId)} className="flex w-full items-center gap-3.5 py-3 text-left transition-colors hover:bg-mist/50 sm:px-2">
                  <span className="flex shrink-0 -space-x-3">
                    {order.items.slice(0, 2).map((line) => (
                      <img key={`${line.handle}-${line.mode}-${line.variantId ?? ''}`} src={imageUrl(lineInfo(line).image || PLACEHOLDER_IMAGE, 96)} alt="" className="size-12 rounded-lg border-2 border-white bg-white object-contain p-0.5 shadow-sm" />
                    ))}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-[13.5px] font-bold text-navy">{order.orderId}</span>
                    <span className="block truncate text-[13px] text-ink/65">{when(order.createdAt)} · {itemsLabel(order)} · {order.items[0]?.title}</span>
                  </span>
                  <span className="hidden sm:block"><StatusPill status={order.orderStatus} /></span>
                  <span className="shrink-0 font-mono text-[14px] font-semibold text-navy">{formatAED(order.totalAmount)}</span>
                  <ChevronRight size={17} className="shrink-0 text-ink/35" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Shortcuts" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {[
          { icon: MapPin, title: 'Saved addresses', text: `${(profile.addresses ?? []).length || 'No'} saved for checkout`, tab: 'addresses' },
          { icon: Heart, title: 'My wishlist', text: `${wishlistCount} saved ${wishlistCount === 1 ? 'product' : 'products'}`, tab: 'wishlist' },
          { icon: ShoppingCart, title: 'My cart', text: `${totalItems} ${totalItems === 1 ? 'item' : 'items'} in your cart`, tab: 'cart' },
          { icon: Store, title: 'Wholesale account', text: canBuyWholesale ? 'Approved: wholesale prices are on' : account.wholesaleStatus === 'pending' ? 'Request waiting for approval' : 'Business prices for shops and restaurants', tab: 'wholesale' },
          { icon: User, title: 'Profile and password', text: 'Name, phone and sign-in', tab: 'profile' },
          { icon: CircleHelp, title: 'Help and support', text: 'WhatsApp, phone, email and FAQs', tab: 'help' },
        ].map((item) => (
          <button key={item.tab} type="button" onClick={() => go(item.tab)} className={`${card} group flex min-w-0 items-center gap-3.5 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-blue/40`}>
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-sky text-blue transition-colors group-hover:bg-brand group-hover:text-white"><item.icon size={20} aria-hidden="true" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-bold text-navy">{item.title}</span>
              <span className="block truncate text-[13px] text-ink/65">{item.text}</span>
            </span>
            <ChevronRight size={17} className="shrink-0 text-ink/35 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </button>
        ))}
      </section>
    </div>
  );
}

/** Products saved to the wishlist on this account. */
export function AccountWishlist() {
  const { wishlist, toggleWishlist } = useWishlist();
  if (!wishlist.length) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-6 py-12 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-sky text-blue"><Heart size={24} aria-hidden="true" /></span>
        <p className="mt-3 text-[17px] font-bold text-navy">Nothing saved yet</p>
        <p className="mt-1 max-w-sm text-[14px] text-ink/70">Tap the heart on any product to keep it here for your next order.</p>
        <Button to="/shop" className="mt-4">Browse products</Button>
      </div>
    );
  }
  return (
    <div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {wishlist.map((item) => (
          <li key={item.handle} className="flex items-center gap-3 rounded-xl border border-line p-3 transition-colors hover:border-blue/40">
            <Link to={`/product/${item.handle}`} className="size-16 shrink-0 overflow-hidden rounded-lg border border-line bg-white">
              <img src={imageUrl(item.image || PLACEHOLDER_IMAGE, 160)} alt="" loading="lazy" className="size-full object-contain p-1" />
            </Link>
            <span className="min-w-0 flex-1">
              <Link to={`/product/${item.handle}`} className="line-clamp-2 text-[14px] font-semibold leading-snug text-navy hover:text-blue">{item.title}</Link>
              <span className="mt-0.5 block font-mono text-[13.5px] text-ink/75">{formatAED(item.price)}</span>
            </span>
            <button type="button" onClick={() => toggleWishlist(item)} aria-label={`Remove ${item.title} from your wishlist`} className="grid size-9 shrink-0 place-items-center rounded-lg text-ink/65 transition-colors hover:bg-[#fdecee] hover:text-red">
              <Trash2 size={16} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <Button to="/wishlist" variant="outline" className="mt-5">Open the wishlist page <ArrowRight size={16} aria-hidden="true" /></Button>
    </div>
  );
}

/** The cart of this account, with its total, and the way to checkout. */
export function AccountCart() {
  const { cart, cartStatus, subtotal, totalItems } = useCart();
  if (cartStatus !== 'ready') return <Loading text="Loading your cart…" />;
  if (!cart.length) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-dashed border-line px-6 py-12 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-sky text-blue"><ShoppingBag size={24} aria-hidden="true" /></span>
        <p className="mt-3 text-[17px] font-bold text-navy">Your cart is empty</p>
        <p className="mt-1 max-w-sm text-[14px] text-ink/70">Products you add are saved to your account, on every device you sign in on.</p>
        <Button to="/shop" className="mt-4">Start shopping</Button>
      </div>
    );
  }
  return (
    <div>
      <ul className="divide-y divide-line rounded-xl border border-line px-4">
        {cart.map((item) => (
          <li key={item.key} className="flex items-center gap-3 py-3">
            <img src={imageUrl(item.image || PLACEHOLDER_IMAGE, 120)} alt="" className="size-14 shrink-0 rounded-lg border border-line bg-white object-contain p-0.5" />
            <span className="min-w-0 flex-1">
              <Link to={`/product/${item.handle}`} className="line-clamp-1 text-[14px] font-semibold text-navy hover:text-blue">{item.title}{item.variantName ? ` (${item.variantName})` : ''}</Link>
              <span className="block text-[13px] text-ink/65">Qty {item.quantity} × {formatAED(item.price)}{item.mode === 'wholesale' ? ' · wholesale' : ''}</span>
            </span>
            <span className="shrink-0 font-mono text-[14px] font-semibold text-navy">{formatAED(lineTotal(item.price, item.quantity))}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-mist p-4">
        <p className="text-[14.5px] text-ink/75">{totalItems} {totalItems === 1 ? 'item' : 'items'} · Subtotal <span className="font-mono font-bold text-navy">{formatAED(subtotal)}</span></p>
        <div className="flex flex-wrap gap-2">
          <Button to="/cart" variant="outline" className="bg-white">View cart</Button>
          <Button to="/checkout">Checkout <ArrowRight size={16} aria-hidden="true" /></Button>
        </div>
      </div>
    </div>
  );
}

/** Ways to reach the team, and answers to common questions. */
export function AccountHelp() {
  const ways = [
    { icon: MessageCircle, title: 'WhatsApp', text: contact.whatsapp, href: whatsappLink('Hello Ideal Pack, I need help with my account.'), external: true },
    { icon: Phone, title: 'Call us', text: contact.phone, href: contact.phoneHref },
    { icon: Mail, title: 'Email', text: contact.email, href: `mailto:${contact.email}` },
  ];
  const pages = [
    { icon: CircleHelp, title: 'FAQs', text: 'Delivery, payment, wholesale and returns', to: '/faq' },
    { icon: Truck, title: 'Delivery and returns', text: 'Our refund and return policy', to: '/refund-policy' },
    { icon: FileText, title: 'Contact us', text: 'Send our team a message', to: '/contact' },
  ];
  const tile = 'group flex min-w-0 items-center gap-3.5 rounded-xl border border-line p-4 transition-all hover:-translate-y-0.5 hover:border-blue/40 hover:shadow-card';
  const icon = 'grid size-11 shrink-0 place-items-center rounded-lg bg-sky text-blue transition-colors group-hover:bg-brand group-hover:text-white';
  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-3 text-[15px] font-bold text-navy">Talk to our team</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {ways.map((way) => (
            <a key={way.title} href={way.href} {...(way.external ? { target: '_blank', rel: 'noreferrer' } : {})} className={tile}>
              <span className={icon}><way.icon size={20} aria-hidden="true" /></span>
              <span className="min-w-0"><span className="block text-[14.5px] font-bold text-navy">{way.title}</span><span className="block truncate text-[13px] text-ink/65">{way.text}</span></span>
            </a>
          ))}
        </div>
        {contact.hours && <p className="mt-2 text-[13px] text-ink/65">Opening hours: {contact.hours}</p>}
      </div>
      <div>
        <h3 className="mb-3 text-[15px] font-bold text-navy">Help pages</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {pages.map((page) => (
            <Link key={page.to} to={page.to} className={tile}>
              <span className={icon}><page.icon size={20} aria-hidden="true" /></span>
              <span className="min-w-0"><span className="block text-[14.5px] font-bold text-navy">{page.title}</span><span className="block text-[13px] text-ink/65">{page.text}</span></span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
