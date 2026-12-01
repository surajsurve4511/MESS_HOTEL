import React, { useState } from 'react'
import { Settings, User, Building2, ShieldAlert, Bell, LogOut, ChevronRight, Globe, Lock } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import toast from 'react-hot-toast'

export default function SettingsPage() {
    const { user, profile, organization, logout } = useAuthStore()
    const [activeTab, setActiveTab] = useState('profile')

    const handleLogout = () => {
        logout()
        toast.success('Logged out successfully')
    }

    return (
        <div className="page-container" style={{ maxWidth: 1000, margin: '0 auto' }}>
            <header className="page-header" style={{ marginBottom: 32 }}>
                <div className="page-title-group">
                    <div className="page-icon-wrapper" style={{ background: '#F3E5F5', color: '#7B1FA2' }}>
                        <Settings size={28} />
                    </div>
                    <div>
                        <h1 className="page-title">Settings</h1>
                        <p className="page-subtitle">Manage your account and preferences</p>
                    </div>
                </div>
            </header>

            <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
                {/* Sidebar Navigation for Settings */}
                <div style={{ width: 240, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <TabButton icon={<User />} label="My Profile" active={activeTab === 'profile'} onClick={() => setActiveTab('profile')} />
                    <TabButton icon={<Building2 />} label="Organization" active={activeTab === 'org'} onClick={() => setActiveTab('org')} />
                    <TabButton icon={<ShieldAlert />} label="Roles & Access" active={activeTab === 'roles'} onClick={() => setActiveTab('roles')} />
                    <TabButton icon={<Bell />} label="Notifications" active={activeTab === 'notifications'} onClick={() => setActiveTab('notifications')} />
                    
                    <div style={{ margin: '16px 0', borderTop: '1px solid var(--color-border-light)' }} />
                    
                    <button onClick={handleLogout} style={{ 
                        display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', 
                        borderRadius: 'var(--radius-md)', background: '#FFEBEE', color: '#C62828',
                        border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: '0.9375rem',
                        textAlign: 'left', transition: 'all 0.15s'
                    }}>
                        <LogOut size={18} /> Sign Out
                    </button>
                </div>

                {/* Main Content Area */}
                <div className="card" style={{ flex: 1, padding: 32, minHeight: 500 }}>
                    {activeTab === 'profile' && (
                        <div className="fade-in">
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 24 }}>Profile Information</h2>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 24, marginBottom: 32 }}>
                                <div style={{ width: 80, height: 80, borderRadius: '50%', background: 'var(--color-primary-50)', color: 'var(--color-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2rem', fontWeight: 800 }}>
                                    {profile?.name?.charAt(0) || 'U'}
                                </div>
                                <div>
                                    <button className="btn-secondary" style={{ marginBottom: 8 }}>Change Avatar</button>
                                    <p style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>JPG, GIF or PNG. Max size of 2MB.</p>
                                </div>
                            </div>
                            
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
                                <div>
                                    <label className="label">Full Name</label>
                                    <input type="text" className="input-field" defaultValue={profile?.name || ''} />
                                </div>
                                <div>
                                    <label className="label">Phone Number</label>
                                    <input type="tel" className="input-field" defaultValue={profile?.phone || ''} />
                                </div>
                                <div style={{ gridColumn: '1 / -1' }}>
                                    <label className="label">Email Address</label>
                                    <input type="email" className="input-field" defaultValue={profile?.email || ''} readOnly style={{ background: 'var(--color-bg-secondary)', cursor: 'not-allowed' }} />
                                </div>
                            </div>
                            
                            <div style={{ marginTop: 32, paddingTop: 24, borderTop: '1px solid var(--color-border-light)' }}>
                                <h3 style={{ fontSize: '1rem', fontWeight: 700, marginBottom: 16 }}>Preferences</h3>
                                <div>
                                    <label className="label">Language</label>
                                    <select className="input-field" defaultValue={profile?.language_pref || 'en'}>
                                        <option value="en">English (US)</option>
                                        <option value="hi">Hindi (हिंदी)</option>
                                    </select>
                                </div>
                            </div>
                            
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 32 }}>
                                <button className="btn-primary" onClick={() => toast.success('Profile updated')}>Save Changes</button>
                            </div>
                        </div>
                    )}

                    {activeTab === 'org' && (
                        <div className="fade-in">
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 24 }}>Organization Details</h2>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 20 }}>
                                <div>
                                    <label className="label">Organization Name</label>
                                    <input type="text" className="input-field" defaultValue={organization?.name || ''} />
                                </div>
                                <div>
                                    <label className="label">Timezone</label>
                                    <select className="input-field" defaultValue="Asia/Kolkata">
                                        <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                                    </select>
                                </div>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 32 }}>
                                <button className="btn-primary" onClick={() => toast.success('Organization updated')}>Save Details</button>
                            </div>
                        </div>
                    )}
                    
                    {activeTab === 'roles' && (
                        <div className="fade-in">
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 8 }}>Roles & Permissions</h2>
                            <p style={{ color: 'var(--color-text-muted)', fontSize: '0.875rem', marginBottom: 24 }}>Manage custom roles and system access levels across your organization.</p>
                            
                            <div style={{ border: '1px solid var(--color-border)', borderRadius: 'var(--radius-lg)', overflow: 'hidden' }}>
                                <div style={{ padding: '16px 20px', background: 'var(--color-bg-secondary)', borderBottom: '1px solid var(--color-border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div style={{ fontWeight: 700, color: 'var(--color-text)' }}>Owner (System)</div>
                                    <span style={{ fontSize: '0.75rem', color: '#2E7D32', background: '#E8F5E9', padding: '4px 8px', borderRadius: 12, fontWeight: 700 }}>Full Access</span>
                                </div>
                                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--color-border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>Mess Manager</div>
                                    <button className="btn-secondary" style={{ padding: '4px 12px', fontSize: '0.75rem' }}>Edit</button>
                                </div>
                                <div style={{ padding: '16px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>Staff / Cook</div>
                                    <button className="btn-secondary" style={{ padding: '4px 12px', fontSize: '0.75rem' }}>Edit</button>
                                </div>
                            </div>
                            <button className="btn-secondary" style={{ marginTop: 16, width: '100%', borderStyle: 'dashed' }}>
                                + Create Custom Role
                            </button>
                        </div>
                    )}

                    {activeTab === 'notifications' && (
                        <div className="fade-in">
                            <h2 style={{ fontSize: '1.25rem', fontWeight: 700, marginBottom: 24 }}>Notification Preferences</h2>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                                    <div>
                                        <div style={{ fontWeight: 600 }}>Low Inventory Alerts</div>
                                        <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>Get notified when ingredient stock falls below reorder threshold.</div>
                                    </div>
                                    <input type="checkbox" defaultChecked style={{ width: 18, height: 18 }} />
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: 16, borderBottom: '1px solid var(--color-border-light)' }}>
                                    <div>
                                        <div style={{ fontWeight: 600 }}>Dispatch Deliveries</div>
                                        <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>Alert when materials from the central store arrive at messes.</div>
                                    </div>
                                    <input type="checkbox" defaultChecked style={{ width: 18, height: 18 }} />
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                    <div>
                                        <div style={{ fontWeight: 600 }}>Payment Reminders</div>
                                        <div style={{ fontSize: '0.8125rem', color: 'var(--color-text-muted)' }}>Send automated reminders to subscribers with overdue invoices.</div>
                                    </div>
                                    <input type="checkbox" defaultChecked style={{ width: 18, height: 18 }} />
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}

function TabButton({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void }) {
    return (
        <button onClick={onClick} style={{
            display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
            borderRadius: 'var(--radius-md)', background: active ? 'var(--color-bg-secondary)' : 'transparent',
            color: active ? 'var(--color-text)' : 'var(--color-text-secondary)',
            border: 'none', cursor: 'pointer', fontWeight: active ? 700 : 500, fontSize: '0.9375rem',
            textAlign: 'left', transition: 'all 0.15s'
        }}>
            {React.cloneElement(icon as React.ReactElement, { size: 18, color: active ? 'var(--color-primary)' : 'currentColor' } as any)}
            <span style={{ flex: 1 }}>{label}</span>
            {active && <ChevronRight size={16} color="var(--color-border)" />}
        </button>
    )
}
