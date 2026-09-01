import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ShieldCheck, ChevronLeft, Plus, X, UserCog, Activity, CheckCircle2, XCircle } from "lucide-react";
import { api, isDemoMode } from "../lib/api";

const C = {
  bgGradient: "linear-gradient(180deg, #0B1220 0%, #0A0F1A 100%)",
  panel: "#121A2C", panelRaised: "#161F35", hairline: "#232E47", hairlineBright: "#33415F",
  text: "#EDF0F7", muted: "#8B96AC", faint: "#5B6780",
  gold: "#E0B33C", goldDim: "#332C1C", red: "#D65950", redDim: "#33211F", green: "#4CA574", greenDim: "#182A20",
};
const fontDisplay = "'IBM Plex Sans Condensed', 'Arial Narrow', sans-serif";
const fontBody = "'Inter', system-ui, sans-serif";
const fontMono = "'IBM Plex Mono', 'Courier New', monospace";

// Demo fallback so the Admin page is walkable from the Quick Demo buttons
// without a real backend, same honesty pattern as every other portal.
const DEMO_USERS = [
  { id: "d1", email: "ceo.demo@ggc.gov.gh", full_name: "Ama Serwaa Osei, Chief Executive Officer", user_type: "commission_staff", roles: ["CEO"], is_active: true, is_demo: true, last_login_at: "2026-08-13T09:00:00Z" },
  { id: "d2", email: "licensing.demo@ggc.gov.gh", full_name: "Efua Mensah, Licensing Officer", user_type: "commission_staff", roles: ["LICENSING_OFFICER"], is_active: true, is_demo: true, last_login_at: "2026-08-13T08:12:00Z" },
  { id: "d3", email: "compliance.demo@ggc.gov.gh", full_name: "Yaw Adjei, Compliance Analyst", user_type: "commission_staff", roles: ["COMPLIANCE_ANALYST"], is_active: true, is_demo: true, last_login_at: "2026-08-12T16:40:00Z" },
  { id: "d4", email: "inspector.demo@ggc.gov.gh", full_name: "David Owusu, Field Inspector", user_type: "inspector", roles: ["INSPECTOR"], is_active: true, is_demo: true, last_login_at: "2026-08-13T07:55:00Z" },
  { id: "d5", email: "operator.demo@ggc.gov.gh", full_name: "Grace Nkrumah (Demo Gaming Operator Ltd)", user_type: "operator_user", roles: ["OPERATOR_ADMIN"], is_active: true, is_demo: true, last_login_at: "2026-08-11T14:20:00Z" },
];
const DEMO_ROLES = [
  { code: "CEO", name: "Chief Executive Officer" },
  { code: "COMMISSIONER", name: "Commissioner" },
  { code: "DIRECTOR", name: "Director" },
  { code: "LICENSING_OFFICER", name: "Licensing Officer" },
  { code: "COMPLIANCE_ANALYST", name: "Compliance Analyst" },
  { code: "INSPECTOR", name: "Field Inspector" },
  { code: "FINANCE", name: "Finance Unit" },
  { code: "AUDIT", name: "Audit Unit" },
  { code: "ICT_ADMIN", name: "ICT Administrator" },
  { code: "OPERATOR_ADMIN", name: "Operator Administrator" },
];
const DEMO_SYSTEM_CHECK = { activeUsers: 9, activeOperators: 4, activeLicenses: 4, auditLogEntries: 132, auditChainHead: "7a3f...(demo)" };

function StatusPill({ active }: { active: boolean }) {
  return (
    <span className="flex items-center gap-1" style={{ fontFamily: fontMono, fontSize: 10.5, color: active ? C.green : C.red, background: active ? C.greenDim : C.redDim, borderRadius: 4, padding: "3px 8px" }}>
      {active ? <CheckCircle2 size={11} /> : <XCircle size={11} />} {active ? "Active" : "Deactivated"}
    </span>
  );
}

