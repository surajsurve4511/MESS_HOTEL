import { useEffect, useState } from 'react'
import { Hash, CheckCircle2, XCircle, Loader2 } from 'lucide-react'
import { authApi } from '@/lib/api'
import { normalizeBusinessTag, suggestBusinessTag } from '@/lib/businessTag'

interface BusinessTagFieldProps {
    value: string
    onChange: (value: string) => void
    orgName?: string
    label?: string
    hint?: string
}

export default function BusinessTagField({
    value,
    onChange,
    orgName,
    label = 'Unique business ID',
    hint = 'One ID per property — prevents duplicate trial accounts. Example: iit-delhi-hostel-mess',
}: BusinessTagFieldProps) {
    const [checked, setChecked] = useState<{ tag: string; status: 'checking' | 'ok' | 'taken' | 'invalid' } | null>(null)
    const normalized = normalizeBusinessTag(value)
    const status = !value ? 'idle' : !normalized ? 'invalid' : checked?.tag === normalized ? checked.status : 'checking'

    useEffect(() => {
        if (orgName && !value) {
            onChange(suggestBusinessTag(orgName))
        }
    }, [orgName, value, onChange])

    useEffect(() => {
        if (!value || !normalized) return
        let current = true
        const timer = setTimeout(async () => {
            setChecked({ tag: normalized, status: 'checking' })
            try {
                const res = await authApi.checkBusinessTag(normalized)
                if (current) setChecked({ tag: normalized, status: res.available ? 'ok' : 'taken' })
            } catch {
                if (current) setChecked({ tag: normalized, status: 'invalid' })
            }
        }, 400)

        return () => { current = false; clearTimeout(timer) }
    }, [value, normalized])

    return (
        <div className="space-y-2">
            <label className="text-sm font-semibold text-gray-400">{label}</label>
            <div className="relative">
                <Hash className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={20} />
                <input
                    name="businessTag"
                    value={value}
                    onChange={(e) => onChange(e.target.value.toLowerCase())}
                    className="w-full pl-12 pr-12 py-4 bg-white/5 border border-white/10 rounded-xl focus:border-orange-500 focus:ring-1 focus:ring-orange-500 transition-all outline-none font-mono text-sm"
                    placeholder="your-property-id"
                    autoComplete="off"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2">
                    {status === 'checking' && <Loader2 className="w-5 h-5 text-gray-500 animate-spin" />}
                    {status === 'ok' && <CheckCircle2 className="w-5 h-5 text-emerald-500" />}
                    {(status === 'taken' || status === 'invalid') && (
                        <XCircle className="w-5 h-5 text-red-500" />
                    )}
                </span>
            </div>
            <p className="text-xs text-gray-500">{hint}</p>
            {normalized && status === 'ok' && (
                <p className="text-xs text-emerald-500/90 font-mono">messmaster.pro · ID: {normalized}</p>
            )}
            {status === 'taken' && (
                <p className="text-xs text-red-400">This ID is already registered. Use a different ID or contact us.</p>
            )}
            {status === 'invalid' && value.length > 0 && (
                <p className="text-xs text-red-400">Use 3–40 characters: lowercase, numbers, hyphens.</p>
            )}
        </div>
    )
}
