/** Real outbound contact links only; this static site never pretends to send a lead. */
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { siteConfig } from '@/lib/siteConfig';

export default function ContactPage() {
  const available = siteConfig.supportEmail || siteConfig.calcomUrl || siteConfig.telegramUrl;
  return <><Navbar /><main className="min-h-screen pt-32 pb-24 max-w-4xl mx-auto px-6">
    <p className="text-primary-light mb-4">HospitalityOS · guided demonstrations</p>
    <h1 className="text-4xl md:text-5xl font-black text-white mb-6">Let’s walk through your working day.</h1>
    <p className="text-lg text-gray-400 mb-10">Tell us which product you want to see, your location count, approximate member or order volume, and the biggest problem you want to solve. Do not send customer records, passwords or payment credentials.</p>
    <section className="glass-strong rounded-2xl p-8" aria-label="Demo contact options">
      <h2 className="text-2xl font-bold text-white mb-5">Arrange a demo</h2>
      {available ? <div className="flex flex-col items-start gap-5">
        {siteConfig.supportEmail && <a className="text-primary-light underline" href={`mailto:${encodeURIComponent(siteConfig.supportEmail)}?subject=HospitalityOS%20demo%20enquiry`}>Email {siteConfig.supportEmail}</a>}
        {siteConfig.calcomUrl && <a className="text-primary-light underline" href={siteConfig.calcomUrl} rel="noopener noreferrer" target="_blank">Open demo booking calendar (new tab)</a>}
        {siteConfig.telegramUrl && <a className="text-primary-light underline" href={siteConfig.telegramUrl} rel="noopener noreferrer" target="_blank">Open Telegram enquiry (new tab)</a>}
        <p className="text-gray-400">These links open your email app or an external service. Nothing is sent or booked until you complete that step there.</p>
      </div> : <p className="text-gray-300" role="status">Online enquiries are not configured yet. Please arrange the demonstration directly with the person who shared this website. This page has not collected or sent a message.</p>}
    </section>
    <section className="mt-10 text-gray-400">
      <h2 className="text-xl font-semibold text-white mb-4">What we will cover</h2>
      <ol className="list-decimal pl-6 space-y-3">
        <li>Your operating workflow and current manual work.</li>
        <li>The supported product screens using clearly labelled sample records.</li>
        <li>Known gaps, acceptance checks and the scope to agree before a paid pilot.</li>
      </ol>
    </section>
  </main><Footer /></>;
}