function NewUserModal({ roles, onClose, onCreated }: { roles: any[]; onClose: () => void; onCreated: (u: any) => void }) {
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [userType, setUserType] = useState("commission_staff");
  const [roleCode, setRoleCode] = useState(roles[0]?.code || "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!email.trim() || !fullName.trim() || password.length < 8) {
      setError("Full name, a valid email, and a password of at least 8 characters are required.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (isDemoMode()) {
        await new Promise((r) => setTimeout(r, 500));
        onCreated({ id: `demo-${Date.now()}`, email, full_name: fullName, user_type: userType, roles: [roleCode], is_active: true, is_demo: false });
      } else {
        const created = await api.createUser({ userType, email, password, fullName, roleCodes: [roleCode] });
        onCreated({ ...created, roles: [roleCode], is_active: true, is_demo: false });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create user.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(6,10,18,0.7)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }}>
      <div style={{ width: 420, background: C.panel, border: `1px solid ${C.hairlineBright}`, borderRadius: 10, padding: 26 }}>
        <div className="flex items-center justify-between mb-5">
          <h3 style={{ fontFamily: fontDisplay, fontSize: 17, fontWeight: 600 }}>New platform user</h3>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer" }}><X size={16} color={C.faint} /></button>
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <label style={labelStyle}>Full name</label>
            <input value={fullName} onChange={(e) => setFullName(e.target.value)} style={inputStyle} placeholder="Kwame Asante, Licensing Officer" />
          </div>
          <div>
            <label style={labelStyle}>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} style={inputStyle} placeholder="name@ggc.gov.gh" />
          </div>
          <div>
            <label style={labelStyle}>Temporary password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} style={inputStyle} placeholder="At least 8 characters" />
          </div>
          <div>
            <label style={labelStyle}>Account type</label>
            <select value={userType} onChange={(e) => setUserType(e.target.value)} style={inputStyle}>
              <option value="commission_staff">Commission staff</option>
              <option value="inspector">Field inspector</option>
              <option value="operator_user">Operator user</option>
            </select>
          </div>
          <div>
            <label style={labelStyle}>Role</label>
            <select value={roleCode} onChange={(e) => setRoleCode(e.target.value)} style={inputStyle}>
              {roles.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
            </select>
          </div>
          {error && <div style={{ fontSize: 12, color: C.red }}>{error}</div>}
          <button
            onClick={submit}
            disabled={loading}
            style={{ marginTop: 6, fontFamily: fontBody, fontSize: 13.5, fontWeight: 600, color: "#171208", background: `linear-gradient(160deg, #EDC358, ${C.gold})`, border: "none", borderRadius: 6, padding: "11px 0", cursor: loading ? "not-allowed" : "pointer", opacity: loading ? 0.6 : 1 }}
          >
            {loading ? "Creating…" : "Create user"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Admin() {
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [systemCheck, setSystemCheck] = useState<any>(null);
  const [dataSource, setDataSource] = useState<"loading" | "live" | "demo">("loading");
  const [showNewUser, setShowNewUser] = useState(false);
  const navigate = useNavigate();

  const load = async () => {
    if (isDemoMode()) {
      setUsers(DEMO_USERS);
      setRoles(DEMO_ROLES);
      setSystemCheck(DEMO_SYSTEM_CHECK);
      setDataSource("demo");
      return;
    }
    try {
      const [u, r, s] = await Promise.all([api.getAdminUsers(), api.getAdminRoles(), api.getSystemCheck()]);
      setUsers(u);
      setRoles(r);
      setSystemCheck(s);
      setDataSource("live");
    } catch {
      setUsers(DEMO_USERS);
      setRoles(DEMO_ROLES);
      setSystemCheck(DEMO_SYSTEM_CHECK);
      setDataSource("demo");
    }
  };

  useEffect(() => { load(); }, []);

  const toggleActive = async (user: any) => {
    if (isDemoMode()) {
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, is_active: !u.is_active } : u)));
      return;
    }
    try {
      await api.updateUser(user.id, { isActive: !user.is_active });
      setUsers((prev) => prev.map((u) => (u.id === user.id ? { ...u, is_active: !u.is_active } : u)));
    } catch {
      // leave state as-is; a real error toast would go here in a fuller build
    }
  };

  return (
    <div style={{ background: C.bgGradient, color: C.text, fontFamily: fontBody, minHeight: "100%", padding: "26px" }}>
      <div className="flex items-center gap-3 mb-7">
        <button onClick={() => navigate(-1)} style={{ background: "none", border: "none", color: C.faint, cursor: "pointer", display: "flex" }}>
          <ChevronLeft size={20} />
        </button>
        <div style={{ width: 40, height: 40, borderRadius: 8, background: `linear-gradient(160deg, ${C.goldDim}, ${C.panel})`, border: `1px solid ${C.hairlineBright}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <ShieldCheck size={19} color={C.gold} strokeWidth={1.8} />
        </div>
        <div>
          <div style={{ fontFamily: fontMono, fontSize: 10, color: C.faint, letterSpacing: "0.1em", textTransform: "uppercase" }}>System administration</div>
          <h1 style={{ fontFamily: fontDisplay, fontSize: 22, fontWeight: 700 }}>Platform Users & Access</h1>
        </div>
        {dataSource === "demo" && (
          <span style={{ marginLeft: "auto", fontFamily: fontMono, fontSize: 10.5, color: C.gold, background: C.goldDim, borderRadius: 4, padding: "4px 10px" }}>
            {isDemoMode() ? "DEMO MODE" : "DEMO DATA, BACKEND UNREACHABLE"}
          </span>
        )}
      </div>

      {systemCheck && (
        <div className="grid gap-3.5 mb-5" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
          <StatCard label="Active users" value={systemCheck.activeUsers} icon={UserCog} />
          <StatCard label="Active operators" value={systemCheck.activeOperators} icon={Activity} />
          <StatCard label="Active licenses" value={systemCheck.activeLicenses} icon={CheckCircle2} />
          <StatCard label="Audit log entries" value={systemCheck.auditLogEntries} icon={ShieldCheck} />
        </div>
      )}

      <div style={{ background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 10, padding: 22 }}>
        <div className="flex items-center justify-between mb-5">
          <h2 style={{ fontFamily: fontDisplay, fontSize: 17, fontWeight: 600 }}>Users</h2>
          <button
            onClick={() => setShowNewUser(true)}
            className="flex items-center gap-1.5"
            style={{ fontFamily: fontBody, fontSize: 12.5, fontWeight: 600, color: "#171208", background: `linear-gradient(160deg, #EDC358, ${C.gold})`, border: "none", borderRadius: 6, padding: "9px 15px", cursor: "pointer" }}
          >
            <Plus size={13} strokeWidth={2.5} /> New user
          </button>
        </div>

        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              {["Name", "Email", "Type", "Role", "Status", ""].map((h) => (
                <th key={h} style={{ textAlign: "left", fontFamily: fontMono, fontSize: 10.5, letterSpacing: "0.08em", textTransform: "uppercase", color: C.faint, borderBottom: `1px solid ${C.hairline}`, padding: "0 10px 12px 0" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td style={cellStyle}>{u.full_name}{u.is_demo && <span style={{ fontFamily: fontMono, fontSize: 9.5, color: C.faint, marginLeft: 6 }}>DEMO</span>}</td>
                <td style={{ ...cellStyle, fontFamily: fontMono, fontSize: 12 }}>{u.email}</td>
                <td style={cellStyle}>{u.user_type.replace("_", " ")}</td>
                <td style={cellStyle}>{u.roles?.join(", ") || "—"}</td>
                <td style={cellStyle}><StatusPill active={u.is_active} /></td>
                <td style={{ ...cellStyle, textAlign: "right" }}>
                  <button
                    onClick={() => toggleActive(u)}
                    style={{ fontFamily: fontMono, fontSize: 11, color: C.faint, background: "none", border: `1px solid ${C.hairline}`, borderRadius: 4, padding: "4px 9px", cursor: "pointer" }}
                  >
                    {u.is_active ? "Deactivate" : "Reactivate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showNewUser && (
        <NewUserModal
          roles={roles}
          onClose={() => setShowNewUser(false)}
          onCreated={(u) => setUsers((prev) => [u, ...prev])}
        />
      )}
    </div>
  );
}

function StatCard({ label, value, icon: Icon }: any) {
  return (
    <div style={{ background: C.panel, border: `1px solid ${C.hairline}`, borderRadius: 10, padding: "16px 18px" }}>
      <div className="flex items-center justify-between">
        <span style={{ fontFamily: fontMono, fontSize: 10.5, color: C.faint, letterSpacing: "0.08em", textTransform: "uppercase" }}>{label}</span>
        <Icon size={14} color={C.gold} />
      </div>
      <div style={{ fontFamily: fontMono, fontSize: 26, fontWeight: 600, marginTop: 6 }}>{value}</div>
    </div>
  );
}

const labelStyle: React.CSSProperties = { display: "block", fontSize: 12, color: "#8B96AC", marginBottom: 5 };
const inputStyle: React.CSSProperties = { width: "100%", fontFamily: fontBody, fontSize: 13.5, padding: "9px 11px", borderRadius: 6, border: "1px solid #232E47", background: "#0F1626", color: "#EDF0F7" };
const cellStyle: React.CSSProperties = { fontSize: 13, padding: "13px 10px 13px 0", borderBottom: "1px solid #232E47" };
