import Navbar from "./components/Navbar";
import SubscriptionProducts from "./components/SubscriptionProducts";
import Hero from "./components/Hero";
import Pricing from "./components/Pricing";
import Footer from "./components/Footer";

export default function Home() {
  return (
    <main className="min-h-screen">
      <Navbar />
      <Hero />
      <SubscriptionProducts />
      <Pricing />
      <Footer />
    </main>
  );
}
