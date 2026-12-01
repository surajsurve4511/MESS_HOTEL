"use client";

import { motion } from "framer-motion";
import {
  GraduationCap,
  Building2,
  Truck,
  Home,
  Building,
  HeartPulse,
} from "lucide-react";

/** Segments we build for — not fake customer logos */
const segments = [
  { name: "Hostel & college mess", Icon: GraduationCap },
  { name: "PG & paying guest kitchens", Icon: Home },
  { name: "Corporate cafeterias", Icon: Building2 },
  { name: "Tiffin & meal delivery", Icon: Truck },
  { name: "Hospital & institutional kitchens", Icon: HeartPulse },
  { name: "Cloud kitchens", Icon: Building },
];

export default function TrustedBy() {
  // Duplicate for seamless marquee
  const doubledLogos = [...segments, ...segments];

  return (
    <section className="py-14 border-y border-white/5 overflow-hidden">
      <motion.p
        initial={{ opacity: 0 }}
        whileInView={{ opacity: 1 }}
        viewport={{ once: true }}
        className="text-center text-xs uppercase tracking-[0.2em] text-gray-500 mb-8 font-medium"
      >
        Built for these food-service segments in India
      </motion.p>

      {/* Marquee container */}
      <div className="relative">
        {/* Fade edges */}
        <div className="absolute left-0 top-0 bottom-0 w-24 bg-gradient-to-r from-[#0a0f1a] to-transparent z-10" />
        <div className="absolute right-0 top-0 bottom-0 w-24 bg-gradient-to-l from-[#0a0f1a] to-transparent z-10" />

        <div className="flex animate-marquee w-max">
          {doubledLogos.map(({ name, Icon }, i) => (
            <div
              key={`${name}-${i}`}
              className="flex items-center gap-2.5 px-6 py-2.5 mx-3 rounded-full glass hover:bg-white/5 transition-colors cursor-default shrink-0"
            >
              <Icon className="w-4 h-4 text-primary-light/60" />
              <span className="text-gray-400 text-sm font-semibold tracking-wide whitespace-nowrap">
                {name}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
