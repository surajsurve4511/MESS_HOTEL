/** Pricing discussion page; no invented tariff, limits or refund policy. */
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import Pricing from '../components/Pricing';

export default function PricingPage() {
  return <><Navbar /><main className="min-h-screen pt-24">
    <h1 className="text-4xl font-black text-white text-center px-6 pt-12">Plans and pilot scope</h1>
    <Pricing />
  </main><Footer /></>;
}
