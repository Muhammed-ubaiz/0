import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { DEFAULT_DESCRIPTION, SITE_NAME, SITE_URL } from '../../data/site';

const DEFAULT_TITLE = 'Ideal Pack | Food Packaging Supplies in the UAE';
const DEFAULT_IMAGE = `${SITE_URL}/logo.png`;

function setMeta(attribute, key, content) {
  let tag = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!content) {
    tag?.remove();
    return;
  }
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    document.head.append(tag);
  }
  tag.setAttribute('content', content);
}

function setCanonical(href) {
  let link = document.head.querySelector('link[rel="canonical"]');
  if (!link) {
    link = document.createElement('link');
    link.rel = 'canonical';
    document.head.append(link);
  }
  link.href = href;
}

const clip = (text, length = 160) => {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  return clean.length > length ? `${clean.slice(0, length - 1).replace(/\s+\S*$/, '')}…` : clean;
};

/**
 * Sets the page title, description, canonical URL, social preview tags and
 * structured data for the current route. Render one per page.
 */
export default function Seo({ title, description, image, type = 'website', jsonLd, noindex = false, path }) {
  const { pathname } = useLocation();
  const fullTitle = title ? `${title} | ${SITE_NAME} UAE` : DEFAULT_TITLE;
  const text = clip(description || DEFAULT_DESCRIPTION);
  const url = `${SITE_URL}${path ?? pathname}`;
  const structured = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    document.title = fullTitle;
    setMeta('name', 'description', text);
    setMeta('name', 'robots', noindex ? 'noindex, follow' : null);
    setCanonical(url);
    setMeta('property', 'og:title', fullTitle);
    setMeta('property', 'og:description', text);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:image', image || DEFAULT_IMAGE);
    setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary');
    setMeta('name', 'twitter:title', fullTitle);
    setMeta('name', 'twitter:description', text);
    setMeta('name', 'twitter:image', image || DEFAULT_IMAGE);

    let script;
    if (structured) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.dataset.seo = 'page';
      script.textContent = structured;
      document.head.append(script);
    }
    return () => script?.remove();
  }, [fullTitle, text, url, type, image, noindex, structured]);

  return null;
}
