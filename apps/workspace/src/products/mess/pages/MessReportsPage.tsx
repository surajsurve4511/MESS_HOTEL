/** Mess-only attendance and billing summary; no restaurant inference. Codex, 2026-10-03. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { analyticsApi } from '@/lib/api'
import { useAuthStore } from '@/stores/authStore'
import { parseDashboardResponse } from '@/platform/reporting/dashboardResponse'
import DataTransferControls from '@/platform/dataTransfers/DataTransferControls'

export default function MessReportsPage() {
  const { activeMess } = useAuthStore()
  const [timeline, setTimeline] = useState('30d')
  const report = useQuery({ queryKey: ['mess-reports', activeMess?.id, timeline],
    queryFn: async ({ signal }) => parseDashboardResponse(await analyticsApi.dashboard(activeMess!.id, timeline, signal)), enabled: !!activeMess })
  return <main className="hos-content"><header className="hos-heading"><p className="hos-eyebrow">MESSMASTER</p><h1>Member & meal reports</h1><p>{activeMess?.name} · Member records and marked attendance only. Restaurant sales and room-service folios are separate.</p></header>
    <label>Attendance period<select value={timeline} onChange={event=>setTimeline(event.target.value)}><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="90d">Last 90 days</option></select></label>
    {report.isLoading && <p role="status">Loading mess reports…</p>}
    {report.isError && <p role="alert">Reports could not be verified. <button className="hos-button" onClick={()=>void report.refetch()}>Retry</button></p>}
    {!report.isError && report.data && <><section className="hos-panel"><h2>Member register</h2><p>{report.data.subscribers.active} active members out of {report.data.subscribers.total} registered.</p><Link className="hos-button" to="/mess/dues">Open member bills & collections</Link></section>
      <section className="hos-panel"><h2>Recorded meal attendance</h2><p>These are marked meal entries, not unique diners, preparation forecasts or meal-credit balances.</p><div className="hos-table-scroll"><table><thead><tr><th>Date</th><th>Present</th><th>Absent</th></tr></thead><tbody>{report.data.timelineTrend.map(day=><tr key={day.date}><td>{day.date}</td><td>{day.present}</td><td>{day.absent}</td></tr>)}</tbody></table></div>{!report.data.timelineTrend.length && <p>No marked attendance in this period.</p>}</section>
      {activeMess?.id && <DataTransferControls messId={activeMess.id} />}
      <p className="hos-notice">This report covers member counts and marked attendance. View individual statements and fee credits in Members; manage preparation cutoffs in Attendance. Preparation/waste comparisons and net-profit estimates are not included here.</p></>}
  </main>
}
