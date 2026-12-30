// How each store collection maps onto its PostgreSQL table (lib/store/postgres.js).
//
// A field listed here is saved in its own typed column when its value fits the column's type
// (a text, a whole number, a price with at most 2 decimals, an ISO date, ...). Everything else,
// including a value that doesn't fit (a date that isn't ISO, a price with 3 decimals, a status
// the column doesn't know), is saved unchanged in the table's JSON column (`extra`), so a document
// always reads back exactly as it was saved.
//
// Field entry: [path in the document, column, type, options]
//   path     'price' or a nested 'wholesale.price'
//   type     text | int | bool | decimal | decimal5 | timestamp | json | enum:<EnumName>
//   options  keep: only written when the document has a valid value (the column keeps its value
//                  or default otherwise); for columns shared with sign-in (Customer, StaffMember)
//            insertOnly: written when the row is created, never changed by the store afterwards
// derived:  [column, type, (doc) => value]  filled from the document for searching; never read back.
// children: rows of another table built from an array (or, with one: true, an object) in the document.

export const ENUMS = Object.freeze({
  Channel: ['retail', 'wholesale', 'both', 'mixed'],
  ProductStatus: ['active', 'draft', 'archived'],
  WholesaleStatus: ['pending', 'approved', 'rejected'],
  StaffRole: ['admin', 'product_manager', 'order_manager'],
  OrderStatus: ['received', 'pending', 'confirmed', 'processing', 'packed', 'shipped', 'delivered', 'delivery_failed', 'cancelled', 'returned'],
  PaymentStatus: ['pending', 'paid', 'failed', 'refunded'],
  AccountType: ['customer', 'wholesale'],
});

const joinText = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string').join(', ') : typeof value === 'string' ? value : null);

