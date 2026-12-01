import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
    Mail,
    Phone,
    Lock,
    ArrowRight,
    Eye,
    EyeOff,
    ChefHat,
    Utensils,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { authApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'

export default function LoginPage() {
    const navigate = useNavigate()
    const { setToken, setUser, setProfile, setOrganization, setRoles, setMesses, setActiveMess } = useAuthStore()

    const [mode, setMode] = useState<'email' | 'phone'>('email')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [phone, setPhone] = useState('')
    const [otp, setOtp] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [otpSent, setOtpSent] = useState(false)
    const [isLoading, setIsLoading] = useState(false)

    const handleEmailLogin = async (e: React.FormEvent) => {
        e.preventDefault()
        setIsLoading(true)
        try {
            const data = await authApi.login(email, password)
            setToken(data.token)
            setUser(data.user)
            setProfile(data.profile)
            setOrganization(data.organization)

            // Also fetch 'me' to get messes immediately
            const meData = await authApi.me()
            setRoles(meData.roles)
            setMesses(meData.messes)
            if (meData.messes.length > 0) {
                setActiveMess(meData.messes[0])
            }

            toast.success('Successfully logged in')
            navigate('/dashboard')
        } catch (err: any) {
            toast.error(err.message || 'Login failed')
        } finally {
            setIsLoading(false)
        }
    }

    const handleSendOtp = async (e: React.FormEvent) => {
        e.preventDefault()
        toast.error('Phone login not implemented yet. Please use email.')
    }

    const handleVerifyOtp = async (e: React.FormEvent) => {
        e.preventDefault()
    }

    return (
        <div className="login-page">
            {/* Left Panel — Branding */}
            <div className="login-brand-panel">
                <div className="brand-content">
                    <div className="brand-icon">
                        <ChefHat size={36} />
                    </div>
                    <h1 className="brand-title">MessMaster <span>Pro</span></h1>
                    <p className="brand-tagline">The complete platform to manage<br />all your messes from one place</p>
                    <div className="brand-features">
                        <div className="brand-feature"><Utensils size={16} /><span>Multi-mess management</span></div>
                        <div className="brand-feature"><Utensils size={16} /><span>Smart menu planning</span></div>
                        <div className="brand-feature"><Utensils size={16} /><span>Real-time attendance</span></div>
                    </div>
                </div>
                <div className="brand-decoration" />
            </div>

            {/* Right Panel — Form */}
            <div className="login-form-panel">
                <div className="login-container animate-fade-in">
                    <h2 className="login-heading">Welcome back</h2>
                    <p className="login-subtext">Sign in to your account to continue</p>

                    {/* Mode Toggle */}
                    <div className="login-toggle">
                        <button className={`login-toggle-btn ${mode === 'email' ? 'active' : ''}`}
                            onClick={() => { setMode('email'); setOtpSent(false) }}>
                            <Mail size={15} /> Email
                        </button>
                        <button className={`login-toggle-btn ${mode === 'phone' ? 'active' : ''}`}
                            onClick={() => { setMode('phone'); setOtpSent(false) }}>
                            <Phone size={15} /> Phone OTP
                        </button>
                    </div>

                    {/* Email Form */}
                    {mode === 'email' && (
                        <form onSubmit={handleEmailLogin} className="login-form animate-fade-in">
                            <div className="form-group">
                                <label className="label" htmlFor="email">Email Address</label>
                                <div className="input-wrapper">
                                    <Mail size={18} className="input-icon" />
                                    <input id="email" type="email" className="input input-with-icon"
                                        placeholder="owner@example.com" value={email}
                                        onChange={(e) => setEmail(e.target.value)} required />
                                </div>
                            </div>
                            <div className="form-group">
                                <label className="label" htmlFor="password">Password</label>
                                <div className="input-wrapper">
                                    <Lock size={18} className="input-icon" />
                                    <input id="password" type={showPassword ? 'text' : 'password'}
                                        className="input input-with-icon" placeholder="••••••••"
                                        value={password} onChange={(e) => setPassword(e.target.value)} required />
                                    <button type="button" className="input-action"
                                        onClick={() => setShowPassword(!showPassword)} tabIndex={-1}>
                                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                    </button>
                                </div>
                            </div>
                            <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={isLoading}>
                                {isLoading ? <div className="spinner" /> : <><span>Sign In</span><ArrowRight size={18} /></>}
                            </button>
                        </form>
                    )}

                    {/* Phone Form */}
                    {mode === 'phone' && !otpSent && (
                        <form onSubmit={handleSendOtp} className="login-form animate-fade-in">
                            <div className="form-group">
                                <label className="label" htmlFor="phone">Phone Number</label>
                                <div className="input-wrapper">
                                    <Phone size={18} className="input-icon" />
                                    <input id="phone" type="tel" className="input input-with-icon"
                                        placeholder="+91 98765 43210" value={phone}
                                        onChange={(e) => setPhone(e.target.value)} required />
                                </div>
                            </div>
                            <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={isLoading}>
                                {isLoading ? <div className="spinner" /> : <><span>Send OTP</span><ArrowRight size={18} /></>}
                            </button>
                        </form>
                    )}

                    {/* OTP Form */}
                    {mode === 'phone' && otpSent && (
                        <form onSubmit={handleVerifyOtp} className="login-form animate-fade-in">
                            <p className="otp-info">OTP sent to <strong>{phone}</strong></p>
                            <div className="form-group">
                                <label className="label" htmlFor="otp">Enter OTP</label>
                                <div className="input-wrapper">
                                    <Lock size={18} className="input-icon" />
                                    <input id="otp" type="text" className="input input-with-icon"
                                        placeholder="123456" value={otp}
                                        onChange={(e) => setOtp(e.target.value)} maxLength={6} required />
                                </div>
                            </div>
                            <button type="submit" className="btn btn-primary btn-lg login-submit" disabled={isLoading}>
                                {isLoading ? <div className="spinner" /> : <><span>Verify & Sign In</span><ArrowRight size={18} /></>}
                            </button>
                            <button type="button" className="btn btn-ghost" onClick={() => setOtpSent(false)}>← Change number</button>
                        </form>
                    )}
                </div>
            </div>

            <style>{`
        .login-page {
          min-height: 100vh;
          display: flex;
        }

        /* Left Brand Panel */
        .login-brand-panel {
          flex: 0 0 440px;
          background: linear-gradient(160deg, #1B2A4A 0%, #0F1A2E 60%, #E65100 150%);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 48px;
          position: relative;
          overflow: hidden;
        }
        .brand-decoration {
          position: absolute;
          bottom: -60px;
          right: -60px;
          width: 280px;
          height: 280px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(230, 81, 0, 0.2) 0%, transparent 70%);
        }
        .brand-content { position: relative; z-index: 1; }
        .brand-icon {
          width: 64px; height: 64px;
          display: flex; align-items: center; justify-content: center;
          background: linear-gradient(135deg, #E65100, #FF6D00);
          border-radius: 18px; color: white;
          box-shadow: 0 6px 20px rgba(230, 81, 0, 0.35);
          margin-bottom: 24px;
        }
        .brand-title {
          font-size: 2rem; font-weight: 800; color: white; letter-spacing: -0.5px; margin-bottom: 8px;
        }
        .brand-title span { color: #FF6D00; }
        .brand-tagline {
          color: rgba(255, 255, 255, 0.6); font-size: 0.9375rem; line-height: 1.6; margin-bottom: 32px;
        }
        .brand-features { display: flex; flex-direction: column; gap: 12px; }
        .brand-feature {
          display: flex; align-items: center; gap: 10px;
          color: rgba(255, 255, 255, 0.7); font-size: 0.875rem; font-weight: 500;
        }
        .brand-feature svg { color: #FF6D00; }

        /* Right Form Panel */
        .login-form-panel {
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 48px;
          background: var(--color-bg);
        }

        .login-container {
          width: 100%;
          max-width: 420px;
        }

        .login-heading {
          font-size: 1.75rem; font-weight: 800; margin-bottom: 6px; letter-spacing: -0.3px;
        }
        .login-subtext {
          color: var(--color-text-muted); font-size: 0.9375rem; margin-bottom: 28px;
        }

        .login-toggle {
          display: flex; gap: 4px; padding: 4px;
          background: var(--color-bg-elevated); border-radius: var(--radius-md);
          margin-bottom: 28px;
        }
        .login-toggle-btn {
          flex: 1; display: flex; align-items: center; justify-content: center; gap: 6px;
          padding: 10px; font-size: 0.8125rem; font-weight: 600; border: none;
          border-radius: 10px; cursor: pointer; background: transparent;
          color: var(--color-text-muted); transition: all 0.2s; font-family: inherit;
        }
        .login-toggle-btn.active {
          background: var(--color-bg-card); color: var(--color-primary);
          box-shadow: var(--shadow-card); font-weight: 700;
        }

        .login-form { display: flex; flex-direction: column; gap: 20px; }

        .input-wrapper { position: relative; display: flex; align-items: center; }
        .input-icon { position: absolute; left: 14px; color: var(--color-text-muted); pointer-events: none; }
        .input-with-icon { padding-left: 42px !important; }
        .input-action {
          position: absolute; right: 10px; background: none; border: none;
          color: var(--color-text-muted); cursor: pointer; padding: 4px;
        }
        .input-action:hover { color: var(--color-text); }

        .login-submit { width: 100%; margin-top: 4px; }

        .otp-info { text-align: center; color: var(--color-text-secondary); font-size: 0.875rem; }
        .otp-info strong { color: var(--color-primary); }

        @media (max-width: 900px) {
          .login-page { flex-direction: column; }
          .login-brand-panel { flex: 0; padding: 32px; min-height: 220px; }
          .brand-features { display: none; }
          .login-form-panel { padding: 32px; }
        }
      `}</style>
        </div>
    )
}
