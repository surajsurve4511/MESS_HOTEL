/** First impression with an explicitly synthetic workflow preview. Codex, 2026-10-07. */
import Link from 'next/link';
import { ArrowRight, Check, ReceiptText, Utensils } from 'lucide-react';
import { messBrand } from '@/lib/siteConfig';
import { demoView } from '@/lib/demoContent';

const copy = {
  badge: 'Built for hostel & PG mess operators', line: 'Less chasing dues.',
  emphasis: 'More clarity.', title: 'A better-run mess.',
  intro: 'Keep fixed-period memberships, meal eligibility and manual collections in one clear workflow. Start with the operation you run every day.',
  explore: 'Explore the sample demo', account: 'Create your account',
  note: 'MessMaster pilot · Restaurant and room-service previews · AR deferred',
  sample: 'ILLUSTRATIVE SAMPLE', location: 'Hostel A · Memberships', member: 'Sample Member A',
  status: 'Partially collected', detail: 'Fixed period · Lunch + dinner',
  footer: '₹1,000 received does not mean a ₹3,000 bill is fully funded.',
};
export default function Hero() {
  const view = demoView({ product: 'mess', chapter: 1 });
  return <section className="sales-hero">
    <div className="sales-hero-copy"><p className="sales-badge"><Utensils size={16} aria-hidden="true" />{copy.badge}</p>
      <h1>{copy.line}<br /><span>{copy.emphasis}</span><br />{copy.title}</h1>
      <p className="sales-intro">{copy.intro}</p>
      <div className="sales-actions"><Link className="demo-button" href="/demo">{copy.explore}<ArrowRight size={18} aria-hidden="true" /></Link>
        <a className="sales-account" href={messBrand.appRegister}>{copy.account}</a></div>
      <p className="sales-note">{copy.note}</p>
    </div>
    <div className="sales-preview" aria-label="Illustrative membership example">
      <div className="sales-preview-bar"><span><Utensils size={18} aria-hidden="true" />MessMaster</span><small>{copy.sample}</small></div>
      <div className="sales-preview-body"><p className="demo-overline">{copy.location}</p>
        <div className="sales-member"><span className="sales-avatar" aria-hidden="true">A</span><div><h2>{copy.member}</h2><p>{copy.detail}</p></div></div>
        <span className="sales-status"><ReceiptText size={14} aria-hidden="true" />{copy.status}</span>
        <dl className="sales-mini-metrics">{view.metrics.map(metric => <div key={metric.label}><dt>{metric.label}</dt><dd>{metric.value}</dd></div>)}</dl>
        <div className="sales-preview-note"><Check size={18} aria-hidden="true" /><p>{copy.footer}</p></div>
      </div>
    </div>
  </section>;
}
