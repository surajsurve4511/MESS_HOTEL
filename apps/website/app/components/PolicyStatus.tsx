/** Substantive owner-authorized policies and operator details. Codex, 2026-10-16. */
import Link from 'next/link';
import LegalPageLayout from './LegalPageLayout';
import { policies, policyIdentity } from '../../lib/policies';
import { siteConfig } from '../../lib/siteConfig';

/** Render reviewed scope and clear contact details without inventing operational guarantees. */
export default function PolicyStatus({ title }: { title: string }) {
  const policy = policies[title];
  if (!policy) throw new Error('Unknown public policy');
  return <LegalPageLayout title={policy.title} updated={policyIdentity.updated}>
    <section className="glass rounded-2xl p-6">
      <p className="font-semibold text-white">{policyIdentity.operator} · {policyIdentity.brand}</p>
      <p>{policyIdentity.address}</p>
      <p className="mt-4">{policy.introduction}</p>
    </section>
    {policy.sections.map(section => <section key={section.heading}>
      <h2 className="text-xl font-bold text-white mb-3">{section.heading}</h2>
      {section.paragraphs.map(paragraph => <p className="mt-3" key={paragraph}>{paragraph}</p>)}
    </section>)}
    <section className="glass rounded-2xl p-6">
      <h2 className="text-xl font-bold text-white mb-3">Contact and complaints</h2>
      <p>Write to SURVE COMPANY at the address above or use our public support channel. Identify the business and request, and share only the details needed to resolve it.</p>
      {siteConfig.supportEmail && <p className="mt-3"><a className="text-primary-light underline" href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a></p>}
      <Link href="/contact" className="inline-block mt-4 text-primary-light underline">Contact SURVE COMPANY</Link>
      <p className="mt-3 text-sm">Policy version {policyIdentity.version}. A separately agreed order may add service details; it cannot remove mandatory legal rights.</p>
    </section>
  </LegalPageLayout>;
}
