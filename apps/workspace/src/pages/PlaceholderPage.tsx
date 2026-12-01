import { UtensilsCrossed } from 'lucide-react'

interface PlaceholderProps {
    title: string
    description: string
    icon?: React.ReactNode
}

export default function PlaceholderPage({ title, description, icon }: PlaceholderProps) {
    return (
        <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: '60vh',
            padding: '40px',
            textAlign: 'center',
        }}>
            <div style={{
                width: 80,
                height: 80,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--color-primary-50)',
                border: '1px solid var(--color-primary-100)',
                borderRadius: 20,
                color: 'var(--color-primary)',
                marginBottom: 24,
            }}>
                {icon || <UtensilsCrossed size={36} />}
            </div>
            <h2 style={{
                fontSize: '1.5rem',
                fontWeight: 800,
                marginBottom: 8,
                color: 'var(--color-text)',
            }}>
                {title}
            </h2>
            <p style={{
                color: 'var(--color-text-muted)',
                fontSize: '0.9375rem',
                maxWidth: 400,
                lineHeight: 1.6,
            }}>
                {description}
            </p>
            <span className="badge badge-primary" style={{ marginTop: 16 }}>
                Coming in Phase 2+
            </span>
        </div>
    )
}
