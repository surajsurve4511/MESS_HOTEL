/** Distinct products with reviewed demo scope, not speculative plan promises. */
import Link from 'next/link';
import { productPresentation } from '@/lib/productPresentation';
import { siteConfig } from '@/lib/siteConfig';

export default function SubscriptionProducts() {
  return <section id="products" className="py-24 px-6 max-w-7xl mx-auto">
    <h2 className="text-4xl font-bold text-white mb-4">Three products. Three operating workflows.</h2>
    <p className="text-gray-400 mb-10">One account, separate product workspaces. MessMaster is our first launch focus; restaurant and hotel room service are previews.</p>
    <div className="grid md:grid-cols-3 gap-6">{productPresentation.map(product => <article key={product.id} className="glass-strong rounded-2xl p-8 flex flex-col gap-5">
      <p className="text-sm text-primary-light">{product.status}</p>
      <h3 className="text-2xl font-bold text-white">{product.name}</h3>
      <p className="text-gray-300">{product.audience}</p>
      <p className="text-gray-400 flex-1">{product.outcome}</p>
      <Link className="bg-primary text-white text-center rounded-xl px-5 py-3 font-semibold" href={product.href}>Explore {product.name}</Link>
    </article>)}</div>
    <p className="text-gray-400 mt-8">Already registered? <a className="text-primary-light underline" href={`${siteConfig.appUrl}/login`}>Sign in</a> · <a className="text-primary-light underline" href={`${siteConfig.appUrl}/platform`}>Open workspace</a></p>
  </section>;
}
