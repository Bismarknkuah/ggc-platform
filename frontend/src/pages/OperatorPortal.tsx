import React, { useState, useEffect } from "react";
import {
  LayoutGrid, Building2, FileText, Landmark, AlertTriangle, ClipboardCheck,
  Plus, ArrowRight, ShieldCheck, LogOut,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, isDemoMode, clearToken } from "../lib/api";

const C = {
  bgGradient: "linear-gradient(180deg, #0B1220 0%, #0A0F1A 100%)",
  panel: "#121A2C", panelRaised: "#161F35", hairline: "#232E47", hairlineBright: "#33415F",
  text: "#EDF0F7", muted: "#8B96AC", faint: "#5B6780",
  gold: "#E0B33C", goldDim: "#332C1C", red: "#D65950", redDim: "#33211F", green: "#4CA574", greenDim: "#182A20",
};
const fontDisplay = "'IBM Plex Sans Condensed', 'Arial Narrow', sans-serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

const NAV = [
  { key: "overview", label: "Overview", icon: LayoutGrid },
  { key: "branches", label: "Branches", icon: Building2 },
  { key: "reports", label: "Reports", icon: FileText },
  { key: "fees", label: "Fees & payments", icon: Landmark },
  { key: "incidents", label: "Incidents", icon: AlertTriangle },
  { key: "inspections", label: "Inspections", icon: ClipboardCheck },
];

// Demo fallback, used until a real operator_user account (with an
// operator_id set on their users row) logs in and the /me + branches/fees
// endpoints return real rows. A fresh deploy with no operators onboarded
// yet will legitimately show this; the badge always says which is which.
const DEMO = {
  name: "Golden Coast Gaming Ltd", licenseNumber: "GGC-CAS-2026-4417", status: "active", expiryDate: "2027-03-14",
  branches: [
    { branch_name: "Osu Flagship", region: "Greater Accra", status: "active" },
    { branch_name: "Kumasi Central", region: "Ashanti", status: "active" },
    { branch_name: "Takoradi Waterfront", region: "Western", status: "under_review" },
  ],
  fees: [
    { type: "Annual license fee", amount_pesewas: 4500000, due_date: "2026-08-15", status: "pending" },
    { type: "Renewal application fee", amount_pesewas: 850000, due_date: "2026-07-20", status: "overdue" },
    { type: "Q2 compliance fine", amount_pesewas: 200000, due_date: "2026-06-30", status: "paid" },
  ],
  reports: [
    { type: "Monthly revenue report", period: "June 2026", submitted: "2026-07-05", status: "accepted" },
    { type: "Incident report", period: "—", submitted: "2026-07-12", status: "pending" },
  ],
  incidents: [
    { category: "System outage", severity: "medium", status: "resolved", date: "2026-07-10" },
    { category: "Dispute", severity: "low", status: "open", date: "2026-07-22" },
  ],
  inspections: [
    { branch: "Osu Flagship", inspector: "D. Owusu", scheduled_at: "2026-07-18", status: "completed", findings: 1 },
    { branch: "Kumasi Central", inspector: "A. Mensah", scheduled_at: "2026-08-02", status: "scheduled", findings: 0 },
  ],
};

function fmtGHS(pesewas: number) {
  return `₵${(pesewas / 100).toLocaleString("en-GH", { minimumFractionDigits: 0 })}`;
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string, string]> = {
    active: [C.green, C.greenDim, "Active"], accepted: [C.green, C.greenDim, "Accepted"], paid: [C.green, C.greenDim, "Paid"],
    completed: [C.green, C.greenDim, "Completed"], resolved: [C.green, C.greenDim, "Resolved"],
    pending: [C.gold, C.goldDim, "Pending"], under_review: [C.gold, C.goldDim, "Under review"], scheduled: [C.gold, C.goldDim, "Scheduled"], open: [C.gold, C.goldDim, "Open"],
    overdue: [C.red, C.redDim, "Overdue"],
  };
  const [fg, bgc, label] = map[status] || [C.muted, C.panelRaised, status];
  return <span style={{ fontFamily: fontMono, fontSize: 11, color: fg, background: bgc, borderRadius: 4, padding: "3px 9px", display: "inline-block" }}>{label}</span>;
}

