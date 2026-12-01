import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { siteConfig } from "@/lib/siteConfig";
import { Target, Shield, Zap } from "lucide-react";

export const metadata: Metadata = {
  title: "About Us",
  description: "Building HospitalityOS — software for Indian food-service operators.",
};

const values = [
  {
    Icon: Target,
    title: "Built for India",
    desc: "Fixed-period membership and collection workflows designed for hostel and PG messes. Restaurant and room-service products have separate operating workflows.",
  },
  {
    Icon: Shield,
    title: "Trust by design",
    desc: "Organization-scoped data, approval-based onboarding, and clear policies — because institutional buyers need accountability.",
  },
  {
    Icon: Zap,
    title: "Ship what operators use",
    desc: "Start with memberships, attendance and manual receipts. Review the supported scope with operators before introducing more workflows.",
  },
];

export default function AboutPage() {
  return (
    <>
      <Navbar />
      <main className="min-h-screen pt-28 pb-20">
        <div className="max-w-4xl mx-auto px-6 text-center mb-16">
          <p className="text-primary-light text-sm font-semibold uppercase tracking-[0.15em] mb-3">
            About {siteConfig.company}
          </p>
          <h1 className="text-4xl md:text-5xl font-black text-white mb-6">
            Software that runs the{" "}
            <span className="gradient-text">back of the house</span>
          </h1>
          <p className="text-gray-400 text-lg leading-relaxed max-w-2xl mx-auto">
            We build MessMaster, DineMaster and StayServe under the {siteConfig.company}{" "}
            umbrella — helping mess owners, hostel kitchens, and restaurants replace
            manual ledgers with one operating system.
          </p>
        </div>

        <div className="max-w-5xl mx-auto px-6 grid md:grid-cols-3 gap-6 mb-16">
          {values.map(({ Icon, title, desc }) => (
            <div key={title} className="glass rounded-2xl p-6 text-left">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center mb-4">
                <Icon className="w-5 h-5 text-primary-light" />
              </div>
              <h2 className="text-white font-bold mb-2">{title}</h2>
              <p className="text-gray-400 text-sm leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>

        <div className="max-w-2xl mx-auto px-6 text-center glass rounded-2xl p-8">
          <h2 className="text-xl font-bold text-white mb-3">Our products</h2>
          <p className="text-gray-400 text-sm mb-6">
            MessMaster fixed-period memberships are our first pilot focus.
            DineMaster and StayServe remain previews, not paid-launch releases.
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Link
              href="/"
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-primary to-primary-light text-white font-semibold"
            >
              MessMaster Pro
            </Link>
            <Link
              href="/dine"
              className="px-6 py-3 rounded-xl border border-violet-500/40 text-violet-300 font-semibold hover:bg-violet-500/10 transition-colors"
            >
              DineMaster Pro
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </>
  );
}
