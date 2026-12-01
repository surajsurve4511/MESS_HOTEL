"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, ChevronDown } from "lucide-react";
import { messBrand, dineBrand } from "@/lib/siteConfig";

type BrandId = "mess" | "dine";

interface NavbarProps {
  brand?: BrandId;
}

export default function Navbar({ brand = "mess" }: NavbarProps) {
  const pathname = usePathname();
  return <Navigation key={pathname} brand={brand} pathname={pathname} />;
}

function Navigation({ brand, pathname }: { brand: BrandId; pathname: string }) {
  const [scrolled, setScrolled] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [productsOpen, setProductsOpen] = useState(false);
  const isDine = brand === "dine";
  const b = isDine ? dineBrand : messBrand;
  const homeHref = isDine ? "/dine" : "/";

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navLinks = [
    { label: "Explore demo", href: "/demo" },
    {
      label: "Features",
      href: isDine ? "/dine#features" : "/features",
    },
    {
      label: "Platform",
      href: "/#products",
    },
    {
      label: "Pricing",
      href: isDine ? "/pricing" : pathname === "/" ? "#pricing" : "/pricing",
    },
  ];

  const accentClass = isDine ? "text-violet-400" : "text-primary-light";
  const gradientBtn = isDine
    ? "bg-gradient-to-r from-violet-600 to-violet-400"
    : "bg-gradient-to-r from-primary to-primary-light";

  return (
    <nav
      id="main-nav"
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled ? "glass-strong py-3 shadow-2xl" : "bg-transparent py-5"
      }`}
    >
      <div className="max-w-7xl mx-auto px-6 flex items-center justify-between">
        <Link href={homeHref} className="flex items-center gap-2.5 group">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center text-white shadow-lg group-hover:scale-105 transition-transform ${
              isDine
                ? "bg-gradient-to-br from-violet-600 to-violet-400"
                : "bg-gradient-to-br from-primary to-primary-light"
            }`}
          >
            <Image src="/brand/hospitalityos-mark.webp" alt="" width={32} height={32} className="rounded bg-white" />
          </div>
          <span className="text-xl font-bold text-white tracking-tight">
            {isDine ? b.name : "HospitalityOS"}{" "}
            {isDine && <span className={accentClass}>{b.suffix}</span>}
          </span>
        </Link>

        <div className="hidden xl:flex items-center gap-6">
          <div
            className="relative"
            onMouseEnter={() => setProductsOpen(true)}
            onMouseLeave={() => setProductsOpen(false)}
          >
            <button
              type="button"
              onClick={() => setProductsOpen(!productsOpen)}
              aria-expanded={productsOpen}
              aria-controls="product-navigation"
              className="flex items-center gap-1 text-sm text-gray-300 hover:text-white font-medium"
            >
              Products <ChevronDown className="w-4 h-4" />
            </button>
            <AnimatePresence>
              {productsOpen && (
                <motion.div
                  id="product-navigation"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  className="absolute top-full left-0 mt-2 w-56 glass-strong rounded-xl p-2 shadow-xl"
                >
                  <Link href="/stay" className="block px-3 py-2.5 rounded-lg text-sm text-gray-300 hover:bg-white/5 hover:text-white">StayServe · Room-service preview</Link>
                  <Link
                    href="/"
                    className="block px-3 py-2.5 rounded-lg text-sm text-gray-300 hover:bg-white/5 hover:text-white"
                  >
                    MessMaster Pro
                    <span className="block text-xs text-gray-500">Hostel & mess</span>
                  </Link>
                  <Link
                    href="/dine"
                    className="block px-3 py-2.5 rounded-lg text-sm text-gray-300 hover:bg-white/5 hover:text-white"
                  >
                    DineMaster Pro
                    <span className="block text-xs text-gray-500">Restaurant & F&B</span>
                  </Link>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
          {navLinks.map((link) => (
            <Link
              key={link.label}
              href={link.href}
              className="text-sm text-gray-300 hover:text-white transition-colors font-medium"
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/about"
            className="text-sm text-gray-300 hover:text-white transition-colors font-medium"
          >
            About
          </Link>
        </div>

        <div className="hidden xl:flex items-center gap-3">
          <a
            href={b.appLogin}
            className="text-sm text-gray-300 hover:text-white font-medium px-4 py-2"
          >
            Sign In
          </a>
          <Link
            href="/contact"
            className={`text-sm font-semibold px-5 py-2.5 rounded-xl text-white hover:brightness-110 transition-all ${gradientBtn}`}
          >
            Book a Demo
          </Link>
        </div>

        <button
          className="xl:hidden text-white p-2"
          aria-expanded={mobileOpen}
          aria-controls="mobile-navigation"
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle menu"
        >
          {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
        </button>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="xl:hidden overflow-hidden"
            id="mobile-navigation"
          >
            <div className="glass-strong mt-2 mx-4 rounded-2xl p-6 space-y-4">
              <Link href="/" className="block text-gray-300 hover:text-white">
                MessMaster Pro
              </Link>
              <Link href="/dine" className="block text-gray-300 hover:text-white">
                DineMaster Pro
              </Link>
              <Link href="/stay" className="block text-gray-300 hover:text-white">StayServe · Preview</Link>
              {navLinks.map((link) => (
                <Link
                  key={link.label}
                  href={link.href}
                  className="block text-gray-300 hover:text-white font-medium"
                >
                  {link.label}
                </Link>
              ))}
              <a href={b.appLogin} className="block text-gray-300">
                Sign In
              </a>
              <Link
                href="/contact"
                className={`block text-center font-semibold px-5 py-3 rounded-xl text-white ${gradientBtn}`}
              >
                Book a Demo
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
}
