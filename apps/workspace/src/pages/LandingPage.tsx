import React, { useEffect, useState } from 'react';
import MarketingRedirect from '@/components/MarketingRedirect';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { 
    ChefHat, Utensils, UtensilsCrossed, BarChart3, Smartphone, MonitorPlay, ArrowRight, Check
} from 'lucide-react';

const features = [
    {
        title: 'Subscriber Management',
        desc: 'Track active subscriptions, daily meal deductions, and balance credits automatically without any manual ledgers.',
        icon: Smartphone,
        color: 'from-blue-500/20 to-cyan-400/20 text-cyan-400 border-cyan-500/30'
    },
    {
        title: 'QR Attendance',
        desc: 'Scan subscriber ID cards to mark attendance instantly and deduct meals on the spot.',
        icon: MonitorPlay,
        color: 'from-orange-500/20 to-red-500/20 text-orange-400 border-orange-500/30'
    },
    {
        title: 'Menu Planning',
        desc: 'Plan weekly menus in advance and predict exact ingredient requirements based on active subscriptions.',
        icon: Utensils,
        color: 'from-green-500/20 to-emerald-400/20 text-emerald-400 border-emerald-500/30'
    },
    {
        title: 'Cost Control',
        desc: 'Track raw material purchases, wages, and calculate per-plate cost accurately to maximize margins.',
        icon: BarChart3,
        color: 'from-purple-500/20 to-pink-500/20 text-pink-400 border-pink-500/30'
    }
];

