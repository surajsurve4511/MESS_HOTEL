/** Honest polling status, without claiming a realtime connection. Codex, 2026-10-08. */
export default function RestaurantFeedStatus({ loading, unavailable }: { loading: boolean; unavailable: boolean }) {
    return <span role="status" className="text-xs text-muted-foreground">{unavailable ? 'Updates unavailable' : loading ? 'Refreshing…' : 'Polling'}</span>;
}
