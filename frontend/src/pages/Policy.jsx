import { Link } from 'react-router-dom';
import PageIntro from '../components/ui/PageIntro';
import Seo from '../components/ui/Seo';
import { POLICY_UPDATED, policies } from '../data/policies';
import { breadcrumbLd } from '../lib/seo';

const LINKS = [
  ['privacy-policy', 'Privacy Policy'],
  ['terms', 'Terms and Conditions'],
  ['refund-policy', 'Return & Refund Policy'],
];

export default function Policy({ slug }) {
  const policy = policies[slug];

  return (
    <>
      <Seo title={policy.title} description={policy.description} jsonLd={breadcrumbLd([{ label: 'Home', to: '/' }, { label: policy.title, to: `/${slug}` }])} />
      <PageIntro title={policy.title} intro={`Last updated ${POLICY_UPDATED}`} crumbs={[{ label: policy.title }]} />
      <div className="shell grid gap-10 py-10 lg:grid-cols-[1fr_240px] lg:py-14">
        <article className="max-w-3xl space-y-8">
          <p className="text-[13.5px] text-ink/65">Last updated {POLICY_UPDATED}</p>
          {policy.sections.map(([heading, paragraphs]) => (
            <section key={heading}>
              <h2 className="text-xl font-bold">{heading}</h2>
              <div className="mt-3 space-y-3 text-[15.5px] leading-relaxed text-ink/80">
                {paragraphs.map((text) => (
                  <p key={text}>{text}</p>
                ))}
              </div>
            </section>
          ))}
        </article>
        <nav aria-label="Store policies" className="h-fit rounded-md border border-line p-5 lg:sticky lg:top-36">
          <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-ink/70">Policies</p>
          <ul className="mt-3 space-y-2">
            {LINKS.map(([to, label]) => (
              <li key={to}>
                <Link to={`/${to}`} aria-current={to === slug ? 'page' : undefined} className={`text-[14.5px] font-semibold ${to === slug ? 'text-navy' : 'text-blue hover:text-navy'}`}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </>
  );
}
