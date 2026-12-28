/** Static all-features demo of the real product (MessMaster, DineMaster, StayServe). Demo values are illustrative; the source product is the complete system. */
import Link from 'next/link';
import Navbar from '../../components/Navbar';
import Footer from '../../components/Footer';
import { demoProductFeatures, demoSharedFeatures, type DemoFeature } from '@/lib/featuresDemo';

export default function AllFeaturesDemo() {
  return <><Navbar /><main className="min-h-screen pt-32 pb-24 max-w-6xl mx-auto px-6">
    <header className="mb-10">
      <p className="text-primary-light text-sm font-semibold tracking-wide uppercase mb-2">All features demo</p>
      <h1 className="text-4xl md:text-6xl font-black text-white mb-3">MessMaster, DineMaster and StayServe</h1>
      <p className="text-lg text-gray-300 max-w-3xl">A demo version of the real product&apos;s features, using static sample data. The complete source code is the product under sale; sample values are illustrative and are not live data.</p>
    </header>
    {demoProductFeatures.map((section) => <section key={section.id} className="glass-strong rounded-2xl p-8 mb-8">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
        <h2 className="text-2xl font-black text-white">{section.name}</h2>
        <span className="text-xs font-semibold px-3 py-1 rounded-full bg-white/5 text-gray-300 border border-white/10">{section.badge}</span>
      </div>
      <p className="text-gray-400 mb-6">{section.subtitle}</p>
      <div className="grid md:grid-cols-2 gap-4">
        {section.features.map((feature) => <article key={feature.title} className="glass rounded-xl p-4">
          <h3 className="text-white font-semibold">{feature.title}</h3>
          <p className="text-gray-300 text-sm mt-1">{feature.detail}</p>
          {feature.sample && <p className="text-gray-500 text-xs mt-2 font-mono break-words">{feature.sample}</p>}
        </article>)}
      </div>
    </section>)}
    <section className="glass-strong rounded-2xl p-8 mb-8">
      <h2 className="text-2xl font-black text-white mb-4">Shared across products</h2>
      <div className="grid md:grid-cols-2 gap-4">
        {demoSharedFeatures.map((feature: DemoFeature) => <article key={feature.title} className="glass rounded-xl p-4">
          <h3 className="text-white font-semibold">{feature.title}</h3>
          <p className="text-gray-300 text-sm mt-1">{feature.detail}</p>
        </article>)}
      </div>
    </section>
    <p className="text-gray-500 text-sm max-w-3xl mt-8">This is a static, read-only demo of the product&apos;s features. No real accounts, orders, payments or charges are implied; the product is complete source code (workspace, API, database migrations) under sale. Prices and tariffs are not published here; the public deployment is pending acceptance (see RELEASE_GATES.md).</p>
    <div className="mt-8 flex flex-wrap gap-3">
      <Link href="/demo" className="inline-block bg-primary text-white px-5 py-2.5 rounded-xl font-semibold">Start the sample walkthrough</Link>
      <Link href="/contact" className="inline-block bg-white/5 text-white px-5 py-2.5 rounded-xl font-semibold border border-white/10">Discuss the product</Link>
    </div>
  </main><Footer /></>;
}
