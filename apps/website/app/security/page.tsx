import type { Metadata } from "next";
import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import { Lock, Server, Users, FileCheck } from "lucide-react";
import { siteConfig } from "@/lib/siteConfig";

export const metadata: Metadata = {
  title: "Security",
  description: "How we protect your business data on MessMaster Pro.",
};

const items = [
  {
    Icon: Lock,
    title: "Encryption in transit",
    desc: "Production deployment requires HTTPS and secure authentication redirects. Local development is not a hosted production service.",
  },
  {
    Icon: Server,
    title: "Tenant isolation",
    desc: "Tenant and location checks protect supported workflows. Full API, realtime and role-isolation acceptance remains a release requirement, not a certification claimed by this page.",
  },
  {
    Icon: Users,
    title: "Access controls",
    desc: "Role-based permissions for owners, managers, and floor staff (enforcement expanding with RBAC rollout).",
  },
  {
    Icon: FileCheck,
    title: "Approval onboarding",
    desc: "Verified Supabase accounts and platform-admin business approval are separate steps. There are no shared demo passwords.",
  },
];

export default function SecurityPage() {
  return (
    <>
      <Navbar />
      <main className="min-h-screen pt-28 pb-20">
        <div className="max-w-4xl mx-auto px-6 text-center mb-14">
          <h1 className="text-4xl font-black text-white mb-4">Security & trust</h1>
          <p className="text-gray-400">
            What we implement today — and what we&apos;re hardening for enterprise
            customers.
          </p>
        </div>
        <div className="max-w-4xl mx-auto px-6 grid sm:grid-cols-2 gap-6 mb-12">
          {items.map(({ Icon, title, desc }) => (
            <div key={title} className="glass rounded-2xl p-6 text-left">
              <Icon className="w-6 h-6 text-primary-light mb-3" />
              <h2 className="text-white font-bold mb-2">{title}</h2>
              <p className="text-gray-400 text-sm leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
        <p className="text-center text-gray-500 text-sm max-w-xl mx-auto px-6">
          Security questionnaire or DPA request? Email{" "}
          <a
            href={`mailto:${siteConfig.supportEmail}`}
            className="text-primary-light hover:underline"
          >
            {siteConfig.supportEmail}
          </a>
          .
        </p>
      </main>
      <Footer />
    </>
  );
}
