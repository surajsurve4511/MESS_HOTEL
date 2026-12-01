"use client";

import { motion, useInView } from "framer-motion";
import { useRef, useState, useEffect } from "react";
import { Layers, UtensilsCrossed, Shield, Clock } from "lucide-react";

function AnimatedCounter({
  target,
  suffix = "",
  decimals = 0,
}: {
  target: number;
  suffix?: string;
  decimals?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const isInView = useInView(ref, { once: true });
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!isInView) return;
    let start = 0;
    const duration = 2000;
    const increment = target / (duration / 16);
    const timer = setInterval(() => {
      start += increment;
      if (start >= target) {
        setCount(target);
        clearInterval(timer);
      } else {
        setCount(
          decimals > 0
            ? parseFloat(start.toFixed(decimals))
            : Math.floor(start)
        );
      }
    }, 16);
    return () => clearInterval(timer);
  }, [isInView, target, decimals]);

  return (
    <span ref={ref} className="tabular-nums">
      {decimals > 0 ? count.toFixed(decimals) : count.toLocaleString()}
      {suffix}
    </span>
  );
}

/** Platform facts — not inflated customer counts */
const stats = [
  {
    value: 15,
    suffix: "+",
    decimals: 0,
    label: "Integrated modules",
    Icon: Layers,
  },
  {
    value: 4,
    suffix: "",
    decimals: 0,
    label: "Meals per day (menu grid)",
    Icon: UtensilsCrossed,
  },
  {
    value: 1,
    suffix: "",
    decimals: 0,
    label: "Platform, multi-tenant",
    Icon: Shield,
  },
  {
    value: 30,
    suffix: " min",
    decimals: 0,
    label: "Typical setup time",
    Icon: Clock,
  },
];

export default function Stats() {
  return (
    <section className="py-20 relative">
      <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-primary/10 to-primary/5" />

      <div className="max-w-7xl mx-auto px-6 relative">
        <p className="text-center text-gray-500 text-xs uppercase tracking-widest mb-10">
          Platform at a glance
        </p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
          {stats.map((stat, i) => (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.1 }}
              className="text-center"
            >
              <div className="flex justify-center mb-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                  <stat.Icon className="w-5 h-5 text-primary-light" />
                </div>
              </div>
              <div className="text-3xl md:text-5xl font-black gradient-text mb-2">
                <AnimatedCounter
                  target={stat.value}
                  suffix={stat.suffix}
                  decimals={stat.decimals}
                />
              </div>
              <p className="text-gray-400 text-sm font-medium">
                {stat.label}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