function SectionCard({ title, icon: Icon, action, children }: any) {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 10, padding: 24 }}>
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-2.5">
          {Icon && <div style={{ width: 28, height: 28, borderRadius: 6, background: "rgba(224,179,60,0.12)", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon size={15} color={C.gold} strokeWidth={2} /></div>}
          <h2 style={{ fontFamily: fontDisplay, fontSize: 17.5, fontWeight: 600 }}>{title}</h2>
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

function PrimaryButton({ children, onClick, icon: Icon }: any) {
  return (
    <button onClick={onClick} className="flex items-center gap-1.5" style={{ fontFamily: fontBody, fontSize: 12.5, fontWeight: 600, color: "#171208", background: `linear-gradient(160deg, #EDC358, ${C.gold})`, border: "none", borderRadius: 6, padding: "9px 15px", cursor: "pointer" }}>
      {Icon && <Icon size={13} strokeWidth={2.5} />}
      {children}
    </button>
  );
}

function Table({ columns, rows }: { columns: string[]; rows: React.ReactNode[][] }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>{columns.map((c) => <th key={c} style={{ textAlign: "left", fontFamily: fontMono, fontSize: 10.5, letterSpacing: "0.08em", textTransform: "uppercase", color: C.faint, borderBottom: `1px solid ${C.hairline}`, padding: "0 0 12px 0" }}>{c}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>{row.map((cell, j) => <td key={j} style={{ fontSize: 13.5, padding: "13px 0", borderBottom: `1px solid ${C.hairline}`, color: C.text }}>{cell}</td>)}</tr>
        ))}
      </tbody>
    </table>
  );
}

