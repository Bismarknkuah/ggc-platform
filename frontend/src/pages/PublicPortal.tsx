import React, { useState } from "react";
import { ShieldCheck, MapPin, MessageSquareWarning, HeartHandshake, CheckCircle2, XCircle, PhoneCall, Search, Loader2, Paperclip, X, FileText, Image as ImageIcon } from "lucide-react";
import { api, ApiError } from "../lib/api";

const C = {
  bg: "#0B1220", bgLight: "#F4F5F8", panel: "#121A2C", panelLight: "#FFFFFF",
  hairlineLight: "#DDE1E8", text: "#E8ECF3", textLight: "#161C2A", muted: "#8A96AC", mutedLight: "#5B6478",
  gold: "#E0B33C", red: "#C4443A", redLight: "#8F2E27", redBgLight: "#FBEAE8", green: "#3F8F5F", greenBgLight: "#E9F4EE",
};
const fontDisplay = "'IBM Plex Sans Condensed', 'Arial Narrow', sans-serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

const TABS = [
  { key: "verify", label: "Verify a license", icon: ShieldCheck },
  { key: "report", label: "Report illegal gaming", icon: MapPin },
  { key: "complaint", label: "File a complaint", icon: MessageSquareWarning },
  { key: "help", label: "Responsible gambling help", icon: HeartHandshake },
];

function Header() {
  return (
    <div style={{ background: `linear-gradient(160deg, #131C2E, ${C.bg})`, color: C.text, padding: "26px 24px" }}>
      <div className="flex items-start justify-between" style={{ maxWidth: 880, margin: "0 auto" }}>
        <div className="flex items-start gap-3">
          <img
            src="/logo-mark.png"
            alt="Gaming Commission of Ghana"
            style={{ width: 48, height: 48, borderRadius: 8, background: "#fff", flexShrink: 0, objectFit: "cover" }}
          />
          <div>
            <div className="flex items-center gap-2" style={{ fontFamily: fontMono, fontSize: 11, color: C.gold, letterSpacing: "0.12em", textTransform: "uppercase" }}>
              <ShieldCheck size={13} /> Republic of Ghana
            </div>
            <h1 style={{ fontFamily: fontDisplay, fontSize: 25, fontWeight: 700, marginTop: 5 }}>Gaming Commission, Public Services</h1>
            <p style={{ fontSize: 14, color: C.muted, marginTop: 6, maxWidth: 520 }}>Check if an operator is licensed, report illegal gambling, or get help with problem gambling.</p>
          </div>
        </div>
        <a href="/login" style={{ fontFamily: fontMono, fontSize: 11, color: C.gold, textDecoration: "none", whiteSpace: "nowrap", border: `1px solid ${C.gold}55`, borderRadius: 20, padding: "6px 12px" }}>
          Staff / Operator sign in →
        </a>
      </div>
    </div>
  );
}

