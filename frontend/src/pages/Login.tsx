import React, { useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import { api, setToken, ApiError, enterDemoMode } from "../lib/api";
import { LogIn, Sparkles, ChevronDown } from "lucide-react";

const C = {
  bg: "#0B1220", panel: "#121A2C", hairline: "#232E47", hairlineBright: "#33415F",
  text: "#EDF0F7", muted: "#8B96AC", faint: "#5B6780", gold: "#E0B33C", red: "#D65950",
};
const fontDisplay = "'IBM Plex Sans Condensed', 'Arial Narrow', sans-serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

// One seeded, real login per official role, see database/seed.sql. Every
// account here uses the same demo password and is flagged is_demo=true in
// the database, which is what lets it skip MFA (see modules/auth/routes.ts).
// This is a real authentication flow against real accounts, not a
// client-side illusion, it only falls back to the no-backend demo mode
// if the login call itself fails (e.g. the database hasn't been seeded yet).
const DEMO_ROLES = [
  { emailPrefix: "ceo", label: "Chief Executive Officer" },
  { emailPrefix: "commissioner", label: "Commissioner" },
  { emailPrefix: "licensing", label: "Licensing Officer" },
  { emailPrefix: "compliance", label: "Compliance Analyst" },
  { emailPrefix: "finance", label: "Finance Officer" },
  { emailPrefix: "audit", label: "Audit Officer" },
  { emailPrefix: "admin", label: "ICT Administrator (system admin)" },
  { emailPrefix: "inspector", label: "Field Inspector (Mobile Inspector app)" },
  { emailPrefix: "operator", label: "Operator Admin (Demo Gaming Operator Ltd)" },
];
const DEMO_PASSWORD = "GgcDemo2026!";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoRole, setDemoRole] = useState(DEMO_ROLES[0].emailPrefix);
  const [demoLoading, setDemoLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation() as any;
  const redirectTo = location.state?.from || "/intelligence-center";

  const destinationByUserType: Record<string, string> = {
    commission_staff: "/intelligence-center",
    operator_user: "/operator",
    inspector: "/inspector",
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(email, password, totpCode || undefined);
      setToken(res.token);
      const me = await api.getMe();
      navigate(redirectTo !== "/intelligence-center" ? redirectTo : destinationByUserType[me.userType] || "/intelligence-center", { replace: true });
    } catch (err) {
      if (err instanceof ApiError && (err as any).status === 401 && (err as any).message?.includes("MFA")) {
        setNeedsMfa(true);
        setError("Enter your 6-digit authenticator code.");
      } else {
        setError(err instanceof Error ? err.message : "Login failed");
      }
    } finally {
      setLoading(false);
    }
  };

  const enterAsRole = async () => {
    setDemoLoading(true);
    try {
      const res = await api.login(`${demoRole}.demo@ggc.gov.gh`, DEMO_PASSWORD);
      setToken(res.token);
      const me = await api.getMe();
      navigate(destinationByUserType[me.userType] || "/intelligence-center", { replace: true });
    } catch {
      // Backend unreachable, or the database hasn't been seeded with
      // database/seed.sql yet, fall back to the client-only demo mode so
      // the platform is still walkable with sample data either way.
      enterDemoMode();
      const fallbackRoute = demoRole === "operator" ? "/operator" : demoRole === "inspector" ? "/inspector" : "/intelligence-center";
      navigate(fallbackRoute, { replace: true });
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div
      style={{
        background: `radial-gradient(1200px 600px at 15% -10%, #16213A 0%, ${C.bg} 55%)`,
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: fontBody,
        color: C.text,
        padding: 20,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 16, width: 380 }}>
      <form
        onSubmit={submit}
        style={{
          width: 380,
          background: C.panel,
          border: `1px solid ${C.hairline}`,
          borderRadius: 12,
          padding: 32,
        }}
      >
        <div className="flex items-center gap-3" style={{ marginBottom: 24 }}>
          <img
            src="/logo-mark.png"
            alt="Gaming Commission of Ghana"
            style={{ width: 44, height: 44, borderRadius: 8, background: "#fff", border: `1px solid ${C.hairlineBright}`, objectFit: "cover" }}
          />
          <div>
            <div style={{ fontFamily: fontMono, fontSize: 10, color: C.faint, letterSpacing: "0.1em", textTransform: "uppercase" }}>
              Ghana Gaming Commission
            </div>
            <div style={{ fontFamily: fontDisplay, fontSize: 17, fontWeight: 600 }}>Staff sign in</div>
          </div>
        </div>

        <label style={{ display: "block", fontSize: 12.5, color: C.muted, marginBottom: 6 }}>Email</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          style={inputStyle}
        />

        <label style={{ display: "block", fontSize: 12.5, color: C.muted, margin: "14px 0 6px" }}>Password</label>
        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          style={inputStyle}
        />

        {needsMfa && (
          <>
            <label style={{ display: "block", fontSize: 12.5, color: C.muted, margin: "14px 0 6px" }}>
              Authenticator code
            </label>
            <input
              inputMode="numeric"
              maxLength={6}
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              style={inputStyle}
            />
          </>
        )}

        {error && (
          <div style={{ fontSize: 12.5, color: C.red, marginTop: 12 }}>{error}</div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="flex items-center justify-center gap-2"
          style={{
            width: "100%",
            marginTop: 20,
            fontFamily: fontBody,
            fontSize: 14,
            fontWeight: 600,
            color: "#171208",
            background: `linear-gradient(160deg, #EDC358, ${C.gold})`,
            border: "none",
            borderRadius: 8,
            padding: "12px 0",
            cursor: loading ? "not-allowed" : "pointer",
            opacity: loading ? 0.6 : 1,
          }}
        >
          <LogIn size={15} strokeWidth={2.5} />
          {loading ? "Signing in…" : "Sign in"}
        </button>

        <div style={{ marginTop: 18, fontSize: 12, color: C.faint, textAlign: "center" }}>
          Citizen?{" "}
          <Link to="/public" style={{ color: C.gold, textDecoration: "none" }}>
            Visit the Public Portal
          </Link>{" "}
         , no login required.
        </div>
      </form>

      <div style={{ background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 12, padding: 24 }}>
        <div className="flex items-center gap-2" style={{ marginBottom: 4 }}>
          <Sparkles size={14} color={C.gold} />
          <div style={{ fontFamily: fontDisplay, fontSize: 14.5, fontWeight: 600 }}>Quick demo login</div>
        </div>
        <p style={{ fontSize: 12, color: C.faint, marginBottom: 16, lineHeight: 1.5 }}>
          Pick any official role below to sign in with a real seeded demo account, no password to remember. If the backend
          isn't reachable, you'll still see the platform with sample data.
        </p>
        <div style={{ position: "relative", marginBottom: 10 }}>
          <select
            value={demoRole}
            onChange={(e) => setDemoRole(e.target.value)}
            style={{ ...inputStyle, appearance: "none", cursor: "pointer", paddingRight: 32 }}
          >
            {DEMO_ROLES.map((r) => (
              <option key={r.emailPrefix} value={r.emailPrefix}>{r.label}</option>
            ))}
          </select>
          <ChevronDown size={15} color={C.faint} style={{ position: "absolute", right: 11, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
        </div>
        <button
          onClick={enterAsRole}
          disabled={demoLoading}
          className="flex items-center justify-center gap-2"
          style={{ width: "100%", fontFamily: fontBody, fontSize: 13.5, fontWeight: 600, color: "#EDF0F7", background: "#161F35", border: `1px solid ${C.hairlineBright}`, borderRadius: 7, padding: "11px 0", cursor: demoLoading ? "not-allowed" : "pointer", opacity: demoLoading ? 0.6 : 1 }}
        >
          <LogIn size={14} color={C.gold} />
          {demoLoading ? "Signing in…" : "Continue as this role"}
        </button>
      </div>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  fontFamily: fontBody,
  fontSize: 14,
  padding: "10px 12px",
  borderRadius: 6,
  border: "1px solid #232E47",
  background: "#0F1626",
  color: "#EDF0F7",
};
