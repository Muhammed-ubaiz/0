import { motion } from 'framer-motion';
import ProductCard from './ProductCard';

// mobileLimit hides cards beyond that number on phones (below 768 px) and tabletLimit
// on tablets (768–1023 px), so a single-row section stays a single row.
export default function ProductGrid({ products, columns = 'lg:grid-cols-4', badge, highlightPrice = false, mobileLimit, tabletLimit }) {
  const hidden = (index) =>
    [mobileLimit && index >= mobileLimit && 'max-md:hidden', tabletLimit && index >= tabletLimit && 'md:max-lg:hidden'].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 ${columns}`}>
      {products.map((product, index) => (
        <motion.div
          key={product.handle}
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-30px' }}
          transition={{ duration: 0.4, delay: Math.min(index, 7) * 0.04 }}
          className={hidden(index)}
        >
          <ProductCard product={product} badge={badge} highlightPrice={highlightPrice} />
        </motion.div>
      ))}
    </div>
  );
}
