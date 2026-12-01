import { useAuthStore } from '@/stores/authStore'
import { format } from 'date-fns'
import { Sparkles, AlertTriangle } from 'lucide-react'

export default function PlanStatusBanner() {
    const { organization, subscription } = useAuthStore()

    if (!organization) return null

    if (organization.approval_status === 'suspended') {
        return (
            <div className="plan-banner plan-banner--danger">
                <AlertTriangle size={18} />
                <span>Account suspended. Contact {import.meta.env.VITE_SUPPORT_EMAIL || 'hello@messmaster.pro'} to restore access.</span>
            </div>
        )
    }

    if (!subscription) return null

    const end = subscription.current_period_end
        ? format(new Date(subscription.current_period_end), 'dd MMM yyyy')
        : null

    if (subscription.status === 'trial' && end) {
        return (
            <div className="plan-banner plan-banner--trial">
                <Sparkles size={18} />
                <span>
                    <strong className="capitalize">{subscription.plan_name}</strong> trial · active until {end}
                </span>
            </div>
        )
    }

    if (subscription.status === 'active' && end) {
        return (
            <div className="plan-banner plan-banner--active">
                <span>
                    <strong className="capitalize">{subscription.plan_name}</strong> plan · renews / ends {end}
                </span>
            </div>
        )
    }

    return null
}
