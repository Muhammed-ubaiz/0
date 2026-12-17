import { cartBackend } from './cartBackend';
import { createCartStore } from './cartStore';

// The cart of the signed-in customer, kept in Firestore under their own user ID.
export const customerCart = createCartStore(cartBackend);
