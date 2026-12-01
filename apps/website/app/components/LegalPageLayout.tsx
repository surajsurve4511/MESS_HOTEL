import Link from "next/link";
import Navbar from "./Navbar";
import Footer from "./Footer";

interface LegalPageLayoutProps {
  title: string;
  updated: string;
  children: React.ReactNode;
}

export default function LegalPageLayout({
  title,
  updated,
  children,
}: LegalPageLayoutProps) {
  return (
    <>
      <Navbar />
      <main className="min-h-screen pt-28 pb-20">
        <article className="max-w-3xl mx-auto px-6">
          <Link
            href="/"
            className="text-sm text-gray-500 hover:text-primary-light transition-colors mb-8 inline-block"
          >
            ← Back to home
          </Link>
          <h1 className="text-3xl md:text-4xl font-black text-white mb-2">
            {title}
          </h1>
          <p className="text-gray-500 text-sm mb-10">Last updated: {updated}</p>
          <div className="legal-prose space-y-6 text-gray-300 text-[0.9375rem] leading-relaxed">
            {children}
          </div>
        </article>
      </main>
      <Footer />
    </>
  );
}
