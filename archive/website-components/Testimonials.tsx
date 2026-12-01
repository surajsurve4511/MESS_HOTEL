"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { Quote, ArrowRight } from "lucide-react";

/** Outcome-focused pillars — replace with real quotes when pilots approve */
const pillars = [
  {
    title: "Stop reconciling mess bills by hand",
    text: "Attendance-linked deductions and subscriber balances mean fewer disputes with hostel admins and parents.",
  },
  {
    title: "Know what to buy before service",
    text: "Weekly menus tied to recipes forecast ingredients — less emergency purchasing and less waste.",
  },
  {
    title: "One view across branches",
    text: "Owners running multiple messes or canteens get roll-up dashboards instead of separate spreadsheets per site.",
  },
];

export default function Testimonials() {
  return (
    <section id="testimonials" className="py-24 relative">
      <div className="max-w-5xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="text-center mb-12"
        >
          <p className="text-primary-light text-sm font-semibold uppercase tracking-[0.15em] mb-3">
            Outcomes
          </p>
          <h2 className="text-3xl md:text-5xl font-black text-white mb-3">
            What operators care about
          </h2>
          <p className="text-gray-500 text-sm max-w-lg mx-auto">
            Real customer stories coming soon from our pilot program. These are the
            problems we built MessMaster Pro to solve.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-6 mb-10">
          {pillars.map((p, i) => (
            <motion.div
              key={p.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="glass rounded-2xl p-6 text-left"
            >
              <Quote className="w-8 h-8 text-primary/40 mb-4" />
              <h3 className="text-white font-bold mb-2">{p.title}</h3>
              <p className="text-gray-400 text-sm leading-relaxed">{p.text}</p>
            </motion.div>
          ))}
        </div>

        <div className="text-center">
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 text-primary-light font-semibold hover:text-white transition-colors"
          >
            Share your story — join the pilot
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
