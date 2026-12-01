/** Shared, explicitly scoped product demonstration page; existing brand tokens retained. */
import Link from 'next/link';
import Navbar from './Navbar';
import Footer from './Footer';
import { productPresentation, type PresentationProduct } from '@/lib/productPresentation';

/** Describe one product without converting unfinished workflows into paid promises. */
export default function ProductDetails({ id }: { id: PresentationProduct['id'] }) {
  const product = productPresentation.find(item => item.id === id)!;
  return <><Navbar /><main className="min-h-screen pt-32 pb-24 max-w-6xl mx-auto px-6">
    <p className="text-primary-light mb-4">{product.status}</p>
    <h1 className="text-4xl md:text-6xl font-black text-white mb-6">{product.name}</h1>
    <p className="text-xl text-gray-300 mb-4">{product.audience}</p>
    <p className="text-gray-400 text-lg max-w-3xl mb-12">{product.outcome}</p>
    <section id="features" className="grid md:grid-cols-3 gap-6 mb-12" aria-label="Demo workflows">
      {product.workflows.map(item => <article key={item} className="glass rounded-2xl p-8"><h2 className="text-white text-xl font-semibold">{item}</h2></article>)}
    </section>
    <section id="product" className="glass-strong rounded-2xl p-8 mb-8">
      <h2 className="text-white text-2xl font-bold mb-4">Agree the scope before going live</h2>
      <p className="text-gray-300">{product.limits}</p>
      <p className="text-gray-400 mt-4">A demonstration is not production acceptance. Pricing, capacity, support and launch scope must be agreed separately. AR is deferred.</p>
    </section>
    <Link href="/demo" className="inline-block bg-primary text-white px-6 py-3 rounded-xl font-semibold">Explore the sample walkthrough</Link>
    <Link href="/contact" className="inline-block text-primary-light px-6 py-3">Discuss a guided demo</Link>
    <Link href="/#products" className="inline-block text-primary-light px-6 py-3">Compare products</Link>
  </main><Footer /></>;
}