export default function LandingPage() {
    const navigate = useNavigate();
    const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });
    
    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            setMousePosition({ x: e.clientX, y: e.clientY });
        };
        window.addEventListener('mousemove', handleMouseMove);
        return () => window.removeEventListener('mousemove', handleMouseMove);
    }, []);

    // Animation variants
    const fadeUp = {
        hidden: { opacity: 0, y: 30 },
        visible: { opacity: 1, y: 0, transition: { duration: 0.6, ease: 'easeOut' as const } }
    };

    const staggerContainer = {
        hidden: { opacity: 0 },
        visible: {
            opacity: 1,
            transition: { staggerChildren: 0.1 }
        }
    };

    const marketingUrl = import.meta.env.VITE_MARKETING_URL?.replace(/\/$/, '');

    return (
        <div className="relative min-h-screen bg-zinc-950 text-zinc-50 font-sans selection:bg-orange-500/30 flex flex-col overflow-x-hidden">
            <MarketingRedirect />
            {/* Topographic / Grid Background */}
            <div className="absolute inset-0 z-0 opacity-20 pointer-events-none" style={{
                backgroundImage: 'radial-gradient(circle at center, #ffffff 1px, transparent 1px)',
                backgroundSize: '40px 40px',
                maskImage: 'linear-gradient(to bottom, black 40%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(to bottom, black 40%, transparent 100%)'
            }} />

            {/* Reactive Glow */}
            <div 
                className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-300"
                style={{
                    background: `radial-gradient(800px circle at ${mousePosition.x}px ${mousePosition.y}px, rgba(234, 88, 12, 0.08), transparent 40%)`
                }}
            />

            {/* Navbar */}
            <motion.nav 
                initial={{ y: -20, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.5 }}
                className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-6 lg:px-12 py-4 backdrop-blur-xl border-b border-white/5 bg-zinc-950/50"
            >
                <div className="flex items-center gap-2 text-2xl font-black tracking-tight">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-orange-500 to-red-600 flex items-center justify-center shadow-lg shadow-orange-500/20">
                        <ChefHat className="text-white w-5 h-5" />
                    </div>
                    <span>MESS<span className="text-orange-500">MASTER</span></span>
                </div>
                <div className="flex gap-4 items-center">
                    <button onClick={() => navigate('/login')} className="text-sm font-medium text-zinc-400 hover:text-white transition-colors px-4 py-2">
                        Sign In
                    </button>
                    <button 
                        onClick={() => navigate('/register')}
                        className="px-5 py-2.5 text-sm font-bold bg-white text-zinc-900 rounded-lg hover:bg-zinc-200 transition-all flex items-center gap-2"
                    >
                        Start Free Trial <ArrowRight className="w-4 h-4" />
                    </button>
                </div>
            </motion.nav>

            {/* Main Content Container - Using flex-col for robust stacking */}
            <main className="relative z-10 flex flex-col w-full">
                
                {/* Hero Section */}
                <section className="flex flex-col items-center justify-center min-h-[90vh] px-4 pt-32 pb-20 text-center relative">
                    {/* Floating ambient orbs */}
                    <motion.div 
                        animate={{ y: [-20, 20, -20], scale: [1, 1.05, 1] }} 
                        transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute top-1/4 left-1/4 w-96 h-96 bg-orange-600/10 rounded-full blur-[100px] pointer-events-none" 
                    />
                    <motion.div 
                        animate={{ y: [20, -20, 20], scale: [1, 1.1, 1] }} 
                        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
                        className="absolute bottom-1/4 right-1/4 w-[30rem] h-[30rem] bg-red-600/10 rounded-full blur-[120px] pointer-events-none" 
                    />

                    <div className="relative z-10 max-w-4xl mx-auto text-center px-4 sm:px-6 lg:px-8">
                      <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.5 }}
                      >
                        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-orange-500/10 border border-orange-500/20 text-orange-400 font-medium mb-8">
                          <UtensilsCrossed size={16} />
                          <span>The Operating System for Modern Messes & Hostels</span>
                        </div>
                        <h1 className="text-5xl md:text-7xl font-black text-white tracking-tight mb-8 leading-[1.1]">
                          Scale Your Mess. <br />
                          <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-red-600">
                            Manage Subscribers Effortlessly.
                          </span>
                        </h1>
                        <p className="text-xl text-zinc-400 mb-12 max-w-2xl mx-auto leading-relaxed">
                          Stop chasing paper attendance logs and manual billing. MessMaster automates your subscriptions, menu planning, and inventory so you can focus on cooking great food for your hostel.
                        </p>

                        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                            <button 
                                onClick={() => navigate('/register')}
                                className="px-8 py-4 bg-zinc-50 hover:bg-zinc-200 text-zinc-950 font-bold rounded-xl text-lg flex items-center gap-2 transition-all shadow-[0_0_30px_rgba(255,255,255,0.1)]"
                            >
                                Open Your Kitchen <ArrowRight className="w-5 h-5" />
                            </button>
                            <button 
                                type="button"
                                onClick={() => marketingUrl ? window.open(`${marketingUrl}/contact`, '_blank') : navigate('/login')}
                                className="px-8 py-4 bg-zinc-900 border border-zinc-800 hover:bg-zinc-800 hover:border-zinc-700 text-white font-bold rounded-xl text-lg transition-all"
                            >
                                {marketingUrl ? 'Book a Demo' : 'View Demo'}
                            </button>
                        </div>
                      </motion.div>
                    </div>
                </section>

                {/* Features Showcase */}
                <section className="flex flex-col items-center py-32 px-4 bg-zinc-900/30 border-t border-zinc-800/50 relative">
                    <div className="max-w-6xl w-full flex flex-col gap-16">
                        <div className="flex flex-col items-center text-center gap-4">
                            <h2 className="text-3xl md:text-5xl font-black tracking-tight">
                                Built for the <span className="text-transparent bg-clip-text bg-gradient-to-r from-orange-400 to-red-500">Heat</span>
                            </h2>
                            <p className="text-lg text-zinc-400 max-w-xl">Everything you need to run a high-volume hostel mess seamlessly without the enterprise price tag.</p>
                        </div>

                        <motion.div 
                            initial="hidden"
                            whileInView="visible"
                            viewport={{ once: true, margin: "-100px" }}
                            variants={staggerContainer}
                            className="grid grid-cols-1 md:grid-cols-2 gap-6"
                        >
                            {features.map((feature, i) => {
                                const Icon = feature.icon;
                                return (
                                    <motion.div
                                        key={i}
                                        variants={fadeUp}
                                        className="flex flex-col p-8 rounded-3xl bg-zinc-900/50 border border-zinc-800 hover:bg-zinc-800/50 hover:border-zinc-700 transition-all gap-6 relative overflow-hidden group"
                                    >
                                        <div className={`absolute top-0 right-0 w-32 h-32 bg-gradient-to-br ${feature.color.split(' ')[0]} rounded-full opacity-0 group-hover:opacity-100 blur-[50px] transition-opacity duration-700 pointer-events-none`} />
                                        
                                        <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${feature.color} border flex items-center justify-center shadow-lg`}>
                                            <Icon className="w-7 h-7" />
                                        </div>
                                        <div className="flex flex-col gap-2 relative z-10">
                                            <h3 className="text-2xl font-bold text-zinc-100 tracking-tight">{feature.title}</h3>
                                            <p className="text-zinc-400 leading-relaxed">{feature.desc}</p>
                                        </div>
                                    </motion.div>
                                );
                            })}
                        </motion.div>
                    </div>
                </section>

                {/* Pricing Section */}
                <section className="flex flex-col items-center py-32 px-4 relative">
                    <div className="max-w-6xl w-full flex flex-col gap-16">
                        <div className="flex flex-col items-center text-center gap-4">
                            <h2 className="text-3xl md:text-5xl font-black tracking-tight">Simple, Transparent Pricing</h2>
                            <p className="text-lg text-zinc-400 max-w-xl">No hidden fees. Scale your software automatically as you scale your business.</p>
                        </div>
                        
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
                            {/* Starter */}
                            <div className="flex flex-col p-8 rounded-3xl bg-zinc-900/50 border border-zinc-800 gap-8 h-full">
                                <div className="flex flex-col gap-2">
                                    <h3 className="text-2xl font-bold text-zinc-100">Starter</h3>
                                    <p className="text-sm text-zinc-400">For small cafes & pop-ups.</p>
                                </div>
                                <div className="flex items-end gap-1">
                                    <span className="text-5xl font-black text-white">$29</span>
                                    <span className="text-zinc-500 font-medium mb-1">/mo</span>
                                </div>
                                <div className="flex flex-col gap-4 flex-grow">
                                    {['QR Digital Menu', 'Basic POS', 'Order Tracking', 'Email Support'].map((f, i) => (
                                        <div key={i} className="flex items-center gap-3 text-sm text-zinc-300">
                                            <Check className="w-5 h-5 text-zinc-500 shrink-0" />
                                            <span>{f}</span>
                                        </div>
                                    ))}
                                </div>
                                <button className="w-full py-4 rounded-xl font-bold bg-zinc-800 text-white hover:bg-zinc-700 transition-colors mt-auto">
                                    Start Free Trial
                                </button>
                            </div>

                            {/* Pro (Highlighted) */}
                            <div className="flex flex-col p-8 rounded-3xl bg-zinc-900 border border-orange-500/30 gap-8 relative h-full md:-translate-y-4 shadow-[0_20px_40px_rgba(234,88,12,0.1)]">
                                <div className="absolute top-0 right-6 -translate-y-1/2 bg-orange-500 text-white text-[10px] font-black tracking-wider px-3 py-1 rounded-full uppercase">
                                    Most Popular
                                </div>
                                <div className="absolute inset-0 bg-gradient-to-b from-orange-500/5 to-transparent rounded-3xl pointer-events-none" />
                                
                                <div className="flex flex-col gap-2 relative z-10">
                                    <h3 className="text-2xl font-bold text-orange-400">Pro</h3>
                                    <p className="text-sm text-zinc-400">For high-volume restaurants.</p>
                                </div>
                                <div className="flex items-end gap-1 relative z-10">
                                    <span className="text-5xl font-black text-white">$99</span>
                                    <span className="text-zinc-500 font-medium mb-1">/mo</span>
                                </div>
                                <div className="flex flex-col gap-4 flex-grow relative z-10">
                                    {['Live KDS System', 'Smart ETA Algorithms', 'Recipe-Level Costing', 'Role-Based Access (RBAC)', 'Real-time Analytics'].map((f, i) => (
                                        <div key={i} className="flex items-center gap-3 text-sm text-zinc-100">
                                            <Check className="w-5 h-5 text-orange-500 shrink-0" />
                                            <span>{f}</span>
                                        </div>
                                    ))}
                                </div>
                                <button 
                                    onClick={() => navigate('/register?plan=pro')} 
                                    className="relative z-10 w-full py-4 rounded-xl font-bold bg-gradient-to-r from-orange-500 to-red-500 text-white hover:opacity-90 transition-opacity mt-auto"
                                >
                                    Go Pro
                                </button>
                            </div>

                            {/* Enterprise */}
                            <div className="flex flex-col p-8 rounded-3xl bg-zinc-900/50 border border-zinc-800 gap-8 h-full">
                                <div className="flex flex-col gap-2">
                                    <h3 className="text-2xl font-bold text-zinc-100">Enterprise</h3>
                                    <p className="text-sm text-zinc-400">Multi-location chains & hotels.</p>
                                </div>
                                <div className="flex items-end gap-1">
                                    <span className="text-5xl font-black text-white">Custom</span>
                                </div>
                                <div className="flex flex-col gap-4 flex-grow">
                                    {['Unlimited Locations', 'Custom White-labeling', 'Dedicated Account Manager', 'SLA Guarantee'].map((f, i) => (
                                        <div key={i} className="flex items-center gap-3 text-sm text-zinc-300">
                                            <Check className="w-5 h-5 text-zinc-500 shrink-0" />
                                            <span>{f}</span>
                                        </div>
                                    ))}
                                </div>
                                <button className="w-full py-4 rounded-xl font-bold bg-zinc-800 text-white hover:bg-zinc-700 transition-colors mt-auto">
                                    Contact Sales
                                </button>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Footer CTA */}
                <section className="flex flex-col items-center justify-center py-32 px-4 border-t border-zinc-800/50 bg-zinc-950 relative overflow-hidden">
                    <div className="absolute inset-0 bg-gradient-to-b from-transparent to-orange-500/10 pointer-events-none" />
                    <div className="flex flex-col items-center text-center gap-8 max-w-3xl relative z-10">
                        <h2 className="text-4xl md:text-6xl font-black tracking-tight text-white">Ready to upgrade your kitchen?</h2>
                        <button 
                            onClick={() => navigate('/register')} 
                            className="px-10 py-5 bg-white text-zinc-950 font-bold rounded-2xl text-xl hover:scale-105 transition-transform shadow-[0_0_40px_rgba(255,255,255,0.2)]"
                        >
                            Get Started For Free
                        </button>
                    </div>
                </section>

            </main>
        </div>
    );
}
