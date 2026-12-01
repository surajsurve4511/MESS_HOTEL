/** Public synthetic walkthrough; never bypasses real workspace authentication. Codex, 2026-10-07. */
import type { Metadata } from 'next';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import DemoWalkthrough from '../components/DemoWalkthrough';
import { demoCopy } from '@/lib/demoContent';

export const metadata: Metadata = { title: 'Explore the product demo', description: 'A read-only, sample-data walkthrough of MessMaster, DineMaster and StayServe.' };

/** Render static context around the interactive, network-free demonstration. */
export default function DemoPage() {
  return <><Navbar /><main className="demo-page" id="demo-content">
    <header className="demo-intro"><p className="demo-overline">{demoCopy.eyebrow}</p><h1>{demoCopy.title}</h1><p>{demoCopy.intro}</p></header>
    <DemoWalkthrough />
  </main><Footer /></>;
}
