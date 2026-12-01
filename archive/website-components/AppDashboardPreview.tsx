"use client";

import { motion } from "framer-motion";

/**
 * High-fidelity preview matching MessMaster Pro dashboard UI (light theme).
 * Replace with /public/screenshots/dashboard.png when you capture a real screenshot.
 */
export default function AppDashboardPreview() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 40 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.9, delay: 0.4 }}
      className="relative max-w-5xl mx-auto w-full"
    >
      <div className="rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-[#f5f6f8]">
        <div className="flex items-center gap-2 px-4 py-2.5 bg-white border-b border-gray-200">
          <div className="flex gap-1.5">
            <div className="w-3 h-3 rounded-full bg-red-400" />
            <div className="w-3 h-3 rounded-full bg-amber-400" />
            <div className="w-3 h-3 rounded-full bg-green-500" />
          </div>
          <div className="flex-1 text-center">
            <span className="text-[11px] text-gray-400 font-mono">
              app.messmaster.pro/dashboard
            </span>
          </div>
        </div>

        <div className="flex min-h-[320px]">
          <aside className="w-14 md:w-48 bg-[#1a1d24] p-3 hidden sm:block shrink-0">
            <div className="flex items-center gap-2 mb-6">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#E65100] to-[#FF6D00]" />
              <span className="text-white font-bold text-sm hidden md:inline">
                MessMaster
              </span>
            </div>
            {["Dashboard", "Menu", "Subscribers", "POS", "Inventory"].map(
              (item, i) => (
                <div
                  key={item}
                  className={`text-xs py-2 px-2 rounded-lg mb-1 hidden md:block ${
                    i === 0
                      ? "bg-orange-500/20 text-orange-300 font-semibold"
                      : "text-gray-500"
                  }`}
                >
                  {item}
                </div>
              )
            )}
          </aside>

          <div className="flex-1 p-4 md:p-6 bg-[#f0f1f4]">
            <p className="text-xs text-gray-500 mb-1">☀️ Good Morning</p>
            <h3 className="text-lg font-bold text-gray-900 mb-4">
              Hostel Block A — Dashboard
            </h3>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
              {[
                { label: "Subscribers", val: "248", color: "#E65100", sub: "12 new" },
                { label: "Attendance", val: "186/210", color: "#1565C0", sub: "Today lunch" },
                { label: "Revenue", val: "₹4.2L", color: "#2E7D32", sub: "This month" },
                { label: "Dues", val: "₹18K", color: "#C62828", sub: "3 unpaid" },
              ].map((s) => (
                <div
                  key={s.label}
                  className="rounded-xl p-3 bg-white border border-gray-100 shadow-sm"
                >
                  <p className="text-[10px] text-gray-500 font-medium">{s.label}</p>
                  <p
                    className="text-xl font-black mt-1"
                    style={{ color: s.color }}
                  >
                    {s.val}
                  </p>
                  <p className="text-[10px] text-gray-400 mt-0.5">{s.sub}</p>
                </div>
              ))}
            </div>

            <div className="grid lg:grid-cols-3 gap-3">
              <div className="lg:col-span-2 rounded-xl bg-white border border-gray-100 p-4 shadow-sm">
                <p className="text-xs font-semibold text-gray-600 mb-3">
                  Weekly attendance
                </p>
                <div className="flex items-end gap-1.5 h-20">
                  {[45, 62, 58, 71, 68, 80, 75].map((h, i) => (
                    <div
                      key={i}
                      className="flex-1 rounded-t"
                      style={{
                        height: `${h}%`,
                        background: "linear-gradient(to top, #E65100, #FF9800)",
                      }}
                    />
                  ))}
                </div>
              </div>
              <div className="rounded-xl bg-white border border-gray-100 p-4 shadow-sm">
                <p className="text-xs font-semibold text-gray-600 mb-2">
                  Low stock
                </p>
                {["Rice", "Dal", "Oil"].map((x, i) => (
                  <div key={x} className="flex justify-between text-[11px] py-1.5 border-b border-gray-50 last:border-0">
                    <span className="text-gray-600">{x}</span>
                    <span className={i === 2 ? "text-red-600 font-semibold" : "text-gray-400"}>
                      {i === 2 ? "Critical" : "OK"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 w-2/3 h-24 bg-primary/20 rounded-full blur-[60px] pointer-events-none" />
    </motion.div>
  );
}
