"use client";

import { motion } from "framer-motion";
import { Zap, Rocket, BarChart3 } from "lucide-react";

const steps = [
  {
    step: "01",
    title: "Sign Up & Configure",
    desc: "Create your organization, add your messes, define meal slots, and import your dish library in minutes.",
    Icon: Zap,
  },
  {
    step: "02",
    title: "Plan & Operate",
    desc: "Design weekly menus, manage inventory, enroll subscribers, and assign tasks — all from one dashboard.",
    Icon: Rocket,
  },
  {
    step: "03",
    title: "Scale & Monitor",
    desc: "Open new branches, track performance from Global HQ, and let automation handle billing and deductions.",
    Icon: BarChart3,
  },
];

export default function HowItWorks() {
  return (
    <section id="how-it-works" className="py-24 relative">
      <div className="max-w-7xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="text-center mb-16"
        >
          <p className="text-primary-light text-sm font-semibold uppercase tracking-[0.15em] mb-3">
            Get Started in Minutes
          </p>
          <h2 className="text-3xl md:text-5xl font-black text-white">
            How It Works
          </h2>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-8 relative">
          {/* Connecting line */}
          <div className="hidden md:block absolute top-16 left-[16.67%] right-[16.67%] h-px">
            <div className="w-full h-full bg-gradient-to-r from-primary/30 via-primary to-primary/30" />
            {/* Animated shimmer on line */}
            <div className="absolute inset-0 shimmer" />
          </div>

          {steps.map((step, i) => (
            <motion.div
              key={step.step}
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.15 }}
              className="text-center relative"
            >
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-primary-light mx-auto mb-6 flex items-center justify-center shadow-lg relative z-10 pulse-glow">
                <step.Icon className="w-7 h-7 text-white" />
              </div>
              <div className="text-xs font-bold text-primary-light mb-2 tracking-widest">
                STEP {step.step}
              </div>
              <h3 className="text-xl font-bold text-white mb-3">
                {step.title}
              </h3>
              <p className="text-gray-400 text-sm leading-relaxed max-w-xs mx-auto">
                {step.desc}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
