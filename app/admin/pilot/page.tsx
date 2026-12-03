import Link from "next/link";
import { Workspace } from "../../catalogue/workspace";
import { catalogueAccess, money } from "../../catalogue/data";
import { loadPilotControls, loadPilotReport, pilotRange } from "./data";

import { PilotSettingsForm } from "./settings-form";

const percentage = (count: number, total: number) => total ? new Intl.NumberFormat("en-IN", {
  style: "percent", maximumFractionDigits: 1,
}).format(count / total) : "No data";

export default async function PilotPage({ searchParams }: { searchParams: Promise<{ start?: string; end?: string }> }) {
  const [access, params] = await Promise.all([catalogueAccess(), searchParams]);
  const range = pilotRange(params.start, params.end);
  const [controls, report] = await Promise.all([
    access?.admin ? loadPilotControls(access.token).catch(() => null) : null,
    access?.admin && range ? loadPilotReport(access.token, range).catch(() => null) : null,
  ]);
  return <Workspace admin title="Pilot results">
    {!access && <Link href="/sign-in?next=/admin/pilot">Admin sign in</Link>}
    {access && !access.admin && <p>Marketplace admin access is required.</p>}
    {access?.admin && <>
      {controls ? <PilotSettingsForm {...controls} /> : <p role="alert">Pilot controls are temporarily unavailable.</p>}
      <form className="card" action="/admin/pilot" method="get">
        <label>Request date from (IST)<input name="start" type="date" required defaultValue={range?.start} /></label>
        <label>Request date through (IST)<input name="end" type="date" required defaultValue={range?.end} /></label>
        <button type="submit">Apply dates</button>
      </form>
      {!range && <p role="alert">Choose a valid date range of up to 367 days.</p>}
      {range && !report && <p role="alert">Pilot results are temporarily unavailable.</p>}
      {range && report && <section>
        <h2>Preorders requested within the date range</h2>
        <dl className="market-grid">
          <div className="card"><dt>Requested</dt><dd>{report.requested}</dd></div>
          <div className="card"><dt>Collected</dt><dd>{report.collected}</dd></div>
          <div className="card"><dt>Cancelled</dt><dd>{report.cancelled}</dd></div>
          <div className="card"><dt>Kitchen acceptance</dt><dd>{percentage(report.accepted, report.decision_count)}</dd><dd>{report.accepted} accepted / {report.decision_count} accepted, rejected or expired</dd></div>
          <div className="card"><dt>On-time collection</dt><dd>{percentage(report.on_time, report.collected)}</dd><dd>{report.on_time} collected during the booked window / {report.collected} collected</dd></div>
          <div className="card"><dt>Repeat customers</dt><dd>{percentage(report.repeat_customers, report.collecting_customers)}</dd><dd>{report.repeat_customers} with multiple collections / {report.collecting_customers} collecting customers</dd></div>
          <div className="card"><dt>Average booked total per collected order</dt><dd>{report.average_collected_total_paise === null ? "No data" : money.format(report.average_collected_total_paise / 100)}</dd></div>
        </dl>
        <p>Collection status tracks pickup. Cash received is outside this report.</p>
        <Link href={`/api/admin/pilot?${new URLSearchParams(range)}`} prefetch={false}>Export anonymized CSV</Link>
      </section>}
    </>}
  </Workspace>;
}