export default function OperatorPortal() {
  const [tab, setTab] = useState("overview");
  const [operatorId, setOperatorId] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<"loading" | "live" | "demo">("loading");
  const [live, setLive] = useState<{ branches: any[]; fees: any[]; inspections: any[] }>({ branches: [], fees: [], inspections: [] });
  const navigate = useNavigate();

  useEffect(() => {
    if (isDemoMode()) {
      setDataSource("demo");
      return;
    }
    api
      .getMe()
      .then(async (me) => {
        if (!me.operatorId) {
          // Logged in, but not an operator account (e.g. commission staff
          // previewing this portal), legitimately nothing operator-specific to fetch.
          setDataSource("demo");
          return;
        }
        setOperatorId(me.operatorId);
        const [branches, fees, inspections] = await Promise.all([
          api.getOperatorBranches(me.operatorId),
          api.getOperatorFees(me.operatorId),
          api.getOperatorInspections(me.operatorId),
        ]);
        setLive({ branches, fees, inspections });
        setDataSource("live");
      })
      .catch(() => setDataSource("demo"));
  }, []);

  const branches = dataSource === "live" ? live.branches : DEMO.branches;
  const fees = dataSource === "live" ? live.fees.map((f) => ({ type: f.fee_type, amount_pesewas: f.amount_pesewas, due_date: f.due_date, status: f.status })) : DEMO.fees;
  const inspections = dataSource === "live" ? live.inspections : DEMO.inspections;
  const overdueCount = fees.filter((f: any) => f.status === "overdue").length;

  const logout = () => {
    clearToken();
    navigate("/login");
  };

  return (
    <div style={{ background: C.bgGradient, color: C.text, fontFamily: fontBody, minHeight: "100%", display: "flex" }}>
      <div style={{ width: 232, borderRight: `1px solid ${C.hairline}`, padding: "24px 14px", flexShrink: 0, display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "0 8px 22px 8px" }}>
          <div style={{ fontFamily: fontMono, fontSize: 10, color: C.faint, letterSpacing: "0.1em", textTransform: "uppercase" }}>Operator Portal</div>
          <div style={{ fontFamily: fontDisplay, fontSize: 17, fontWeight: 600, marginTop: 4 }}>{DEMO.name}</div>
          <div style={{ marginTop: 8 }}>
            <span style={{ fontFamily: fontMono, fontSize: 9.5, color: dataSource === "live" ? C.green : C.gold, background: dataSource === "live" ? C.greenDim : C.goldDim, borderRadius: 3, padding: "2px 6px" }}>
              {dataSource === "loading" ? "CONNECTING…" : dataSource === "live" ? "LIVE ACCOUNT" : isDemoMode() ? "DEMO MODE" : "DEMO DATA"}
            </span>
          </div>
        </div>
        <nav className="flex flex-col gap-1">
          {NAV.map((n) => {
            const Icon = n.icon;
            const active = tab === n.key;
            return (
              <button key={n.key} onClick={() => setTab(n.key)} className="flex items-center gap-2.5" style={{ textAlign: "left", fontFamily: fontBody, fontSize: 13.5, fontWeight: active ? 600 : 400, color: active ? C.text : C.muted, background: active ? C.panelRaised : "transparent", border: active ? `1px solid ${C.hairlineBright}` : "1px solid transparent", borderRadius: 6, padding: "10px 11px", cursor: "pointer" }}>
                <Icon size={15} color={active ? C.gold : C.faint} strokeWidth={2} />
                {n.label}
              </button>
            );
          })}
        </nav>
        <button onClick={logout} className="flex items-center gap-2.5" style={{ marginTop: "auto", textAlign: "left", fontFamily: fontBody, fontSize: 13, color: C.faint, background: "transparent", border: "none", padding: "10px 11px", cursor: "pointer" }}>
          <LogOut size={14} /> Sign out
        </button>
      </div>

      <div style={{ flex: 1, padding: 30, overflowY: "auto" }}>
        {dataSource === "demo" && !operatorId && !isDemoMode() && (
          <div style={{ background: C.goldDim, border: `1px solid ${C.gold}55`, borderRadius: 8, padding: "10px 16px", fontSize: 12.5, color: C.gold, marginBottom: 18 }}>
            Showing demo data. This account isn't linked to an operator record (or none exists yet), real branches, fees, and inspections appear automatically once an operator_user account is set up.
          </div>
        )}
        {isDemoMode() && (
          <div style={{ background: C.goldDim, border: `1px solid ${C.gold}55`, borderRadius: 8, padding: "10px 16px", fontSize: 12.5, color: C.gold, marginBottom: 18 }}>
            You're browsing a demo, no real account, no backend calls. Click "Sign out" to leave.
          </div>
        )}

        {tab === "overview" && (
          <div className="flex flex-col gap-4">
            <div style={{ background: `linear-gradient(135deg, ${C.panelRaised}, ${C.panel})`, border: `1px solid ${C.hairlineBright}`, borderRadius: 10, padding: 24 }}>
              <div className="flex items-center gap-2 mb-4">
                <ShieldCheck size={16} color={C.green} />
                <span style={{ fontFamily: fontMono, fontSize: 10.5, color: C.faint, letterSpacing: "0.1em", textTransform: "uppercase" }}>License status</span>
              </div>
              <div className="flex flex-wrap gap-8">
                <div><div style={{ fontFamily: fontMono, fontSize: 10.5, color: C.faint, letterSpacing: "0.08em", textTransform: "uppercase" }}>License number</div><div style={{ fontFamily: fontMono, fontSize: 19, marginTop: 5 }}>{DEMO.licenseNumber}</div></div>
                <div><div style={{ fontFamily: fontMono, fontSize: 10.5, color: C.faint, letterSpacing: "0.08em", textTransform: "uppercase" }}>Status</div><div style={{ marginTop: 7 }}><StatusPill status={DEMO.status} /></div></div>
                <div><div style={{ fontFamily: fontMono, fontSize: 10.5, color: C.faint, letterSpacing: "0.08em", textTransform: "uppercase" }}>Expires</div><div style={{ fontFamily: fontMono, fontSize: 19, marginTop: 5 }}>{DEMO.expiryDate}</div></div>
              </div>
            </div>

            {overdueCount > 0 && (
              <div className="flex items-center gap-3" style={{ background: C.redDim, border: `1px solid ${C.red}55`, borderRadius: 10, padding: "16px 20px", fontSize: 13.5 }}>
                <AlertTriangle size={18} color={C.red} />
                <div><strong>{overdueCount} payment{overdueCount > 1 ? "s" : ""} overdue.</strong> Settle outstanding fees to avoid suspension.</div>
              </div>
            )}

            <div className="grid gap-3.5" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
              <SectionCard title="Branches" icon={Building2}>
                <div style={{ fontFamily: fontMono, fontSize: 30, fontWeight: 600 }}>{branches.length}</div>
                <div style={{ fontSize: 12.5, color: C.muted, marginTop: 4 }}>{branches.filter((b: any) => b.status === "active").length} active</div>
              </SectionCard>
              <SectionCard title="Open incidents" icon={AlertTriangle}>
                <div style={{ fontFamily: fontMono, fontSize: 30, fontWeight: 600 }}>{DEMO.incidents.filter((i) => i.status === "open").length}</div>
                <div style={{ fontSize: 12.5, color: C.muted, marginTop: 4 }}>of {DEMO.incidents.length} total this quarter</div>
              </SectionCard>
              <SectionCard title="Next inspection" icon={ClipboardCheck}>
                <div style={{ fontFamily: fontMono, fontSize: 17, fontWeight: 600 }}>{inspections.find((i: any) => i.status === "scheduled")?.scheduled_at?.slice(0, 10) || "—"}</div>
              </SectionCard>
            </div>
          </div>
        )}

        {tab === "branches" && (
          <SectionCard title="Branches" icon={Building2} action={<PrimaryButton icon={Plus}>Add branch</PrimaryButton>}>
            <Table columns={["Branch", "Region", "Status"]} rows={branches.map((b: any) => [b.branch_name, b.region, <StatusPill status={b.status} />])} />
          </SectionCard>
        )}

        {tab === "reports" && (
          <SectionCard title="Reports" icon={FileText} action={<PrimaryButton icon={Plus}>Submit report</PrimaryButton>}>
            <Table columns={["Type", "Period", "Submitted", "Status"]} rows={DEMO.reports.map((r) => [r.type, r.period, r.submitted, <StatusPill status={r.status} />])} />
          </SectionCard>
        )}

        {tab === "fees" && (
          <SectionCard title="Fees & payments" icon={Landmark}>
            <Table
              columns={["Type", "Amount", "Due", "Status"]}
              rows={fees.map((f: any) => [
                f.type, <span style={{ fontFamily: fontMono }}>{fmtGHS(f.amount_pesewas)}</span>, f.due_date?.slice(0, 10),
                <div className="flex items-center gap-3"><StatusPill status={f.status} />{f.status !== "paid" && <PrimaryButton icon={ArrowRight}>Pay now</PrimaryButton>}</div>,
              ])}
            />
          </SectionCard>
        )}

        {tab === "incidents" && (
          <SectionCard title="Incidents" icon={AlertTriangle} action={<PrimaryButton icon={Plus}>Report incident</PrimaryButton>}>
            <Table columns={["Category", "Severity", "Date", "Status"]} rows={DEMO.incidents.map((i) => [i.category, i.severity, i.date, <StatusPill status={i.status} />])} />
          </SectionCard>
        )}

        {tab === "inspections" && (
          <SectionCard title="Inspections" icon={ClipboardCheck}>
            <Table
              columns={["Branch", "Date", "Status"]}
              rows={inspections.map((i: any) => [i.branch || i.branch_id || "—", (i.scheduled_at || i.date)?.slice(0, 10), <StatusPill status={i.status} />])}
            />
          </SectionCard>
        )}
      </div>
    </div>
  );
}
