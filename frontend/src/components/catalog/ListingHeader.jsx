/**
 * The title of a product listing (category and collection pages). No visible header band: the
 * products start at the top of the page. The title stays for screen readers and search engines.
 */
export default function ListingHeader({ title }) {
  return <h1 className="sr-only">{title}</h1>;
}
