// Copy of backend/lib/roles.js. Keep the two in step; the order server enforces the matrix.
// Admin roles and what each may do. Admin has full access; the two managers are optional, limited roles. Roles are kept in each staff member's admins/{uid} record ({ role: 'admin' }),
// set only by trusted code (an admin on Settings → Team, or ADMIN_EMAILS on the server),
// so a browser can never give itself a role.

export const ROLES = {
  admin: 'Admin',
  product_manager: 'Product Manager',
  order_manager: 'Order Manager',
};

// Permission → roles that have it.
const MATRIX = {
  'dashboard.view': ['admin', 'product_manager', 'order_manager'],
  'products.read': ['admin', 'product_manager', 'order_manager'],
  'products.write': ['admin', 'product_manager'],
  'products.delete': ['admin'],
  'categories.write': ['admin', 'product_manager'],
  'inventory.read': ['admin', 'product_manager', 'order_manager'],
  'inventory.write': ['admin', 'product_manager'],
  'orders.read': ['admin', 'order_manager'],
  'orders.write': ['admin', 'order_manager'],
  'customers.read': ['admin', 'order_manager'],
  'customers.write': ['admin'],
  'enquiries.read': ['admin', 'order_manager'],
  'enquiries.write': ['admin', 'order_manager'],
  'content.write': ['admin', 'product_manager'],
  'offers.read': ['admin', 'product_manager'],
  'offers.write': ['admin'],
  'reports.view': ['admin'],
  'settings.read': ['admin'],
  'settings.write': ['admin'],
  'team.manage': ['admin'],
  'audit.read': ['admin'],
  'catalogue.import': ['admin'],
};

export const PERMISSIONS = Object.keys(MATRIX);
export const can = (role, permission) => Boolean(role && MATRIX[permission]?.includes(role));
export const permissionsFor = (role) => PERMISSIONS.filter((permission) => can(role, permission));
export const isRole = (value) => Object.hasOwn(ROLES, value);
