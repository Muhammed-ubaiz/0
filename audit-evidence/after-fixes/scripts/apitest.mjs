// Exercises the local backend API (development: orders stay in memory, nothing is saved to Firestore).
const B = 'http://localhost:5000';
const handle = '20-oz-kraft-paper-soup-cups-with-lids-500-pack-wholesale';
const base = () => ({
  items: [{ handle, quantity: 2, price: 0.01, title: 'Tampered' }],
  customer: { name: 'Audit Test', email: 'audit@example.com', phone: '050 123 4567' },
  shippingAddress: { emirate: 'Dubai', city: '', address: 'Test street 1', buildingVilla: '' },
  paymentMethod: 'cash_on_delivery',
  totalAmount: 0.02,
  notes: '',
});
const post = async (path, body, headers = {}) => {
  const res = await fetch(B + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = text.slice(0, 80); }
  return { status: res.status, json };
};
const out = {};
for (let i = 0; i < 30; i++) { try { await fetch(B + '/api/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }

let r = await post('/api/orders', base(), { 'Idempotency-Key': 'audit-key-2' });
out.tampered = { status: r.status, price: r.json.order?.items[0].price, title: r.json.order?.items[0].title.slice(0, 28), subtotal: r.json.order?.subtotal, delivery: r.json.order?.deliveryFee, total: r.json.order?.totalAmount, id: r.json.order?.orderId };
const again = await post('/api/orders', base(), { 'Idempotency-Key': 'audit-key-2' });
out.sameKey = { status: again.status, sameId: again.json.order?.orderId === r.json.order?.orderId, message: again.json.message };
const small = base(); small.items = [{ handle: '1-5-litre-skippar-plastic-storage-container-with-flip-lock-lid-storing-dry-food-pulses-and-spices-sugar-container', quantity: 1 }];
r = await post('/api/orders', small); out.smallOrderDelivery = { status: r.status, subtotal: r.json.order?.subtotal, delivery: r.json.order?.deliveryFee, total: r.json.order?.totalAmount };
const cases = {
  badPhone: (b) => { b.customer.phone = 'abc'; },
  whitespaceName: (b) => { b.customer.name = '   '; },
  badEmail: (b) => { b.customer.email = 'a@b'; },
  negativeQty: (b) => { b.items[0].quantity = -4; },
  hugeQty: (b) => { b.items[0].quantity = 100000; },
  unknownProduct: (b) => { b.items[0].handle = 'zz-none'; },
  badEmirate: (b) => { b.shippingAddress.emirate = 'Mars'; },
  totalMismatch: (b) => { b.expectedTotal = 5; },
  emptyItems: (b) => { b.items = []; },
};
for (const [name, change] of Object.entries(cases)) {
  const body = base(); change(body);
  r = await post('/api/orders', body);
  out[name] = `${r.status} ${r.json.error ?? ''}`.slice(0, 110);
}
r = await post('/api/orders', '{bad'); out.malformedJson = `${r.status} ${JSON.stringify(r.json)}`;
r = await post('/api/orders', JSON.stringify({ ...base(), notes: 'x'.repeat(60000) })); out.oversizedBody = `${r.status} ${JSON.stringify(r.json)}`;
out.getOrderRemoved = (await fetch(`${B}/api/orders/IP-123`)).status;
out.seedWithoutAuth = (await post('/api/seed', {})).status;
out.adminWithoutAuth = (await fetch(`${B}/api/admin/orders`)).status;
r = await post('/api/inquiries', {}); out.emptyEnquiry = `${r.status} ${r.json.error}`;
r = await post('/api/inquiries', { type: 'wholesale', name: 'Audit', email: 'audit@example.com', phone: '+971 50 123 4567', message: 'Audit test, not a real enquiry', details: { business: '' } });
out.validEnquiry = `${r.status} ${r.json.inquiryId ?? r.json.error}`;
// rate limit: 5 enquiries per 10 minutes per IP (1 used above)
const codes = [];
for (let i = 0; i < 6; i++) codes.push((await post('/api/inquiries', { type: 'contact', name: 'Audit', email: 'audit@example.com', phone: '0501234567', message: 'Rate limit test' })).status);
out.enquiryRateLimit = codes.join(',');
console.log(JSON.stringify(out, null, 2));
