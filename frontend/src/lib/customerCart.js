import { cartBackend } from './cartBackend';
import { createCartStore } from './cartStore';

// The cart of the signed-in customer, saved under their own user ID (lib/cartBackend.js).
export const customerCart = createCartStore(cartBackend);
