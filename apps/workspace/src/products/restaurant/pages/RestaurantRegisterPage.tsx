import { errorMessage } from '@/lib/errorMessage'
import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { UtensilsCrossed, ArrowRight, Loader2, CheckCircle2, Flame, Building2, User, Mail, Lock, Phone } from 'lucide-react'
import supabase from '@/lib/supabase'
import toast from 'react-hot-toast'
import BusinessTagField from '@/components/BusinessTagField'
import { normalizeBusinessTag } from '@/lib/businessTag'
import { authApi } from '@/lib/api'

export default function RegisterPage() {
    const navigate = useNavigate()
    const [searchParams] = useSearchParams()
    const plan = searchParams.get('plan') || 'free'
    
    const [step, setStep] = useState(1)
    const [isLoading, setIsLoading] = useState(false)
    const [formData, setFormData] = useState({
        name: '',
        email: '',
        phone: '',
        password: '',
        restaurantName: '',
        businessTag: '',
    })

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setFormData({ ...formData, [e.target.name]: e.target.value })
    }

    const handleNext = () => {
        if (step === 1) {
            if (!formData.name || !formData.email || !formData.phone) {
                return toast.error("Please fill in all personal details")
            }
            if (!/^\S+@\S+\.\S+$/.test(formData.email)) {
                return toast.error("Please enter a valid email")
            }
            setStep(2)
        }
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (!formData.restaurantName || !formData.password || !formData.businessTag) {
            return toast.error("Please complete all fields")
        }
        if (formData.password.length < 6) {
            return toast.error("Password must be at least 6 characters")
        }

        const businessTag = normalizeBusinessTag(formData.businessTag)
        if (!businessTag) {
            return toast.error("Enter a valid unique business ID")
        }

        setIsLoading(true)
        try {
            // Ensure no existing session interferes with the new signup
            await supabase.auth.signOut()
            import('@/stores/authStore').then(m => m.useAuthStore.getState().logout())

            const check = await authApi.checkBusinessTag(businessTag)
            if (!check.available) {
                throw new Error(check.message || 'This business ID is already taken')
            }

            const { error } = await supabase.auth.signUp({
                email: formData.email,
                password: formData.password,
                options: {
                    data: {
                        name: formData.name,
                        phone: formData.phone,
                        org_type: 'restaurant',
                        org_name: formData.restaurantName,
                        business_tag: businessTag,
                        plan: plan
                    }
                }
            })

            if (error) throw error
            
            toast.success("Application received — we'll approve your trial shortly.")
            
            setTimeout(() => {
                navigate('/pending-approval')
            }, 1200)

        } catch (error) {
            toast.error(errorMessage(error, "Failed to create account"))
            setIsLoading(false)
        }
    }

    return (
        <div className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center p-4 selection:bg-orange-500/30">
            {/* Background effects */}
            <div className="absolute inset-0 z-0 overflow-hidden pointer-events-none flex justify-center items-center">
                <div className="w-[800px] h-[800px] bg-orange-600/10 rounded-full blur-[120px]" />
                <div className="absolute w-[600px] h-[600px] bg-red-600/10 rounded-full blur-[100px] translate-x-1/2 -translate-y-1/4" />
            </div>

            <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="relative z-10 w-full max-w-5xl flex rounded-3xl overflow-hidden bg-black/40 backdrop-blur-xl border border-white/10 shadow-[0_0_100px_rgba(0,0,0,0.5)]"
            >
                {/* Left Side - Marketing/Info */}
                <div className="hidden lg:flex flex-col justify-between w-5/12 bg-gradient-to-b from-white/[0.05] to-transparent p-12 border-r border-white/5">
                    <div>
                        <div className="flex items-center gap-2 text-2xl font-black tracking-tighter mb-12">
                            <Flame className="text-orange-500" size={28} />
                            <span>MESS<span className="text-orange-500">MASTER</span></span>
                        </div>
                        <h2 className="text-3xl font-black mb-4">Set up your digital kitchen in seconds.</h2>
                        <p className="text-gray-400 mb-8 leading-relaxed">
                            Join hundreds of high-volume restaurants using MessMaster to completely eliminate ticket chaos.
                        </p>
                        
                        <div className="space-y-6">
                            {[
                                "Zero-latency KDS system", 
                                "Smart QR Menus included", 
                                "Gram-level recipe costing"
                            ].map((feature, i) => (
                                <motion.div 
                                    key={i}
                                    initial={{ opacity: 0, x: -20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{ delay: 0.5 + (i * 0.1) }}
                                    className="flex items-center gap-4 text-gray-300"
                                >
                                    <div className="w-8 h-8 rounded-full bg-orange-500/20 flex items-center justify-center text-orange-500">
                                        <CheckCircle2 size={18} />
                                    </div>
                                    <span className="font-medium">{feature}</span>
                                </motion.div>
                            ))}
                        </div>
                    </div>
                    
                    <div className="mt-auto pt-12">
                        <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/5">
                            <p className="italic text-gray-400 mb-4">"We scaled from 100 to 500 daily walk-ins without breaking a sweat. The Smart ETA algorithm is pure magic."</p>
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-orange-500 to-red-500" />
                                <div>
                                    <div className="font-bold text-sm">Chef Marco</div>
                                    <div className="text-xs text-gray-500">Downtown Bistro</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Right Side - Form */}
                <div className="w-full lg:w-7/12 p-8 md:p-12">
                    <div className="max-w-md mx-auto h-full flex flex-col justify-center">
                        <div className="mb-10 flex items-center justify-between">
                            <div>
                                <h3 className="text-3xl font-black mb-2">Create Account</h3>
                                <p className="text-gray-400">Step {step} of 2</p>
                            </div>
                            <div className="flex gap-2">
                                <div className={`w-12 h-2 rounded-full ${step >= 1 ? 'bg-orange-500' : 'bg-gray-800'} transition-colors duration-500`} />
                                <div className={`w-12 h-2 rounded-full ${step >= 2 ? 'bg-orange-500' : 'bg-gray-800'} transition-colors duration-500`} />
                            </div>
                        </div>

                        <form onSubmit={step === 2 ? handleSubmit : (e) => { e.preventDefault(); handleNext(); }} className="space-y-6">
                            <AnimatePresence mode="wait">
                                {step === 1 ? (
                                    <motion.div 
                                        key="step1"
                                        initial={{ opacity: 0, x: 20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: -20 }}
                                        className="space-y-5"
                                    >
                                        <div className="space-y-2">
                                            <label className="text-sm font-semibold text-gray-400">Full Name</label>
                                            <div className="relative">
                                                <User className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={20} />
                                                <input 
                                                    autoFocus
                                                    name="name"
                                                    value={formData.name}
                                                    onChange={handleChange}
                                                    className="w-full pl-12 pr-4 py-4 bg-white/5 border border-white/10 rounded-xl focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none"
                                                    placeholder="John Doe"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-sm font-semibold text-gray-400">Work Email</label>
                                            <div className="relative">
                                                <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={20} />
                                                <input 
                                                    name="email"
                                                    type="email"
                                                    value={formData.email}
                                                    onChange={handleChange}
                                                    className="w-full pl-12 pr-4 py-4 bg-white/5 border border-white/10 rounded-xl focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none"
                                                    placeholder="chef@restaurant.com"
                                                />
                                            </div>
                                        </div>
                                        <div className="space-y-2">
                                            <label className="text-sm font-semibold text-gray-400">Phone Number</label>
                                            <div className="relative">
                                                <Phone className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={20} />
                                                <input 
                                                    name="phone"
                                                    type="tel"
                                                    value={formData.phone}
                                                    onChange={handleChange}
                                                    className="w-full pl-12 pr-4 py-4 bg-white/5 border border-white/10 rounded-xl focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none"
                                                    placeholder="+1 (555) 000-0000"
                                                />
                                            </div>
                                        </div>
                                        
                                        <button  
                                            type="submit"
                                            className="w-full py-4 mt-4 bg-white text-black font-bold rounded-xl hover:bg-gray-200 transition-colors flex items-center justify-center gap-2 group"
                                        >
                                            Continue <ArrowRight className="group-hover:translate-x-1 transition-transform" size={20} />
                                        </button>
                                    </motion.div>
                                ) : (
                                    <motion.div 
                                        key="step2"
                                        initial={{ opacity: 0, x: 20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: -20 }}
                                        className="space-y-5"
                                    >
                                        <div className="space-y-2">
                                            <label className="text-sm font-semibold text-gray-400">Restaurant Name</label>
                                            <div className="relative">
                                                <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={20} />
                                                <input 
                                                    autoFocus
                                                    name="restaurantName"
                                                    value={formData.restaurantName}
                                                    onChange={handleChange}
                                                    className="w-full pl-12 pr-4 py-4 bg-white/5 border border-white/10 rounded-xl focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none"
                                                    placeholder="Downtown Bistro"
                                                />
                                            </div>
                                        </div>
                                        <BusinessTagField
                                            value={formData.businessTag}
                                            onChange={(v) => setFormData({ ...formData, businessTag: v })}
                                            orgName={formData.restaurantName}
                                            label="Unique restaurant ID"
                                            hint="One ID per restaurant — e.g. downtown-bistro-pune"
                                        />
                                        <div className="space-y-2">
                                            <label className="text-sm font-semibold text-gray-400">Create Password</label>
                                            <div className="relative">
                                                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={20} />
                                                <input 
                                                    name="password"
                                                    type="password"
                                                    value={formData.password}
                                                    onChange={handleChange}
                                                    className="w-full pl-12 pr-4 py-4 bg-white/5 border border-white/10 rounded-xl focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none"
                                                    placeholder="••••••••"
                                                />
                                            </div>
                                        </div>

                                        <div className="p-4 rounded-xl bg-orange-500/10 border border-orange-500/20 text-orange-400 text-sm flex gap-3 mt-4">
                                            <UtensilsCrossed className="shrink-0" size={20} />
                                            <p>Your workspace and initial KDS terminal will be automatically configured upon registration.</p>
                                        </div>
                                        
                                        <div className="flex gap-4 mt-8">
                                            <button 
                                                type="button"
                                                onClick={() => setStep(1)}
                                                className="w-1/3 py-4 bg-white/5 text-white font-bold rounded-xl hover:bg-white/10 transition-colors"
                                            >
                                                Back
                                            </button>
                                            <button 
                                                type="submit"
                                                disabled={isLoading}
                                                className="w-2/3 py-4 bg-gradient-to-r from-orange-500 to-red-600 text-white font-bold rounded-xl shadow-lg shadow-orange-500/25 hover:shadow-orange-500/40 transition-all flex items-center justify-center gap-2 disabled:opacity-70"
                                            >
                                                {isLoading ? <Loader2 className="animate-spin" size={20} /> : 'Request Early Access'}
                                            </button>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </form>
                        
                        <div className="mt-8 text-center">
                            <p className="text-gray-500 text-sm">
                                Already have an account? <button onClick={() => navigate('/login')} className="text-orange-400 hover:text-orange-300 font-semibold">Sign in</button>
                            </p>
                        </div>
                    </div>
                </div>
            </motion.div>
        </div>
    )
}
