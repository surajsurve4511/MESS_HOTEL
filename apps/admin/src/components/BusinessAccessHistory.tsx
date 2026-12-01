/** Tenant-bound access history; failures are not presented as empty history. Codex, 2026-10-08. */
import { useEffect, useState } from 'react';
import { adminApi, type AccessEvent } from '@/lib/api';
export default function BusinessAccessHistory({ id, name, close }: { id: string; name: string; close: () => void }) {
    const [events, setEvents] = useState<AccessEvent[] | null>(null);
    const [error, setError] = useState('');
    useEffect(() => {
        let live = true;
        void adminApi.accessHistory(id).then(result => {
            if (live && result.organizationId === id) setEvents(result.events);
            else if (live) setError('Business history could not be verified.');
        }).catch(failure => { if (live) setError(failure instanceof Error ? failure.message : 'History unavailable.'); });
        return () => { live = false; };
    }, [id]);
    return <section className="admin-panel"><h2>Access history: {name}</h2><button onClick={close}>Close history</button>
        {error ? <p role="alert" className="admin-alert">{error}</p> : events === null ? <p role="status">Loading history…</p> : !events.length ? <p>No audited access changes yet. Legacy actions before migration 030 are not reconstructed.</p> :
            <ol>{events.map(event => <li key={event.id}><strong>{event.action}: {event.previous_status} → {event.next_status}</strong>
                <p>{event.reason}</p><p className="admin-muted">{new Date(event.created_at).toLocaleString('en-IN')} · Actor {event.actor_id}</p></li>)}</ol>}
        <p className="admin-muted">Latest 50 access events. This is not a payment ledger.</p>
    </section>;
}
