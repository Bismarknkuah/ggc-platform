import React, { useState, useRef, useEffect } from "react";
import { QrCode, ClipboardCheck, PenLine, CheckCircle2, ChevronLeft, MapPin, Wifi, WifiOff, XCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { api, clearToken, isDemoMode } from "../lib/api";

const C = {
  bgGradient: "linear-gradient(180deg, #0B1220 0%, #0A0F1A 100%)",
  panel: "#121A2C", panelRaised: "#161F35", hairline: "#232E47", hairlineBright: "#33415F",
  text: "#EDF0F7", muted: "#8B96AC", faint: "#5B6780",
  gold: "#E0B33C", goldDim: "#332C1C", red: "#D65950", redDim: "#33211F", green: "#4CA574", greenDim: "#182A20",
};
const fontDisplay = "'IBM Plex Sans Condensed', 'Arial Narrow', sans-serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

const todaysInspections = [
  { id: "1", operator: "Golden Coast Gaming Ltd", branch: "Osu Flagship", time: "09:30", status: "pending", licenseNumber: "GGC-CAS-2026-4417" },
  { id: "2", operator: "Volta Star Casino", branch: "Ho Central", time: "13:00", status: "pending", licenseNumber: "GGC-CAS-2025-0091" },
  { id: "3", operator: "NalaBet Ghana", branch: "Tema Retail Shop", time: "16:00", status: "completed", licenseNumber: "GGC-SPT-2025-0033" },
];
const checklistTemplate = [
  { id: "c1", text: "License certificate displayed and QR-verifiable" },
  { id: "c2", text: "Age verification process observed at entry" },
  { id: "c3", text: "Self-exclusion check performed before play" },
  { id: "c4", text: "Responsible gambling signage visible" },
  { id: "c5", text: "Gaming machines match licensed inventory" },
  { id: "c6", text: "Fire safety / emergency exits clear" },
];

function TopBar({ title, onBack }: { title: string; onBack?: () => void }) {
  return (
    <div className="flex items-center gap-3" style={{ padding: "15px 16px", borderBottom: `1px solid ${C.hairline}`, background: C.panel }}>
      {onBack && <button onClick={onBack} style={{ background: "none", border: "none", color: C.gold, cursor: "pointer", padding: 0, display: "flex" }}><ChevronLeft size={20} /></button>}
      <div style={{ fontFamily: fontDisplay, fontSize: 16.5, fontWeight: 600 }}>{title}</div>
    </div>
  );
}

function OfflineBadge({ online }: { online: boolean }) {
  return (
    <div className="flex items-center gap-1.5" style={{ fontFamily: fontMono, fontSize: 10.5, color: online ? C.green : C.gold, background: online ? C.greenDim : C.goldDim, borderRadius: 4, padding: "4px 9px" }}>
      {online ? <Wifi size={11} /> : <WifiOff size={11} />}
      {online ? "SYNCED" : "OFFLINE · QUEUED"}
    </div>
  );
}

function StatusPill({ status }: { status: string }) {
  const map: Record<string, [string, string, string]> = { pending: [C.gold, C.goldDim, "Scheduled"], completed: [C.green, C.greenDim, "Completed"] };
  const [fg, bgc, label] = map[status] || [C.muted, C.panelRaised, status];
  return <span style={{ fontFamily: fontMono, fontSize: 10.5, color: fg, background: bgc, borderRadius: 4, padding: "3px 8px" }}>{label}</span>;
}

function BigButton({ children, onClick, variant = "primary", disabled, icon: Icon }: any) {
  const styles: any = {
    primary: { background: `linear-gradient(160deg, #EDC358, ${C.gold})`, color: "#171208" },
    outline: { background: "transparent", color: C.text, border: `1px solid ${C.hairlineBright}` },
  };
  return (
    <button onClick={onClick} disabled={disabled} className="flex items-center justify-center gap-2" style={{ fontFamily: fontBody, fontSize: 14.5, fontWeight: 600, border: "none", borderRadius: 8, padding: "15px 18px", width: "100%", cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.4 : 1, ...styles[variant] }}>
      {Icon && <Icon size={16} strokeWidth={2.3} />}
      {children}
    </button>
  );
}

// Scan is simulated (a real device camera + QR decode is a mobile-app-only
// capability this web build can't provide), but the verification itself is
// real: it calls the same public GET /public/verify/:licenseNumber the
// Public Portal uses, against the license number of the inspection selected
// on the home screen.
function ScanScreen({ licenseNumber, onVerified, onFailed }: { licenseNumber: string; onVerified: (license: any) => void; onFailed: (msg: string) => void }) {
  const [scanning, setScanning] = useState(false);

  const runScan = async () => {
    setScanning(true);
    if (isDemoMode()) {
      // Real network calls are disabled in demo mode (see lib/api.ts),
      // simulate what a genuine verification response looks like instead
      // of letting this read as a failure, which it isn't.
      await new Promise((r) => setTimeout(r, 900));
      onVerified({
        registered_name: "Demo Gaming Operator Ltd",
        license_number: licenseNumber,
        status: "active",
        expiry_date: "2027-03-14",
      });
      setScanning(false);
      return;
    }
    try {
      const res = await api.verifyLicense(licenseNumber);
      await new Promise((r) => setTimeout(r, 500)); // brief pause so the scan animation reads as real
      if (res.verified) onVerified(res.license);
      else onFailed(res.message || "License could not be verified.");
    } catch {
      onFailed("Couldn't reach the Commission database to verify this license.");
    } finally {
      setScanning(false);
    }
  };

  return (
    <div style={{ padding: 20, display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
      <div style={{ width: "100%", aspectRatio: "1", background: `linear-gradient(160deg, ${C.panelRaised}, ${C.panel})`, border: `1px solid ${C.hairlineBright}`, borderRadius: 12, display: "flex", alignItems: "center", justifyContent: "center", position: "relative", overflow: "hidden" }}>
        <div style={{ width: "70%", height: "70%", border: `2px solid ${scanning ? C.gold : C.faint}`, borderRadius: 10, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <QrCode size={40} color={scanning ? C.gold : C.faint} strokeWidth={1.3} />
          {scanning && <div style={{ position: "absolute", left: 0, right: 0, height: 2, background: C.gold, top: "50%", boxShadow: `0 0 10px ${C.gold}` }} />}
        </div>
        <div style={{ position: "absolute", bottom: 14, fontFamily: fontMono, fontSize: 11, color: C.faint }}>{scanning ? "Verifying with commission database…" : "Point camera at license QR code"}</div>
      </div>
      <BigButton icon={QrCode} onClick={runScan} disabled={scanning}>
        {scanning ? "Checking…" : `Simulate scan, ${licenseNumber}`}
      </BigButton>
    </div>
  );
}

function SignaturePad({ onCapture }: { onCapture: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);

  useEffect(() => {
    const ctx = canvasRef.current!.getContext("2d")!;
    ctx.strokeStyle = C.text;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
  }, []);

  const pos = (e: any) => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const point = e.touches ? e.touches[0] : e;
    return { x: point.clientX - rect.left, y: point.clientY - rect.top };
  };
  const start = (e: any) => { drawing.current = true; const ctx = canvasRef.current!.getContext("2d")!; const { x, y } = pos(e); ctx.beginPath(); ctx.moveTo(x, y); };
  const move = (e: any) => { if (!drawing.current) return; e.preventDefault(); const ctx = canvasRef.current!.getContext("2d")!; const { x, y } = pos(e); ctx.lineTo(x, y); ctx.stroke(); setHasSignature(true); };
  const end = () => { drawing.current = false; };
  const clear = () => { const canvas = canvasRef.current!; canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height); setHasSignature(false); };

  return (
    <div>
      <div className="flex items-center gap-1.5" style={{ fontFamily: fontMono, fontSize: 10.5, color: C.faint, letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 8 }}>
        <PenLine size={11} /> Operator representative signature
      </div>
      <canvas ref={canvasRef} width={320} height={140} style={{ width: "100%", height: 140, background: C.panelRaised, border: `1px dashed ${C.hairlineBright}`, borderRadius: 8, touchAction: "none" }} onMouseDown={start} onMouseMove={move} onMouseUp={end} onMouseLeave={end} onTouchStart={start} onTouchMove={move} onTouchEnd={end} />
      <div className="flex gap-2 mt-2 mb-3">
        <button onClick={clear} style={{ background: "none", border: "none", color: C.faint, fontSize: 12, cursor: "pointer", padding: 0 }}>Clear</button>
      </div>
      <BigButton disabled={!hasSignature} onClick={onCapture} icon={CheckCircle2}>Confirm & submit</BigButton>
    </div>
  );
}

function ChecklistScreen({ onDone }: { onDone: (failCount: number) => void }) {
  const [results, setResults] = useState<Record<string, string>>({});
  const allAnswered = checklistTemplate.every((c) => results[c.id]);
  const failCount = Object.values(results).filter((r) => r === "fail").length;
  const setResult = (id: string, val: string) => setResults((r) => ({ ...r, [id]: val }));

  return (
    <div style={{ padding: 16 }}>
      <div className="flex flex-col gap-3">
        {checklistTemplate.map((item) => (
          <div key={item.id} style={{ background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 8, padding: 15 }}>
            <div style={{ fontSize: 13.5, marginBottom: 11 }}>{item.text}</div>
            <div className="flex gap-2">
              {["pass", "fail", "na"].map((opt) => {
                const active = results[item.id] === opt;
                const colorMap: any = { pass: C.green, fail: C.red, na: C.faint };
                return (
                  <button key={opt} onClick={() => setResult(item.id, opt)} style={{ flex: 1, fontFamily: fontMono, fontSize: 11.5, textTransform: "uppercase", padding: "9px 0", borderRadius: 6, border: `1px solid ${active ? colorMap[opt] : C.hairline}`, background: active ? colorMap[opt] + "22" : "transparent", color: active ? colorMap[opt] : C.muted, cursor: "pointer" }}>
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 18 }}>
        {failCount > 0 && <div className="flex items-center gap-2" style={{ fontFamily: fontMono, fontSize: 12, color: C.red, marginBottom: 12 }}>{failCount} item{failCount > 1 ? "s" : ""} failed, a violation notice will be generated.</div>}
        <BigButton disabled={!allAnswered} onClick={() => onDone(failCount)}>{allAnswered ? "Continue to sign-off" : `Answer ${checklistTemplate.length - Object.keys(results).length} more item(s)`}</BigButton>
      </div>
    </div>
  );
}

export default function MobileInspectorApp() {
  const [screen, setScreen] = useState("home");
  const [activeInspection, setActiveInspection] = useState<any>(null);
  const [verifiedLicense, setVerifiedLicense] = useState<any>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [online, setOnline] = useState(true);
  const [gps] = useState({ lat: 5.5603, lng: -0.187 });
  const navigate = useNavigate();

  const openInspection = (insp: any) => { setActiveInspection(insp); setVerifyError(null); setScreen("scan"); };

  return (
    <div style={{ background: C.bgGradient, color: C.text, fontFamily: fontBody, maxWidth: 380, margin: "0 auto", minHeight: "100%", display: "flex", flexDirection: "column" }}>
      <div className="flex items-center justify-between" style={{ padding: "9px 16px", background: C.panelRaised }}>
        <button onClick={() => { clearToken(); navigate("/login"); }} style={{ background: "none", border: "none", color: C.faint, fontSize: 10, fontFamily: fontMono, cursor: "pointer" }}>GGC INSPECTOR · SIGN OUT</button>
        <div className="flex items-center gap-2">
          <button onClick={() => setOnline((o) => !o)} style={{ background: "none", border: "none", color: C.faint, fontSize: 9.5, fontFamily: fontMono, cursor: "pointer", textDecoration: "underline" }}>toggle</button>
          <OfflineBadge online={online} />
        </div>
      </div>

      {screen === "home" && (
        <>
          <TopBar title="Today's inspections" />
          <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            {todaysInspections.map((insp) => (
              <button key={insp.id} onClick={() => insp.status !== "completed" && openInspection(insp)} style={{ textAlign: "left", background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 8, padding: 15, cursor: insp.status === "completed" ? "default" : "pointer" }}>
                <div className="flex items-center justify-between mb-1.5">
                  <span style={{ fontFamily: fontMono, fontSize: 13 }}>{insp.time}</span>
                  <StatusPill status={insp.status} />
                </div>
                <div style={{ fontSize: 14.5, fontWeight: 600 }}>{insp.operator}</div>
                <div style={{ fontSize: 12.5, color: C.muted }}>{insp.branch}</div>
              </button>
            ))}
          </div>
          <div className="flex items-center justify-center gap-1.5" style={{ padding: 16, marginTop: "auto", fontFamily: fontMono, fontSize: 10.5, color: C.faint }}>
            <MapPin size={11} /> {gps.lat.toFixed(4)}, {gps.lng.toFixed(4)}
          </div>
        </>
      )}

      {screen === "scan" && activeInspection && (
        <>
          <TopBar title="Verify license" onBack={() => setScreen("home")} />
          <div style={{ padding: "16px 16px 0" }}>
            <div style={{ fontSize: 13.5, color: C.muted }}>{activeInspection.operator} · {activeInspection.branch}</div>
          </div>
          <ScanScreen
            licenseNumber={activeInspection.licenseNumber}
            onVerified={(license) => { setVerifiedLicense(license); setScreen("verified"); }}
            onFailed={(msg) => { setVerifyError(msg); setScreen("verify_failed"); }}
          />
        </>
      )}

      {screen === "verify_failed" && (
        <>
          <TopBar title="Verification failed" onBack={() => setScreen("scan")} />
          <div style={{ padding: 20 }}>
            <div className="flex items-start gap-3" style={{ background: C.redDim, border: `1px solid ${C.red}55`, borderRadius: 10, padding: 17, marginBottom: 20 }}>
              <XCircle size={20} color={C.red} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ fontSize: 13.5 }}>{verifyError}</div>
            </div>
            <BigButton variant="outline" onClick={() => setScreen("scan")}>Try again</BigButton>
          </div>
        </>
      )}

      {screen === "verified" && (
        <>
          <TopBar title="License verified" onBack={() => setScreen("scan")} />
          <div style={{ padding: 20 }}>
            <div className="flex items-start gap-3" style={{ background: C.greenDim, border: `1px solid ${C.green}55`, borderRadius: 10, padding: 17, marginBottom: 20 }}>
              <CheckCircle2 size={20} color={C.green} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <div style={{ fontFamily: fontMono, fontSize: 11, color: C.green, marginBottom: 6 }}>
                  MATCH CONFIRMED{isDemoMode() ? ", DEMO" : ", LIVE VERIFICATION"}
                </div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>{verifiedLicense?.registered_name || activeInspection?.operator}</div>
                <div style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>
                  License {verifiedLicense?.license_number} · {verifiedLicense?.status} · Expires {verifiedLicense?.expiry_date?.slice(0, 10)}
                </div>
              </div>
            </div>
            <BigButton icon={ClipboardCheck} onClick={() => setScreen("checklist")}>Begin checklist</BigButton>
          </div>
        </>
      )}

      {screen === "checklist" && (
        <>
          <TopBar title="Inspection checklist" onBack={() => setScreen("verified")} />
          <ChecklistScreen onDone={(failCount) => { setActiveInspection((a: any) => ({ ...a, failCount })); setScreen("signoff"); }} />
        </>
      )}

      {screen === "signoff" && (
        <>
          <TopBar title="Sign-off" onBack={() => setScreen("checklist")} />
          <div style={{ padding: 16 }}>
            {activeInspection?.failCount > 0 && (
              <div style={{ background: C.redDim, border: `1px solid ${C.red}55`, borderRadius: 8, padding: 15, marginBottom: 16, fontSize: 13 }}>
                A violation notice for {activeInspection.failCount} failed item(s) will be attached to this inspection record.
              </div>
            )}
            <SignaturePad onCapture={() => setScreen("done")} />
          </div>
        </>
      )}

      {screen === "done" && (
        <div style={{ padding: 30, display: "flex", flexDirection: "column", alignItems: "center", gap: 16, textAlign: "center" }}>
          <div style={{ width: 60, height: 60, borderRadius: "50%", background: C.greenDim, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <CheckCircle2 size={30} color={C.green} strokeWidth={1.8} />
          </div>
          <div style={{ fontFamily: fontDisplay, fontSize: 18, fontWeight: 600 }}>Inspection recorded</div>
          <div style={{ fontSize: 13, color: C.muted }}>{online ? "Synced to the Commission database." : "Saved on device, will sync automatically once you're back online."}</div>
          <div style={{ width: "100%" }}>
            <BigButton variant="outline" onClick={() => { setScreen("home"); setActiveInspection(null); setVerifiedLicense(null); }}>Back to today's list</BigButton>
          </div>
        </div>
      )}
    </div>
  );
}
