"use client";

import { motion } from "framer-motion";
import {
  CalendarDays,
  Package,
  CreditCard,
  Users,
  HardHat,
  Globe,
} from "lucide-react";

const features = [
  {
    Icon: CalendarDays,
    title: "Menu Planner",
    desc: "7-day × 4-meal weekly menu grid. Drag, schedule, and publish menus with per-slot portion counts.",
    color: "#E65100",
  },
  {
    Icon: Package,
    title: "Smart Inventory",
    desc: "Central & mess-level stock tracking with auto-deduction via the Recipe Engine. Reorder alerts built-in.",
    color: "#2E7D32",
  },
  {
    Icon: CreditCard,
    title: "POS & QR Orders",
    desc: "Walk-in POS with real-time KDS. Customers scan QR to browse the menu and order directly from their phone.",
    color: "#F57C00",
  },
  {
    Icon: Users,
    title: "Subscriber Billing",
    desc: "Flexible plans — monthly or per-meal pricing. Automated invoice generation from attendance records.",
    color: "#1565C0",
  },
  {
    Icon: HardHat,
    title: "Workforce Management",
    desc: "Worker shifts, punch-in/out, attendance, salary calculation, and performance credits — all automated.",
    color: "#7B1FA2",
  },
  {
    Icon: Globe,
    title: "Global HQ View",
    desc: "Multi-branch oversight. Monitor revenue, attendance, and inventory across all your messes in real-time.",
    color: "#C62828",
  },
];

export default function Features() {
  return (
    <section id="features" className="py-24 relative">
      <div className="absolute top-0 left-0 w-full h-px bg-gradient-to-r from-transparent via-primary/20 to-transparent" />

      <div className="max-w-7xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="text-center mb-16"
        >
          <p className="text-primary-light text-sm font-semibold uppercase tracking-[0.15em] mb-3">
            Everything You Need
          </p>
          <h2 className="text-3xl md:text-5xl font-black text-white mb-4">
            One Platform, Complete Control
          </h2>
          <p className="text-gray-400 text-lg max-w-2xl mx-auto">
            From kitchen to accounting, MessMaster Pro manages every aspect of
            your food service operation.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((feature, i) => (
            <motion.div
              key={feature.title}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="feature-card glass rounded-2xl p-7 group cursor-default"
            >
              <div
                className="w-12 h-12 rounded-xl flex items-center justify-center mb-5 transition-transform group-hover:scale-110"
                style={{ background: `${feature.color}15` }}
              >
                <feature.Icon
                  className="w-6 h-6"
                  style={{ color: feature.color }}
                />
              </div>
              <h3 className="text-lg font-bold text-white mb-2 group-hover:text-primary-light transition-colors">
                {feature.title}
              </h3>
              <p className="text-gray-400 text-sm leading-relaxed">
                {feature.desc}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
