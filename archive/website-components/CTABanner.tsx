"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { messBrand } from "@/lib/siteConfig";

export default function CTABanner() {
  return (
    <section id="cta" className="py-24 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-primary-dark via-primary to-primary-light opacity-90" />
      <div
        className="absolute inset-0 opacity-10"
        style={{
          backgroundImage: `radial-gradient(circle at 2px 2px, white 1px, transparent 0)`,
          backgroundSize: "32px 32px",
        }}
      />

      <div className="relative z-10 max-w-4xl mx-auto px-6 text-center">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
        >
          <h2 className="text-3xl md:text-5xl font-black text-white mb-4">
            Ready to run your kitchen on one system?
          </h2>
          <p className="text-white/80 text-lg mb-10 max-w-xl mx-auto">
            Start a free trial or talk to us about a guided pilot for your mess or
            canteen.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
            <a
              href={messBrand.appRegister}
              className="px-8 py-4 rounded-2xl bg-white text-primary font-bold text-lg hover:bg-gray-100 transition-all shadow-xl flex items-center gap-2"
            >
              Start Free Trial
              <ArrowRight className="w-5 h-5" />
            </a>
            <Link
              href="/contact"
              className="px-8 py-4 rounded-2xl border-2 border-white/30 text-white font-semibold text-lg hover:bg-white/10 transition-all"
            >
              Talk to us
            </Link>
          </div>

          <p className="text-white/50 text-sm mt-6">
            14-day Pro trial · No card for Starter · Cancel anytime
          </p>
        </motion.div>
      </div>
    </section>
  );
}
