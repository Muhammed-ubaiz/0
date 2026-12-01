import { createContext, useContext } from 'react';

export const CartContext = createContext(null);
export const WishlistContext = createContext(null);

export const useCart = () => useContext(CartContext);
export const useWishlist = () => useContext(WishlistContext);
