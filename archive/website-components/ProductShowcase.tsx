"use client";

import { motion } from "framer-motion";
import {
  LayoutDashboard,
  CalendarDays,
  Users,
  Warehouse,
  ChefHat,
  BarChart3,
} from "lucide-react";

const modules = [
  {
    id: "dashboard",
    title: "Command center",
    outcome: "See attendance, alerts, and meal windows at a glance",
    Icon: LayoutDashboard,
    accent: "#E65100",
    preview: (
      <div className="p-4 space-y-3">
        <div className="flex gap-2">
          {["Subscribers", "Today", "Stock", "Tasks"].map((l, i) => (
            <div
              key={l}
              className="flex-1 rounded-lg p-2 border border-white/5"
              style={{ background: `linear-gradient(135deg, ${["#E65100", "#2E7D32", "#F9A825", "#1B2A4A"][i]}18, transparent)` }}
            >
              <div className="h-2 w-10 bg-white/10 rounded mb-2" />
              <div className="h-4 w-8 rounded" style={{ backgroundColor: `${["#E65100", "#2E7D32", "#F9A825", "#1B2A4A"][i]}50` }} />
            </div>
          ))}
        </div>
        <div className="h-24 rounded-lg bg-white/[0.03] border border-white/5 p-3 flex items-end gap-1">
          {[35, 55, 45, 70, 60, 85, 75].map((h, i) => (
            <div
              key={i}
              className="flex-1 rounded-t bg-gradient-to-t from-primary to-primary-light opacity-70"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
      </div>
    ),
  },
  {
    id: "menu",
    title: "Weekly menu planner",
    outcome: "Plan 7 days × 4 meals and publish to subscribers",
    Icon: CalendarDays,
    accent: "#2E7D32",
    preview: (
      <div className="p-4 grid grid-cols-4 gap-1.5">
        {Array.from({ length: 12 }).map((_, i) => (
          <div
            key={i}
            className={`aspect-square rounded-md border border-white/5 ${i % 3 === 0 ? "bg-green-500/20" : "bg-white/[0.03]"}`}
          />
        ))}
      </div>
    ),
  },
  {
    id: "subscribers",
    title: "Subscriber billing",
    outcome: "QR attendance, balance credits, and automated deductions",
    Icon: Users,
    accent: "#1565C0",
    preview: (
      <div className="p-4 space-y-2">
        {["Rahul K.", "Priya S.", "Amit P."].map((name, i) => (
          <div
            key={name}
            className="flex items-center justify-between rounded-lg bg-white/[0.03] border border-white/5 px-3 py-2"
          >
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-blue-500/30 text-[10px] flex items-center justify-center font-bold">
                {name[0]}
              </div>
              <span className="text-xs text-gray-300">{name}</span>
            </div>
            <span className="text-xs text-green-400 font-mono">
              ₹{[1200, 850, 0][i]}
            </span>
          </div>
        ))}
      </div>
    ),
  },
  {
    id: "inventory",
    title: "Recipe & inventory",
    outcome: "Auto-deduct stock when dishes are served",
    Icon: Warehouse,
    accent: "#7B1FA2",
    preview: (
      <div className="p-4 space-y-2">
        {[
          { item: "Rice (kg)", pct: 72 },
          { item: "Dal (kg)", pct: 45 },
          { item: "Oil (L)", pct: 18 },
        ].map(({ item, pct }) => (
          <div key={item}>
            <div className="flex justify-between text-[10px] text-gray-400 mb-1">
              <span>{item}</span>
              <span className={pct < 25 ? "text-red-400" : ""}>{pct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/5">
              <div
                className={`h-full rounded-full ${pct < 25 ? "bg-red-500" : "bg-violet-500"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    ),
  },
  {
    id: "pos",
    title: "POS & kitchen display",
    outcome: "Counter orders synced to KDS in real time",
    Icon: ChefHat,
    accent: "#F57C00",
    preview: (
      <div className="p-4 grid grid-cols-2 gap-2">
        <div className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-2">
          <p className="text-[10px] text-orange-300 font-bold mb-1">NEW</p>
          <p className="text-xs text-white">#1042 · 2 items</p>
        </div>
        <div className="rounded-lg border border-white/5 bg-white/[0.03] p-2">
          <p className="text-[10px] text-gray-500 font-bold mb-1">PREP</p>
          <p className="text-xs text-gray-300">#1041 · 4 items</p>
        </div>
      </div>
    ),
  },
  {
    id: "hq",
    title: "Multi-branch HQ",
    outcome: "Roll up revenue and ops across every location",
    Icon: BarChart3,
    accent: "#1B2A4A",
    preview: (
      <div className="p-4">
        <div className="flex justify-between text-xs text-gray-400 mb-2">
          <span>Branch revenue</span>
          <span className="text-white font-semibold">₹4.2L</span>
        </div>
        <div className="space-y-1.5">
          {[
            { b: "Main Hostel", w: 90 },
            { b: "Block B", w: 65 },
            { b: "Staff Canteen", w: 40 },
          ].map(({ b, w }) => (
            <div key={b} className="flex items-center gap-2">
              <span className="text-[10px] text-gray-500 w-20 truncate">{b}</span>
              <div className="flex-1 h-2 rounded-full bg-white/5">
                <div
                  className="h-full rounded-full bg-accent-light"
                  style={{ width: `${w}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
  },
];

export default function ProductShowcase() {
  return (
    <section id="product" className="py-24 relative">
      <div className="max-w-7xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="text-center mb-14"
        >
          <p className="text-primary-light text-sm font-semibold uppercase tracking-[0.15em] mb-3">
            Platform
          </p>
          <h2 className="text-3xl md:text-5xl font-black text-white mb-4">
            Every module your kitchen runs on
          </h2>
          <p className="text-gray-400 max-w-2xl mx-auto">
            Purpose-built screens — not generic placeholders. Replace screenshots with
            your own captures anytime; the layout is ready for real product imagery.
          </p>
        </motion.div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
          {modules.map((mod, i) => (
            <motion.div
              key={mod.id}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05 }}
              className="feature-card rounded-2xl glass overflow-hidden flex flex-col"
            >
              <div className="bg-[#0d1219] border-b border-white/5 min-h-[140px]">
                {mod.preview}
              </div>
              <div className="p-5 flex-1 flex flex-col">
                <div className="flex items-center gap-2 mb-2">
                  <mod.Icon className="w-4 h-4" style={{ color: mod.accent }} />
                  <h3 className="font-bold text-white">{mod.title}</h3>
                </div>
                <p className="text-sm text-gray-400 leading-relaxed">{mod.outcome}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}
