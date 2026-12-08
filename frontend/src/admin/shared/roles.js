// Copy of backend/lib/roles.js. Keep the two in step; firestore.rules enforces the same matrix.
// Admin roles and what each may do. Roles are Firebase custom claims ({ role: 'admin' }),
// set only from the server (scripts/set-role.js or the Settings page by a super admin),
// so a browser can never give itself a role.

export const ROLES = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  product_manager: 'Product Manager',
  order_manager: 'Order Manager',
};

// Permission → roles that have it.
const MATRIX = {
  'dashboard.view': ['super_admin', 'admin', 'product_manager', 'order_manager'],
  'products.read': ['super_admin', 'admin', 'product_manager', 'order_manager'],
  'products.write': ['super_admin', 'admin', 'product_manager'],
  'products.delete': ['super_admin', 'admin'],
  'categories.write': ['super_admin', 'admin', 'product_manager'],
  'inventory.read': ['super_admin', 'admin', 'product_manager', 'order_manager'],
  'inventory.write': ['super_admin', 'admin', 'product_manager'],
  'orders.read': ['super_admin', 'admin', 'order_manager'],
  'orders.write': ['super_admin', 'admin', 'order_manager'],
  'customers.read': ['super_admin', 'admin', 'order_manager'],
  'customers.write': ['super_admin', 'admin'],
  'enquiries.read': ['super_admin', 'admin', 'order_manager'],
  'enquiries.write': ['super_admin', 'admin', 'order_manager'],
  'content.write': ['super_admin', 'admin', 'product_manager'],
  'offers.read': ['super_admin', 'admin', 'product_manager'],
  'offers.write': ['super_admin', 'admin'],
  'reports.view': ['super_admin', 'admin'],
  'settings.read': ['super_admin', 'admin'],
  'settings.write': ['super_admin', 'admin'],
  'team.manage': ['super_admin'],
  'audit.read': ['super_admin', 'admin'],
  'catalogue.import': ['super_admin'],
};

export const PERMISSIONS = Object.keys(MATRIX);
export const can = (role, permission) => Boolean(role && MATRIX[permission]?.includes(role));
export const permissionsFor = (role) => PERMISSIONS.filter((permission) => can(role, permission));
export const isRole = (value) => Object.hasOwn(ROLES, value);
