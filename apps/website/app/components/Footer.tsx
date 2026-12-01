import Link from "next/link";
import Image from "next/image";
import { siteConfig } from "@/lib/siteConfig";

export default function Footer() {
  const year = new Date().getFullYear();

  const footerLinks = {
    Product: [
      { label: "Explore sample demo", href: "/demo" },
      { label: "MessMaster Pro", href: "/" },
      { label: "DineMaster Pro", href: "/dine" },
      { label: "StayServe preview", href: "/stay" },
      { label: "Features", href: "/features" },
      { label: "Pricing", href: "/pricing" },
    ],
    Company: [
      { label: "About", href: "/about" },
      { label: "Contact", href: "/contact" },
      { label: "Security", href: "/security" },
    ],
    Legal: [
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Terms of Service", href: "/terms" },
      { label: "Cookie Policy", href: "/cookies" },
      { label: "Refund Policy", href: "/refund" },
    ],
  };

  return (
    <footer className="border-t border-white/5 bg-[#060a12]">
      <div className="max-w-7xl mx-auto px-6 py-16">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-10 mb-12">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="flex items-center gap-2.5 mb-4">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-primary-light flex items-center justify-center text-white">
                <Image src="/brand/hospitalityos-mark.webp" alt="" width={28} height={28} className="rounded bg-white" />
              </div>
              <span className="text-lg font-bold text-white">
                {siteConfig.company}
              </span>
            </Link>
            <p className="text-gray-500 text-sm leading-relaxed mb-4">
              MessMaster fixed-period pilot. DineMaster and StayServe previews.
            </p>
            {siteConfig.supportEmail && <a
              href={`mailto:${siteConfig.supportEmail}`}
              className="text-sm text-gray-400 hover:text-primary-light"
            >
              {siteConfig.supportEmail}
            </a>}
          </div>

          {Object.entries(footerLinks).map(([title, links]) => (
            <div key={title}>
              <h4 className="text-white font-semibold text-sm mb-4">{title}</h4>
              <ul className="space-y-2.5">
                {links.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-gray-500 text-sm hover:text-gray-300 transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="border-t border-white/5 pt-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <p className="text-gray-600 text-sm">
            © {year} {siteConfig.legalName}. All rights reserved.
          </p>
          <p className="text-gray-600 text-sm">Made in India</p>
        </div>
      </div>
    </footer>
  );
}
