import { createContext, useContext } from 'react';

// Set by the wholesale page so "Request a quote" on a product card fills in its enquiry
// form. Elsewhere it is null and the button links to /wholesale with the product named.
export const QuoteContext = createContext(null);
export const useQuote = () => useContext(QuoteContext);