export const COLLECTIONS = Object.freeze({
  products: {
    table: 'Product',
    key: 'handle',
    fields: [
      ['title', 'title', 'text'],
      ['description', 'description', 'text'],
      ['vendor', 'vendor', 'text'],
      ['sku', 'sku', 'text'],
      ['channel', 'channel', 'enum:Channel'],
      ['status', 'status', 'enum:ProductStatus'],
      ['category', 'categoryHandle', 'text'],
      ['price', 'price', 'decimal'],
      ['compare_at_price', 'compareAtPrice', 'decimal'],
      ['image', 'image', 'text'],
      ['images', 'images', 'json'],
      ['in_stock', 'inStock', 'bool'],
      ['stock', 'stock', 'int'],
      ['lowStockThreshold', 'lowStockThreshold', 'int'],
      ['wholesale.price', 'wholesalePrice', 'decimal'],
      ['wholesale.moq', 'moq', 'int'],
      ['wholesale.cartonQty', 'cartonQty', 'int'],
      ['wholesale.unitsPerCarton', 'unitsPerCarton', 'int'],
      ['wholesale.tiers', 'tiers', 'json'],
      ['flags', 'flags', 'json'],
      ['createdAt', 'createdAt', 'timestamp'],
      ['updatedAt', 'updatedAt', 'timestamp'],
    ],
    children: [
      {
        field: 'variants',
        table: 'ProductVariant',
        fk: 'productHandle',
        fields: [
          ['name', 'name', 'text'],
          ['sku', 'sku', 'text'],
          ['price', 'price', 'decimal'],
          ['packQuantity', 'packQuantity', 'int'],
          ['stock', 'stock', 'int'],
        ],
      },
    ],
  },
  wholesalePrices: {
    table: 'WholesalePrice',
    key: 'handle',
    fields: [
      ['price', 'price', 'decimal'],
      ['compare_at_price', 'compareAtPrice', 'decimal'],
      ['wholesalePrice', 'wholesalePrice', 'decimal'],
      ['tiers', 'tiers', 'json'],
      ['variantPrices', 'variantPrices', 'json'],
      ['updatedAt', 'updatedAt', 'timestamp'],
    ],
  },
  categories: {
    table: 'Category',
    key: 'handle',
    fields: [
      ['name', 'name', 'text'],
      ['description', 'description', 'text'],
      ['image', 'image', 'text'],
      ['parent', 'parentHandle', 'text'],
      ['order', 'order', 'int'],
      ['featured', 'featured', 'bool'],
      ['active', 'active', 'bool'],
      ['visibility', 'visibility', 'json'],
      ['createdAt', 'createdAt', 'timestamp'],
      ['updatedAt', 'updatedAt', 'timestamp'],
    ],
  },
  banners: {
    table: 'Banner',
    key: 'id',
    fields: [
      ['placement', 'placement', 'text'],
      ['eyebrow', 'eyebrow', 'text'],
      ['heading', 'heading', 'text'],
      ['subheading', 'subheading', 'text'],
      ['buttonText', 'buttonText', 'text'],
      ['buttonLink', 'buttonLink', 'text'],
      ['desktopImage', 'desktopImage', 'text'],
      ['mobileImage', 'mobileImage', 'text'],
      ['theme', 'theme', 'text'],
      ['active', 'active', 'bool'],
      ['order', 'order', 'int'],
      ['createdAt', 'createdAt', 'timestamp'],
      ['updatedAt', 'updatedAt', 'timestamp'],
    ],
  },
  // Whole documents in one JSON column (value), with the save time beside it.
  settings: { table: 'Setting', key: 'key', extra: 'value', fields: [['updatedAt', 'updatedAt', 'timestamp']] },
  privateSettings: { table: 'PrivateSetting', key: 'key', extra: 'value', fields: [['updatedAt', 'updatedAt', 'timestamp']] },
  // Dashboard roles (admins/{uid}) live on the staff sign-in rows. The store never sees or changes
  // passwords; a row created here has no password and can't sign in until `npm run create-staff`
  // style tooling sets one.
  admins: {
    table: 'StaffMember',
    key: 'id',
    fields: [
      ['email', 'email', 'text', { insertOnly: true }],
      ['name', 'name', 'text', { keep: true }],
      ['role', 'role', 'enum:StaffRole', { keep: true }],
      ['active', 'active', 'bool', { keep: true }],
      ['updatedBy', 'updatedBy', 'text'],
      ['createdAt', 'createdAt', 'timestamp', { insertOnly: true }],
      ['updatedAt', 'updatedAt', 'timestamp', { keep: true }],
    ],
  },
  // Customer profiles (customers/{uid}) on the sign-in rows. Email and account type are set at
  // sign-up and never changed by the store; passwords and session counters are never read or written.
  customers: {
    table: 'Customer',
    key: 'id',
    fields: [
      ['email', 'email', 'text', { insertOnly: true }],
      ['accountType', 'accountType', 'enum:AccountType', { insertOnly: true }],
      ['name', 'name', 'text', { keep: true }],
      ['phone', 'phone', 'text', { keep: true }],
      ['blocked', 'blocked', 'bool', { keep: true }],
      ['createdAt', 'createdAt', 'timestamp', { insertOnly: true }],
      ['updatedAt', 'updatedAt', 'timestamp', { keep: true }],
    ],
    children: [
      {
        field: 'addresses',
        table: 'CustomerAddress',
        fk: 'customerUid',
        fields: [
          ['fullName', 'fullName', 'text'],
          ['phone', 'phone', 'text'],
          ['emirate', 'emirate', 'text'],
          ['city', 'city', 'text'],
          ['address', 'address', 'text'],
          ['buildingVilla', 'buildingVilla', 'text'],
          ['isDefault', 'isDefault', 'bool'],
        ],
      },
      {
        field: 'wholesale',
        one: true,
        table: 'WholesaleAccount',
        fk: 'customerId',
        fields: [
          ['status', 'status', 'enum:WholesaleStatus'],
          ['businessName', 'businessName', 'text'],
          ['contactName', 'contactName', 'text'],
          ['emirate', 'emirate', 'text'],
          ['area', 'area', 'text'],
          ['address', 'address', 'text'],
          ['tradeLicense', 'tradeLicense', 'text'],
          ['requestedAt', 'requestedAt', 'timestamp'],
          ['reviewedAt', 'reviewedAt', 'timestamp'],
          ['reviewedBy', 'reviewedBy', 'text'],
          ['reviewNote', 'reviewNote', 'text'],
          ['createdAt', 'createdAt', 'timestamp'],
          ['updatedAt', 'updatedAt', 'timestamp'],
        ],
      },
    ],
  },
  orders: {
    table: 'Order',
    key: 'id',
    fields: [
      ['channel', 'channel', 'enum:Channel'],
      ['customerUid', 'customerUid', 'text'],
      ['customer', 'customerDetails', 'json'],
      ['shippingAddress', 'shippingAddress', 'json'],
      ['billingAddress', 'billingAddress', 'json'],
      ['subtotal', 'subtotal', 'decimal'],
      ['discount', 'discount', 'decimal'],
      ['deliveryFee', 'deliveryFee', 'decimal'],
      ['vatRate', 'vatRate', 'decimal5'],
      ['vatIncluded', 'vatIncluded', 'decimal'],
      ['pricesIncludeVat', 'pricesIncludeVat', 'bool'],
      ['totalAmount', 'totalAmount', 'decimal'],
      ['currency', 'currency', 'text'],
      ['paymentMethod', 'paymentMethod', 'text'],
      ['paymentStatus', 'paymentStatus', 'enum:PaymentStatus'],
      ['paymentReference', 'paymentReference', 'text'],
      ['orderStatus', 'orderStatus', 'enum:OrderStatus'],
      ['statusHistory', 'statusHistory', 'json'],
      ['tracking', 'tracking', 'json'],
      ['coupon', 'couponCode', 'text'],
      ['notes', 'notes', 'text'],
      ['idempotencyKey', 'idempotencyKey', 'text'],
      ['restocked', 'restocked', 'bool'],
      ['createdAt', 'createdAt', 'timestamp'],
      ['updatedAt', 'updatedAt', 'timestamp'],
    ],
    derived: [['email', 'text', (doc) => (typeof doc.customer?.email === 'string' ? doc.customer.email : null)]],
    children: [
      {
        field: 'items',
        table: 'OrderItem',
        fk: 'orderId',
        fields: [
          ['handle', 'productHandle', 'text'],
          ['title', 'title', 'text'],
          ['sku', 'sku', 'text'],
          ['mode', 'mode', 'enum:Channel'],
          ['variant', 'variant', 'text'],
          ['quantity', 'quantity', 'int'],
          ['price', 'unitPrice', 'decimal'],
          ['lineTotal', 'lineTotal', 'decimal'],
          ['packQuantity', 'packQuantity', 'int'],
        ],
      },
    ],
  },
  // The invoice document as issued, in one JSON column, with its order and date beside it.
  invoices: {
    table: 'Invoice',
    key: 'number',
    extra: 'document',
    fields: [
      ['orderId', 'orderId', 'text'],
      ['type', 'kind', 'text'],
      ['issuedAt', 'issuedAt', 'timestamp'],
    ],
  },
  counters: { table: 'Counter', key: 'name', fields: [['next', 'next', 'int']] },
  // Coupon rules the columns don't cover stay in `rules`.
  coupons: {
    table: 'Coupon',
    key: 'code',
    extra: 'rules',
    fields: [
      ['title', 'title', 'text'],
      ['type', 'type', 'text'],
      ['value', 'value', 'decimal'],
      ['minOrder', 'minOrder', 'decimal'],
      ['maxDiscount', 'maxDiscount', 'decimal'],
      ['maxUses', 'maxUses', 'int'],
      ['active', 'active', 'bool'],
      ['startsAt', 'startsAt', 'timestamp'],
      ['endsAt', 'endsAt', 'timestamp'],
      ['createdAt', 'createdAt', 'timestamp'],
      ['updatedAt', 'updatedAt', 'timestamp'],
    ],
  },
  couponUses: {
    table: 'CouponUse',
    key: 'orderId',
    fields: [
      ['code', 'code', 'text'],
      ['customerEmail', 'email', 'text'],
      ['at', 'at', 'timestamp'],
    ],
  },
  couponRedemptions: {
    table: 'CouponRedemption',
    key: 'id',
    fields: [
      ['code', 'code', 'text'],
      ['lastOrderId', 'orderId', 'text'],
      ['updatedAt', 'at', 'timestamp'],
    ],
  },
  inventoryMovements: {
    table: 'InventoryMovement',
    key: 'id',
    fields: [
      ['handle', 'productHandle', 'text'],
      ['sku', 'sku', 'text'],
      ['change', 'change', 'int'],
      ['before', 'before', 'int'],
      ['after', 'after', 'int'],
      ['reason', 'reason', 'text'],
      ['ref', 'ref', 'text'],
      ['by', 'by', 'text'],
      ['at', 'at', 'timestamp'],
    ],
  },
  auditLogs: {
    table: 'AuditLog',
    key: 'id',
    fields: [
      ['action', 'action', 'text'],
      ['target', 'target', 'text'],
      ['uid', 'uid', 'text'],
      ['email', 'email', 'text'],
      ['role', 'role', 'text'],
      ['details', 'details', 'json'],
      ['at', 'at', 'timestamp'],
    ],
  },
  inquiries: {
    table: 'Inquiry',
    key: 'id',
    fields: [
      ['type', 'type', 'text'],
      ['name', 'name', 'text'],
      ['email', 'email', 'text'],
      ['phone', 'phone', 'text'],
      ['message', 'message', 'text'],
      ['status', 'status', 'text'],
      ['notes', 'notes', 'text'],
      ['unsubscribedAt', 'unsubscribedAt', 'timestamp'],
      ['createdAt', 'createdAt', 'timestamp'],
      ['updatedAt', 'updatedAt', 'timestamp'],
    ],
  },
  emails: {
    table: 'EmailLog',
    key: 'id',
    fields: [
      ['type', 'type', 'text'],
      ['status', 'status', 'text'],
      ['attempts', 'attempts', 'int'],
      ['lastError', 'error', 'text'],
      ['createdAt', 'createdAt', 'timestamp'],
      ['sentAt', 'sentAt', 'timestamp'],
    ],
    derived: [['recipient', 'text', (doc) => joinText(doc.to)]],
  },
  paymentEvents: {
    table: 'PaymentEvent',
    key: 'key',
    fields: [
      ['provider', 'provider', 'text'],
      ['eventId', 'eventId', 'text'],
      ['type', 'type', 'text'],
      ['orderId', 'orderId', 'text'],
      ['amount', 'amount', 'decimal'],
      ['currency', 'currency', 'text'],
      ['applied', 'applied', 'bool'],
      ['receivedAt', 'receivedAt', 'timestamp'],
    ],
  },
  rateLimits: {
    table: 'RateLimit',
    key: 'id',
    fields: [
      ['count', 'count', 'int'],
      ['resetAt', 'resetAt', 'timestamp'],
      ['expiresAt', 'expiresAt', 'timestamp'],
    ],
  },
});
