"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { Sparkles, MessageCircle } from "lucide-react";
import { siteConfig } from "@/lib/siteConfig";

export default function EarlyAccess() {
  return (
    <section className="py-20">
      <div className="max-w-4xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="glass-strong rounded-2xl p-8 md:p-10 text-center border border-primary/20"
        >
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary-light text-xs font-semibold uppercase tracking-wider mb-4">
            <Sparkles className="w-3.5 h-3.5" />
            Early access program
          </div>
          <h2 className="text-2xl md:text-3xl font-black text-white mb-3">
            We&apos;re onboarding pilot operators now
          </h2>
          <p className="text-gray-400 max-w-xl mx-auto mb-8 leading-relaxed">
            MessMaster Pro is production-ready for core workflows. Join as an early
            partner — white-glove onboarding, direct product input, and preferred pricing
            when billing goes live.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/contact"
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-primary to-primary-light text-white font-semibold glow-orange"
            >
              Request pilot access
            </Link>
            <a
              href={siteConfig.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-6 py-3 rounded-xl glass text-white font-semibold flex items-center justify-center gap-2 hover:bg-white/10"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp us
            </a>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
