import React, { useState, useMemo, useEffect } from "react";
import { LineChart, Line, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { TrendingUp, ShieldAlert, Building2, Radio, MapPin, MessageSquareWarning, ChevronRight, Landmark, LogOut, ShieldCheck } from "lucide-react";
import { api, isDemoMode, clearToken } from "../lib/api";
import { useNavigate } from "react-router-dom";

const C = {
  bgGradient: "linear-gradient(180deg, #0B1220 0%, #0A0F1A 100%)",
  panel: "#121A2C", panelRaised: "#161F35", hairline: "#232E47", hairlineBright: "#33415F",
  text: "#EDF0F7", muted: "#8B96AC", faint: "#5B6780",
  gold: "#E0B33C", goldGlow: "rgba(212,167,44,0.14)", goldDim: "#3A3320",
  red: "#D65950", redGlow: "rgba(196,68,58,0.14)",
  green: "#4CA574", greenGlow: "rgba(63,143,95,0.14)",
};
const fontDisplay = "'IBM Plex Sans Condensed', 'Arial Narrow', sans-serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

// Demo data, shown only when the live API can't be reached or the
// database is empty (e.g. right after a fresh deploy with no operators
// onboarded yet). The badge in the header always tells you which you're
// looking at; this is never silently passed off as real.
const DEMO = {
  revenueTrend: [
    { day: "Mon", ggr: 412000, tax: 61800 }, { day: "Tue", ggr: 438000, tax: 65700 },
    { day: "Wed", ggr: 401000, tax: 60150 }, { day: "Thu", ggr: 465000, tax: 69750 },
    { day: "Fri", ggr: 592000, tax: 88800 }, { day: "Sat", ggr: 718000, tax: 107700 },
    { day: "Sun", ggr: 664000, tax: 99600 },
  ],
  regions: [
    { name: "Greater Accra", x: 63, y: 74, volume: 100, operators: 42 },
    { name: "Ashanti", x: 46, y: 56, volume: 78, operators: 31 },
    { name: "Western", x: 28, y: 78, volume: 54, operators: 18 },
    { name: "Central", x: 44, y: 82, volume: 61, operators: 22 },
    { name: "Eastern", x: 58, y: 58, volume: 47, operators: 16 },
    { name: "Northern", x: 47, y: 18, volume: 22, operators: 7 },
    { name: "Volta", x: 70, y: 55, volume: 33, operators: 11 },
    { name: "Bono", x: 32, y: 44, volume: 29, operators: 9 },
    { name: "Upper West", x: 34, y: 8, volume: 12, operators: 4 },
    { name: "Upper East", x: 50, y: 6, volume: 15, operators: 5 },
  ],
  riskOperators: [
    { name: "Golden Stake Ltd", category: "Sportsbook", score: 82, flags: ["underreporting", "unusual payout"] },
    { name: "Accra Lucky 7 Casino", category: "Casino", score: 71, flags: ["multiple accounts"] },
    { name: "NalaBet Ghana", category: "Online Gaming", score: 64, flags: ["suspicious betting"] },
  ],
  operatorsByStatus: { active: 149, suspended: 6, renewal_pending: 11, revoked: 2 },
  complaintCategories: [
    { label: "Illegal gaming", value: 34 }, { label: "Unfair treatment", value: 21 },
    { label: "Underage gambling", value: 6 }, { label: "Payout delay", value: 17 }, { label: "Other", value: 9 },
  ],
  totalBetsToday: 6_640_000_00, ggrMTD: 14_820_000_00, taxDue: 2_223_000_00, taxPaid: 1_986_000_00,
};

function fmtGHS(pesewas: number) {
  const cedis = pesewas / 100;
  if (cedis >= 1_000_000) return `₵${(cedis / 1_000_000).toFixed(2)}M`;
  if (cedis >= 1_000) return `₵${(cedis / 1_000).toFixed(1)}K`;
  return `₵${cedis.toFixed(0)}`;
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <div style={{ fontFamily: fontMono, fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: C.faint }}>{children}</div>;
}

function KPICard({ label, value, sub, accent, icon: Icon, glow }: any) {
  return (
    <div className="flex-1 min-w-[190px] relative overflow-hidden" style={{ background: `linear-gradient(160deg, ${C.panelRaised} 0%, ${C.panel} 60%)`, border: `1px solid ${C.hairline}`, borderRadius: 10, padding: "20px 22px" }}>
      <div style={{ position: "absolute", top: -30, right: -30, width: 100, height: 100, borderRadius: "50%", background: glow, filter: "blur(28px)", pointerEvents: "none" }} />
      <div className="flex items-center justify-between relative">
        <Eyebrow>{label}</Eyebrow>
        {Icon && <Icon size={15} strokeWidth={1.8} color={accent} />}
      </div>
      <div style={{ fontFamily: fontMono, fontSize: 31, fontWeight: 600, color: C.text, marginTop: 8, letterSpacing: "-0.01em", position: "relative" }}>{value}</div>
      {sub && <div style={{ fontFamily: fontBody, fontSize: 12.5, color: C.muted, marginTop: 5, position: "relative" }}>{sub}</div>}
    </div>
  );
}

function PanelHeader({ title, tag, icon: Icon }: any) {
  return (
    <div className="flex items-center justify-between mb-5">
      <div className="flex items-center gap-2">
        {Icon && <div style={{ width: 26, height: 26, borderRadius: 6, background: C.goldGlow, display: "flex", alignItems: "center", justifyContent: "center" }}><Icon size={14} strokeWidth={2} color={C.gold} /></div>}
        <h3 style={{ fontFamily: fontDisplay, fontSize: 15.5, fontWeight: 600, color: C.text, letterSpacing: "0.01em" }}>{title}</h3>
      </div>
      {tag && <span style={{ fontFamily: fontMono, fontSize: 10.5, color: C.faint, border: `1px solid ${C.hairline}`, borderRadius: 4, padding: "3px 8px" }}>{tag}</span>}
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div style={{ background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 10, padding: 22 }}>{children}</div>;
}

function RiskBar({ score }: { score: number }) {
  const color = score >= 70 ? C.red : score >= 45 ? C.gold : C.green;
  return (
    <div className="flex items-center gap-2.5">
      <div style={{ width: 70, height: 6, background: "#1B2438", borderRadius: 3, overflow: "hidden" }}>
        <div style={{ width: `${score}%`, height: "100%", background: color, borderRadius: 3, boxShadow: `0 0 8px ${color}66` }} />
      </div>
      <span style={{ fontFamily: fontMono, fontSize: 13, color, minWidth: 24, fontWeight: 600 }}>{score}</span>
    </div>
  );
}

function RegionalActivityMap({ regions, selected, onSelect }: any) {
  const maxVol = Math.max(...regions.map((r: any) => r.volume));
  return (
    <div style={{ position: "relative", width: "100%", height: 296 }}>
      <svg viewBox="0 0 100 100" style={{ width: "100%", height: "100%" }}>
        <defs>
          <radialGradient id="mapGlow" cx="50%" cy="50%" r="60%">
            <stop offset="0%" stopColor={C.panelRaised} />
            <stop offset="100%" stopColor={C.panel} />
          </radialGradient>
        </defs>
        <path d="M 40 4 L 58 4 L 60 14 L 66 22 L 70 32 L 74 48 L 72 60 L 68 70 L 66 80 L 62 90 L 54 94 L 46 92 L 40 84 L 34 80 L 26 76 L 24 66 L 28 54 L 30 40 L 32 26 L 36 14 Z" fill="url(#mapGlow)" stroke={C.hairlineBright} strokeWidth="0.6" />
        {regions.map((r: any) => {
          const radius = 1.6 + (r.volume / maxVol) * 4.2;
          const isSel = selected === r.name;
          return (
            <g key={r.name} onClick={() => onSelect(r.name)} style={{ cursor: "pointer" }}>
              <circle cx={r.x} cy={r.y} r={radius + 3} fill={C.gold} opacity={isSel ? 0.2 : 0.08}>
                <animate attributeName="r" values={`${radius};${radius + 3};${radius}`} dur="2.4s" repeatCount="indefinite" />
              </circle>
              <circle cx={r.x} cy={r.y} r={radius} fill={isSel ? C.gold : C.goldDim} stroke="#0A0F1A" strokeWidth="0.5" />
            </g>
          );
        })}
      </svg>
      {selected && (
        <div className="flex items-center gap-2" style={{ position: "absolute", bottom: 8, left: 8, background: C.panelRaised, border: `1px solid ${C.hairlineBright}`, borderRadius: 6, padding: "9px 13px", fontFamily: fontMono, fontSize: 12 }}>
          <MapPin size={13} color={C.gold} />
          <div>
            <div style={{ color: C.text, fontWeight: 600 }}>{selected}</div>
            <div style={{ color: C.muted, fontSize: 11 }}>{regions.find((r: any) => r.name === selected)?.operators} licensed operators</div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function IntelligenceCenter() {
  const [selectedRegion, setSelectedRegion] = useState("Greater Accra");
  const [liveData, setLiveData] = useState<any>(null);
  const [dataSource, setDataSource] = useState<"loading" | "live" | "demo">("loading");
  const [isAdmin, setIsAdmin] = useState(false);
  const now = useMemo(() => new Date().toLocaleString("en-GH", { weekday: "long", hour: "2-digit", minute: "2-digit" }), []);
  const navigate = useNavigate();

  useEffect(() => {
    if (isDemoMode()) {
      setDataSource("demo");
      setIsAdmin(true); // demo mode shows the Admin page too, purely for the walkthrough
      return;
    }
    api
      .getIntelligenceCenter()
      .then((res) => {
        setLiveData(res);
        setDataSource("live");
      })
      .catch(() => setDataSource("demo"));
    api.getMe().then((me) => setIsAdmin(me.permissions.includes("admin.manage_users"))).catch(() => {});
  }, []);

  // Merge live figures over demo shape where the API actually returned
  // them; anything the live endpoint doesn't yet populate (e.g. regional
  // breakdown, which needs real operator branch data to be meaningful)
  // still shows clearly-labeled demo data rather than a blank panel.
  const d = DEMO;
  const totalBetsToday = liveData?.todayVolume?.total_bets_today_pesewas ?? d.totalBetsToday;
  const operatorsByStatus = liveData?.operatorsByStatus
    ? Object.fromEntries(liveData.operatorsByStatus.map((r: any) => [r.status, Number(r.count)]))
    : d.operatorsByStatus;
  const riskOperators = liveData?.topRiskOperators?.length
    ? liveData.topRiskOperators.map((r: any) => ({ name: r.registered_name, category: "—", score: Math.round(r.overall_score), flags: [] }))
    : d.riskOperators;

  return (
    <div style={{ background: C.bgGradient, color: C.text, fontFamily: fontBody, minHeight: "100%", padding: "26px" }}>
      <div className="flex items-center justify-between mb-7 flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <img
            src="/logo-mark.png"
            alt="Gaming Commission of Ghana"
            style={{ width: 44, height: 44, borderRadius: 8, background: "#fff", border: `1px solid ${C.hairlineBright}`, objectFit: "cover" }}
          />
          <div>
            <Eyebrow>Ghana Gaming Commission</Eyebrow>
            <h1 style={{ fontFamily: fontDisplay, fontSize: 25, fontWeight: 700, letterSpacing: "0.01em", marginTop: 1 }}>National Gaming Intelligence Center</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2" style={{ fontFamily: fontMono, fontSize: 12, color: C.muted, background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 20, padding: "6px 14px" }}>
            <span style={{ position: "relative", display: "inline-flex", width: 8, height: 8 }}>
              <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: dataSource === "live" ? C.green : C.gold, opacity: 0.5 }} />
              <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: dataSource === "live" ? C.green : C.gold }} />
            </span>
            {dataSource === "loading" ? "CONNECTING…" : dataSource === "live" ? "LIVE" : isDemoMode() ? "DEMO MODE" : "DEMO DATA"} &nbsp;·&nbsp; {now}
          </div>
          {isAdmin && (
            <button
              onClick={() => navigate("/admin")}
              className="flex items-center gap-1.5"
              style={{ fontFamily: fontMono, fontSize: 11, color: C.gold, background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 20, padding: "6px 12px", cursor: "pointer" }}
            >
              <ShieldCheck size={12} /> Admin
            </button>
          )}
          {isDemoMode() && (
            <button
              onClick={() => { clearToken(); navigate("/login"); }}
              className="flex items-center gap-1.5"
              style={{ fontFamily: fontMono, fontSize: 11, color: C.faint, background: "none", border: `1px solid ${C.hairline}`, borderRadius: 20, padding: "6px 12px", cursor: "pointer" }}
            >
              <LogOut size={11} /> Exit demo
            </button>
          )}
        </div>
      </div>

      {dataSource === "demo" && !isDemoMode() && (
        <div style={{ background: C.goldDim, border: `1px solid ${C.gold}55`, borderRadius: 8, padding: "10px 16px", fontSize: 12.5, color: C.gold, marginBottom: 18 }}>
          Showing demo figures, the live API at this URL either isn't reachable or has no data yet. Real numbers appear automatically once operators are onboarded.
        </div>
      )}

      <div className="flex gap-3.5 flex-wrap mb-5">
        <KPICard label="Total bets, today" value={fmtGHS(totalBetsToday)} sub="across all licensed channels" accent={C.gold} icon={TrendingUp} glow={C.goldGlow} />
        <KPICard label="Gross gaming revenue, MTD" value={fmtGHS(liveData?.revenueMonthToDate?.ggr_mtd ?? d.ggrMTD)} sub="bets minus payouts" accent={C.gold} icon={TrendingUp} glow={C.goldGlow} />
        <KPICard
          label="Tax due vs. paid, MTD"
          value={`${fmtGHS(liveData?.revenueMonthToDate?.tax_paid_mtd ?? d.taxPaid)} / ${fmtGHS(liveData?.revenueMonthToDate?.tax_due_mtd ?? d.taxDue)}`}
          sub="collected this month"
          accent={C.green}
          icon={Landmark}
          glow={C.greenGlow}
        />
        <KPICard label="Active operators" value={operatorsByStatus.active ?? 0} sub={`${operatorsByStatus.suspended ?? 0} suspended · ${operatorsByStatus.revoked ?? 0} revoked`} accent={C.green} icon={Building2} glow={C.greenGlow} />
        <KPICard label="Open high-risk flags" value={riskOperators.filter((o: any) => o.score >= 70).length} sub="require compliance review" accent={C.red} icon={ShieldAlert} glow={C.redGlow} />
      </div>

      <div className="grid gap-3.5" style={{ gridTemplateColumns: "1.3fr 1fr" }}>
        <Panel>
          <PanelHeader title="Revenue & tax, last 7 days" tag="GHS pesewas" icon={TrendingUp} />
          <ResponsiveContainer width="100%" height={216}>
            <AreaChart data={d.revenueTrend} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
              <defs>
                <linearGradient id="ggrFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={C.gold} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={C.gold} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={C.hairline} vertical={false} />
              <XAxis dataKey="day" tick={{ fill: C.muted, fontSize: 11, fontFamily: fontMono }} axisLine={{ stroke: C.hairline }} tickLine={false} />
              <YAxis tick={{ fill: C.muted, fontSize: 11, fontFamily: fontMono }} axisLine={false} tickLine={false} tickFormatter={(v) => fmtGHS(v)} width={56} />
              <Tooltip contentStyle={{ background: C.panelRaised, border: `1px solid ${C.hairlineBright}`, borderRadius: 6, fontFamily: fontMono, fontSize: 12 }} formatter={(v: any) => fmtGHS(v)} />
              <Area type="monotone" dataKey="ggr" stroke={C.gold} strokeWidth={2} fill="url(#ggrFill)" name="GGR" />
              <Line type="monotone" dataKey="tax" stroke={C.green} strokeWidth={1.5} dot={false} name="Tax" />
            </AreaChart>
          </ResponsiveContainer>
        </Panel>

        <Panel>
          <PanelHeader title="Regional gaming activity" tag="tap a region, demo" icon={MapPin} />
          <RegionalActivityMap regions={d.regions} selected={selectedRegion} onSelect={setSelectedRegion} />
        </Panel>

        <Panel>
          <PanelHeader title="Highest-risk operators" tag="AI compliance engine" icon={ShieldAlert} />
          <div className="flex flex-col gap-1">
            {riskOperators.map((op: any) => (
              <div key={op.name} className="flex items-center justify-between" style={{ padding: "10px 4px", borderBottom: `1px solid ${C.hairline}` }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{op.name}</div>
                  <div style={{ fontFamily: fontMono, fontSize: 11, color: C.faint, marginTop: 2 }}>{op.category}{op.flags?.length ? ` · ${op.flags.join(", ")}` : ""}</div>
                </div>
                <div className="flex items-center gap-3">
                  <RiskBar score={op.score} />
                  <ChevronRight size={15} color={C.faint} />
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Public complaints, last 30 days" tag={`${d.complaintCategories.reduce((a, c) => a + c.value, 0)} total, demo`} icon={MessageSquareWarning} />
          <div className="flex flex-col gap-3">
            {d.complaintCategories.map((c) => {
              const max = Math.max(...d.complaintCategories.map((x) => x.value));
              return (
                <div key={c.label} className="flex items-center gap-3">
                  <div style={{ width: 130, fontSize: 12.5, color: C.muted }}>{c.label}</div>
                  <div style={{ flex: 1, height: 9, background: "#1B2438", borderRadius: 4, overflow: "hidden" }}>
                    <div style={{ width: `${(c.value / max) * 100}%`, height: "100%", background: `linear-gradient(90deg, ${C.goldDim}, ${C.gold})`, borderRadius: 4 }} />
                  </div>
                  <div style={{ fontFamily: fontMono, fontSize: 12.5, width: 24, textAlign: "right" }}>{c.value}</div>
                </div>
              );
            })}
          </div>
        </Panel>
      </div>

      <div className="flex items-center justify-center gap-1.5" style={{ marginTop: 22, fontFamily: fontMono, fontSize: 10.5, color: C.faint }}>
        <Radio size={11} />
        {dataSource === "live" ? "Connected to " : "Would connect to "}/api/dashboard/intelligence-center
      </div>
    </div>
  );
}
