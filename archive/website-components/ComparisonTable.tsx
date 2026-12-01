"use client";

import { motion } from "framer-motion";
import { Check, X } from "lucide-react";

type CellValue = boolean | "partial";

const rows: { feature: string; sheets: CellValue; us: CellValue }[] = [
  { feature: "Subscriber attendance & billing", sheets: false, us: true },
  { feature: "Weekly menu → ingredient forecast", sheets: false, us: true },
  { feature: "Recipe-level inventory deduction", sheets: false, us: true },
  { feature: "POS + kitchen display", sheets: false, us: true },
  { feature: "Multi-branch rollup", sheets: false, us: true },
  { feature: "Real-time alerts (low stock, tasks)", sheets: false, us: true },
  { feature: "Role-based staff access", sheets: "partial", us: true },
  { feature: "Audit trail of changes", sheets: false, us: true },
];

function Cell({ value }: { value: CellValue }) {
  if (value === true)
    return <Check className="w-5 h-5 text-green-400 mx-auto" />;
  if (value === "partial")
    return <span className="text-xs text-yellow-500/90 font-medium">Manual</span>;
  return <X className="w-5 h-5 text-gray-600 mx-auto" />;
}

export default function ComparisonTable() {
  return (
    <section className="py-24 border-y border-white/5">
      <div className="max-w-4xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          className="text-center mb-12"
        >
          <h2 className="text-3xl md:text-4xl font-black text-white mb-3">
            Spreadsheets vs MessMaster Pro
          </h2>
          <p className="text-gray-400">
            Most operators start with Excel. Here&apos;s what changes when you switch.
          </p>
        </motion.div>

        <div className="glass rounded-2xl overflow-hidden">
          <div className="grid grid-cols-3 gap-4 px-6 py-4 border-b border-white/5 bg-white/[0.02] text-sm font-semibold">
            <span className="text-gray-400">Capability</span>
            <span className="text-center text-gray-400">Spreadsheets</span>
            <span className="text-center text-primary-light">MessMaster Pro</span>
          </div>
          {rows.map((row, i) => (
            <div
              key={row.feature}
              className={`grid grid-cols-3 gap-4 px-6 py-4 items-center text-sm ${
                i < rows.length - 1 ? "border-b border-white/5" : ""
              }`}
            >
              <span className="text-gray-200">{row.feature}</span>
              <Cell value={row.sheets} />
              <Cell value={row.us} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
