import { catalogueAccess } from "../../../catalogue/data";
import { loadPilotReport, pilotRange } from "../../../admin/pilot/data";

export async function GET(request: Request) {
  const access = await catalogueAccess();
  if (!access?.admin) return new Response(null, { status: 403 });
  const query = new URL(request.url).searchParams;
  const range = pilotRange(query.get("start") ?? undefined, query.get("end") ?? undefined);
  if (!range) return new Response("Invalid date range", { status: 400 });
  const report = await loadPilotReport(access.token, range).catch(() => null);
  if (!report) return new Response("Report unavailable", { status: 503 });
  const rows = [["start_ist", range.start], ["end_ist", range.end], ...Object.entries(report)];
  return new Response("metric,value\n" + rows.map(row => row.join(",")).join("\n") + "\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="pilot-summary.csv"', "Cache-Control": "private, no-store" },
  });
}
