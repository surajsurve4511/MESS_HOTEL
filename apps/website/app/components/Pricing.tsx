/** Commercial scope must be agreed before quoting, not inferred from a feature mockup. */
import Link from 'next/link';

export default function Pricing() {
  return <section id="pricing" className="py-24 px-6 max-w-5xl mx-auto">
    <div className="glass-strong rounded-2xl p-8 md:p-12">
      <p className="text-primary-light mb-3">Pilot planning</p>
      <h2 className="text-3xl font-bold text-white mb-5">Choose the workflow before the plan.</h2>
      <p className="text-gray-300 mb-6">First, review your location count, member volume and daily operating process in a guided demo. Paid launch is pending acceptance; there is no public final price or unlimited plan promise.</p>
      <ul className="list-disc pl-6 text-gray-400 space-y-3 mb-8">
        <li>Agree supported features, capacity and onboarding responsibilities in writing.</li>
        <li>Confirm fees, taxes, renewal and cancellation terms before any payment.</li>
        <li>Confirm support hours and data handling before entering real customer records.</li>
      </ul>
      <p className="text-gray-400 mb-8">Account verification, business approval and product activation are separate steps. Creating an account does not activate every product or authorize a charge.</p>
      <Link href="/contact" className="inline-block bg-primary text-white px-6 py-3 rounded-xl font-semibold">Discuss your business</Link>
    </div>
  </section>;
}
