import {
  Box, Coffee, CookingPot, Disc, GlassWater, HandHeart, Layers, Leaf, Package, ShoppingBag, SprayCan, Trash2,
} from 'lucide-react';

// One icon per category; a new category falls back to the package icon.
export const ICONS = {
  'plastic-products': Package,
  'aluminium-products': CookingPot,
  'cleaning-tools': SprayCan,
  'eco-friendly-products': Leaf,
  'clear-containers': GlassWater,
  'black-base-containers': Box,
  'paper-products': Coffee,
  'ideal-care-products': HandHeart,
  'kraft-products': ShoppingBag,
  'plastic-roll-bags': Trash2,
  'foam-products': Disc,
  'tissue-products': Layers,
};

// Soft circle colours, taking turns, each with a matching icon colour.
export const TONES = [
  'bg-[#e3eefc] text-[#1f5fae]',
  'bg-[#fdeee2] text-[#b4581c]',
  'bg-[#e2f4ea] text-[#1f7a4a]',
  'bg-[#eee9fc] text-[#5b44b0]',
  'bg-[#fdf3d8] text-[#9a6b00]',
  'bg-[#fde6ea] text-[#b23348]',
];