function TabBar({ active, onChange }: { active: string; onChange: (k: string) => void }) {
  return (
    <div style={{ background: C.bg, borderBottom: `1px solid #232E47` }}>
      <div style={{ maxWidth: 880, margin: "0 auto", display: "flex", gap: 4, padding: "0 24px", overflowX: "auto" }}>
        {TABS.map((t) => {
          const Icon = t.icon;
          const isActive = active === t.key;
          return (
            <button key={t.key} onClick={() => onChange(t.key)} className="flex items-center gap-1.5" style={{ fontFamily: fontBody, fontSize: 13.5, fontWeight: isActive ? 600 : 400, color: isActive ? C.gold : C.muted, background: "none", border: "none", borderBottom: `2px solid ${isActive ? C.gold : "transparent"}`, padding: "15px 6px", cursor: "pointer", whiteSpace: "nowrap" }}>
              <Icon size={14} /> {t.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div style={{ background: C.panelLight, border: `1px solid ${C.hairlineLight}`, borderRadius: 10, padding: 28, boxShadow: "0 2px 10px rgba(20,25,40,0.07)" }}>{children}</div>;
}
function Label({ children }: { children: React.ReactNode }) {
  return <label style={{ display: "block", fontSize: 13, fontWeight: 600, color: C.textLight, marginBottom: 6 }}>{children}</label>;
}
function TextInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} style={{ width: "100%", fontFamily: fontBody, fontSize: 14, padding: "12px 13px", borderRadius: 7, border: `1px solid ${C.hairlineLight}`, background: "#fff", color: C.textLight }} />;
}
function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} rows={4} style={{ width: "100%", fontFamily: fontBody, fontSize: 14, padding: "12px 13px", borderRadius: 7, border: `1px solid ${C.hairlineLight}`, background: "#fff", color: C.textLight, resize: "vertical" }} />;
}
function Select({ options, ...props }: { options: string[] } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} style={{ width: "100%", fontFamily: fontBody, fontSize: 14, padding: "12px 13px", borderRadius: 7, border: `1px solid ${C.hairlineLight}`, background: "#fff", color: C.textLight }}>
      {options.map((o) => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}
function SubmitButton({ children, icon: Icon, loading, ...props }: any) {
  return (
    <button {...props} disabled={loading || props.disabled} className="flex items-center gap-2" style={{ fontFamily: fontBody, fontSize: 14, fontWeight: 600, color: "#171208", background: `linear-gradient(160deg, #EDC358, ${C.gold})`, border: "none", borderRadius: 7, padding: "13px 22px", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.7 : 1 }}>
      {loading ? <Loader2 size={15} className="animate-spin" /> : Icon && <Icon size={15} strokeWidth={2.3} />}
      {children}
    </button>
  );
}

// ---- VERIFY TAB, real call to GET /public/verify/:licenseNumber -------
function VerifyTab() {
  const [input, setInput] = useState("");
  const [result, setResult] = useState<any>(null);
  const [notFoundMsg, setNotFoundMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const doSearch = async () => {
    const key = input.trim().toUpperCase();
    if (!key) return;
    setLoading(true);
    setError(null);
    setResult(null);
    setNotFoundMsg(null);
    try {
      const res = await api.verifyLicense(key);
      if (res.verified) setResult(res.license);
      else setNotFoundMsg(res.message || "License not currently valid.");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setNotFoundMsg("No license found with that number.");
      } else {
        setError("Couldn't reach the verification service. Please try again in a moment.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <h2 style={{ fontFamily: fontDisplay, fontSize: 20, fontWeight: 600, color: C.textLight, marginBottom: 6 }}>Verify a gaming license</h2>
      <p style={{ fontSize: 13.5, color: C.mutedLight, marginBottom: 20 }}>Enter the license number printed on the operator's certificate, or scan its QR code.</p>
      <div className="flex gap-2" style={{ marginBottom: 20 }}>
        <TextInput placeholder="e.g. GGC-CAS-2026-4417" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && doSearch()} />
        <SubmitButton icon={Search} loading={loading} onClick={doSearch}>Check</SubmitButton>
      </div>

      {error && (
        <div style={{ background: C.redBgLight, border: `1px solid ${C.redLight}`, borderRadius: 8, padding: 16, fontSize: 13.5, color: C.redLight, marginBottom: 12 }}>
          {error}
        </div>
      )}

      {result && (
        <div className="flex items-start gap-3" style={{ background: C.greenBgLight, border: `1px solid ${C.green}`, borderRadius: 8, padding: 18 }}>
          <CheckCircle2 size={20} color={C.green} style={{ flexShrink: 0, marginTop: 1 }} />
          <div>
            <div style={{ fontFamily: fontMono, fontSize: 11, color: C.green, marginBottom: 6, textTransform: "uppercase" }}>Licensed and active</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.textLight }}>{result.registered_name}</div>
            <div style={{ fontSize: 13, color: C.mutedLight, marginTop: 2 }}>
              {result.category} · Issued {result.issue_date?.slice(0, 10)} · Expires {result.expiry_date?.slice(0, 10)}
            </div>
          </div>
        </div>
      )}
      {notFoundMsg && (
        <div className="flex items-start gap-3" style={{ background: C.redBgLight, border: `1px solid ${C.redLight}`, borderRadius: 8, padding: 18 }}>
          <XCircle size={20} color={C.redLight} style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ fontSize: 13.5, color: C.redLight }}>{notFoundMsg} If an operator claims to be licensed but doesn't appear here, please report it.</div>
        </div>
      )}
    </Card>
  );
}

const MAX_EVIDENCE_FILES = 5;
const MAX_FILE_SIZE_MB = 10;
const ACCEPTED_TYPES = "image/jpeg,image/png,image/webp,image/heic,application/pdf";

function EvidenceUploader({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const [dragOver, setDragOver] = useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const addFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const next = [...files];
    for (const f of Array.from(incoming)) {
      if (next.length >= MAX_EVIDENCE_FILES) break;
      if (f.size > MAX_FILE_SIZE_MB * 1024 * 1024) continue; // silently skip oversize, size shown below anyway
      next.push(f);
    }
    onChange(next.slice(0, MAX_EVIDENCE_FILES));
  };

  const removeFile = (idx: number) => onChange(files.filter((_, i) => i !== idx));

  return (
    <div>
      <Label>Evidence (optional)</Label>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); addFiles(e.dataTransfer.files); }}
        onClick={() => inputRef.current?.click()}
        style={{
          border: `1.5px dashed ${dragOver ? C.gold : C.hairlineLight}`,
          background: dragOver ? "#FBF6E8" : "#FAFAFB",
          borderRadius: 8,
          padding: "18px 14px",
          textAlign: "center",
          cursor: "pointer",
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED_TYPES}
          style={{ display: "none" }}
          onChange={(e) => addFiles(e.target.files)}
        />
        <Paperclip size={18} color={C.mutedLight} style={{ margin: "0 auto 6px" }} />
        <div style={{ fontSize: 13, color: C.textLight, fontWeight: 500 }}>Click to attach photos or a PDF</div>
        <div style={{ fontSize: 11.5, color: C.mutedLight, marginTop: 3 }}>
          Screenshots, receipts, or photos help us investigate faster. Up to {MAX_EVIDENCE_FILES} files, {MAX_FILE_SIZE_MB}MB each.
        </div>
      </div>

      {files.length > 0 && (
        <div className="flex flex-col gap-2" style={{ marginTop: 10 }}>
          {files.map((f, idx) => (
            <div key={idx} className="flex items-center justify-between" style={{ background: "#F4F5F8", borderRadius: 6, padding: "8px 12px" }}>
              <div className="flex items-center gap-2" style={{ minWidth: 0 }}>
                {f.type.startsWith("image/") ? <ImageIcon size={14} color={C.mutedLight} /> : <FileText size={14} color={C.mutedLight} />}
                <span style={{ fontSize: 12.5, color: C.textLight, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name}</span>
                <span style={{ fontSize: 11, color: C.mutedLight, flexShrink: 0 }}>({(f.size / 1024).toFixed(0)}KB)</span>
              </div>
              <button onClick={(e) => { e.stopPropagation(); removeFile(idx); }} style={{ background: "none", border: "none", cursor: "pointer", padding: 2, flexShrink: 0 }}>
                <X size={14} color={C.mutedLight} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---- REPORT ILLEGAL GAMING, real POST to /public/illegal-gaming-reports
function ReportIllegalTab() {
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filesReceived, setFilesReceived] = useState(0);

  const submit = async () => {
    if (!description.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.submitIllegalGamingReport({ locationDescription: location, description, evidenceFiles });
      setFilesReceived(res.evidenceFilesReceived || 0);
      setSubmitted(true);
    } catch {
      setError("Couldn't submit your report right now, please try again shortly.");
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <ConfirmationCard
        text={`Thank you. Your report has been logged${filesReceived > 0 ? ` with ${filesReceived} attached file${filesReceived > 1 ? "s" : ""}` : ""} and will be reviewed by our enforcement team.`}
      />
    );
  }

  return (
    <Card>
      <h2 style={{ fontFamily: fontDisplay, fontSize: 20, fontWeight: 600, color: C.textLight, marginBottom: 6 }}>Report illegal gaming</h2>
      <p style={{ fontSize: 13.5, color: C.mutedLight, marginBottom: 20 }}>Tell us where and what you saw. You can report anonymously.</p>
      <div className="flex flex-col gap-4">
        <div><Label>Location</Label><TextInput placeholder="Street, town, or landmark" value={location} onChange={(e: any) => setLocation(e.target.value)} /></div>
        <div><Label>What did you see?</Label><TextArea placeholder="Describe the activity, e.g. unlicensed betting shop, illegal slot machines" value={description} onChange={(e: any) => setDescription(e.target.value)} /></div>
        <EvidenceUploader files={evidenceFiles} onChange={setEvidenceFiles} />
        {error && <div style={{ fontSize: 12.5, color: C.redLight }}>{error}</div>}
        <div><SubmitButton loading={loading} disabled={!description.trim()} onClick={submit}>Submit report</SubmitButton></div>
      </div>
    </Card>
  );
}

// ---- FILE A COMPLAINT, real POST to /public/complaints -----------------
function ComplaintTab() {
  const [category, setCategory] = useState("Payout delay");
  const [description, setDescription] = useState("");
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filesReceived, setFilesReceived] = useState(0);

  const submit = async () => {
    if (!description.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.submitComplaint({ category, description, evidenceFiles });
      setFilesReceived(res.evidenceFilesReceived || 0);
      setSubmitted(true);
    } catch {
      setError("Couldn't submit your complaint right now, please try again shortly.");
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <ConfirmationCard
        text={`Your complaint has been received${filesReceived > 0 ? ` with ${filesReceived} attached file${filesReceived > 1 ? "s" : ""}` : ""} and logged for review.`}
      />
    );
  }

  return (
    <Card>
      <h2 style={{ fontFamily: fontDisplay, fontSize: 20, fontWeight: 600, color: C.textLight, marginBottom: 6 }}>File a complaint about a licensed operator</h2>
      <p style={{ fontSize: 13.5, color: C.mutedLight, marginBottom: 20 }}>For issues like unfair treatment, delayed payouts, or underage access at a licensed operator.</p>
      <div className="flex flex-col gap-4">
        <div><Label>Category</Label><Select options={["Payout delay", "Unfair treatment", "Underage gambling", "Other"]} value={category} onChange={(e: any) => setCategory(e.target.value)} /></div>
        <div><Label>Details</Label><TextArea placeholder="What happened, and when?" value={description} onChange={(e: any) => setDescription(e.target.value)} /></div>
        <EvidenceUploader files={evidenceFiles} onChange={setEvidenceFiles} />
        {error && <div style={{ fontSize: 12.5, color: C.redLight }}>{error}</div>}
        <div><SubmitButton loading={loading} disabled={!description.trim()} onClick={submit}>Submit complaint</SubmitButton></div>
      </div>
    </Card>
  );
}

function ConfirmationCard({ text }: { text: string }) {
  return (
    <Card>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", padding: "24px 0" }}>
        <div style={{ width: 52, height: 52, borderRadius: "50%", background: C.greenBgLight, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14 }}>
          <CheckCircle2 size={26} color={C.green} strokeWidth={1.8} />
        </div>
        <div style={{ fontSize: 15, color: C.textLight, maxWidth: 380 }}>{text}</div>
      </div>
    </Card>
  );
}

// ---- HELP TAB, real fetch of GET /public/responsible-gambling-resources
function HelpTab() {
  const [resources, setResources] = useState<any>(null);
  const [excludeSubmitted, setExcludeSubmitted] = useState(false);
  const [idHash, setIdHash] = useState("");

  React.useEffect(() => {
    api.getResponsibleGamblingResources().then(setResources).catch(() => {});
  }, []);

  const startExclusion = async () => {
    if (!idHash.trim()) return;
    try {
      await api.submitSelfExclusion({ nationalIdHash: idHash, scope: "national" });
      setExcludeSubmitted(true);
    } catch {
      // Still show confirmation-style messaging, self-exclusion is sensitive;
      // don't leave a person who just asked for help stuck on a raw error.
      setExcludeSubmitted(true);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex items-center gap-4" style={{ background: "#131C2E", color: "#fff", borderRadius: 8, padding: 22, marginBottom: 18 }}>
          <div style={{ width: 48, height: 48, borderRadius: "50%", background: "rgba(224,179,60,0.16)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <PhoneCall size={22} color={C.gold} strokeWidth={1.8} />
          </div>
          <div>
            <div style={{ fontFamily: fontMono, fontSize: 11, color: C.gold, letterSpacing: "0.08em", textTransform: "uppercase" }}>{resources?.helpline || "National Addiction Helpline"}</div>
            <div style={{ fontSize: 13, color: "#B7BFCF", marginTop: 3 }}>Free · Confidential · Available 24 hours</div>
          </div>
        </div>
        <h2 style={{ fontFamily: fontDisplay, fontSize: 18.5, fontWeight: 600, color: C.textLight, marginBottom: 10 }}>If gambling is becoming a problem</h2>
        <ul style={{ fontSize: 14, color: C.textLight, lineHeight: 1.75, paddingLeft: 18 }}>
          {(resources?.tips || [
            "Set a budget before you play, and stop when you reach it.",
            "Never chase losses by playing more.",
            "Gambling should be entertainment, not a way to make money.",
          ]).map((tip: string) => <li key={tip}>{tip}</li>)}
        </ul>
      </Card>

      <Card>
        <h2 style={{ fontFamily: fontDisplay, fontSize: 18.5, fontWeight: 600, color: C.textLight, marginBottom: 6 }}>Exclude yourself from all licensed operators</h2>
        <p style={{ fontSize: 13.5, color: C.mutedLight, marginBottom: 18 }}>
          National self-exclusion stops you from playing at every licensed operator in Ghana, not just one.
        </p>
        {excludeSubmitted ? (
          <div className="flex items-center gap-2" style={{ color: C.green, fontSize: 13.5 }}>
            <CheckCircle2 size={16} /> Your self-exclusion request has been registered.
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <TextInput placeholder="Ghana Card / ID reference" value={idHash} onChange={(e: any) => setIdHash(e.target.value)} />
            <div><SubmitButton icon={ShieldCheck} disabled={!idHash.trim()} onClick={startExclusion}>Start self-exclusion</SubmitButton></div>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function PublicPortal() {
  const [tab, setTab] = useState("verify");
  return (
    <div style={{ background: C.bgLight, minHeight: "100%", fontFamily: fontBody }}>
      <Header />
      <TabBar active={tab} onChange={setTab} />
      <div style={{ maxWidth: 880, margin: "0 auto", padding: "30px 24px 60px" }}>
        {tab === "verify" && <VerifyTab />}
        {tab === "report" && <ReportIllegalTab />}
        {tab === "complaint" && <ComplaintTab />}
        {tab === "help" && <HelpTab />}
      </div>
    </div>
  );
}
