// Central API client. Every portal imports from here rather than calling
// fetch() directly, so there's exactly one place that knows the base URL,
// attaches auth headers, and handles token expiry.

export const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:4000";

const TOKEN_KEY = "ggc_auth_token";

// Demo mode: a sentinel "token" (not a real JWT) that lets someone click
// through every portal with realistic data before any backend exists, or
// before a real deployment has been seeded with operators/licenses. Every
// call in request() short-circuits to DemoModeError the instant it sees
// this token, it never touches the network, and critically never risks
// the normal 401-handler clearing it out mid-demo the way a real expired
// token would.
export const DEMO_TOKEN = "__DEMO_MODE__";

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

export function isLoggedIn(): boolean {
  return !!getToken();
}

export function enterDemoMode() {
  setToken(DEMO_TOKEN);
}

export function isDemoMode(): boolean {
  return getToken() === DEMO_TOKEN;
}

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

class DemoModeError extends Error {
  constructor() {
    super("Demo mode, showing sample data instead of a live API call.");
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (isDemoMode()) {
    // Never call the network in demo mode. Every page that fetches data
    // already has a try/catch that falls back to labeled demo data on any
    // thrown error, this reuses that exact path instead of a parallel one.
    throw new DemoModeError();
  }

  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401) {
    clearToken();
    throw new ApiError(401, "Session expired, please log in again.");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(res.status, body.error || `Request failed (${res.status})`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  // ---- Auth ----
  login: (email: string, password: string, totpCode?: string) =>
    request<{ token: string; expiresIn: number }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password, totpCode }),
    }),
  getMe: () =>
    request<{ id: string; userType: string; email: string; fullName: string; operatorId: string | null; roles: string[]; permissions: string[] }>(
      "/api/auth/me"
    ),

  // ---- Dashboard / Intelligence Center (modules 7 & 13) ----
  getIntelligenceCenter: () => request<any>("/api/dashboard/intelligence-center"),
  getComplianceQueue: () => request<any[]>("/api/dashboard/compliance"),

  // ---- Licensing (module 1) ----
  listLicenses: (status?: string) =>
    request<any[]>(`/api/licensing/licenses${status ? `?status=${status}` : ""}`),

  // ---- Operator Portal (module 2) ----
  getOperatorBranches: (operatorId: string) => request<any[]>(`/api/operators/${operatorId}/branches`),
  getOperatorFees: (operatorId: string) => request<any[]>(`/api/operators/${operatorId}/fees`),
  getOperatorInspections: (operatorId: string) => request<any[]>(`/api/operators/${operatorId}/inspections`),

  // ---- Player Protection (module 5) ----
  submitSelfExclusion: (payload: { nationalIdHash: string; scope?: string; endDate?: string; reason?: string }) =>
    request<any>("/api/player-protection/self-exclusions", { method: "POST", body: JSON.stringify(payload) }),

  // ---- Public Portal (module 10), no auth required ----
  verifyLicense: (licenseNumber: string) =>
    request<{ verified: boolean; license?: any; message?: string }>(
      `/public/verify/${encodeURIComponent(licenseNumber)}`
    ),
  submitComplaint: (payload: { operatorId?: string; category: string; description: string; evidenceFiles?: File[] }) => {
    const form = new FormData();
    if (payload.operatorId) form.append("operatorId", payload.operatorId);
    form.append("category", payload.category);
    form.append("description", payload.description);
    (payload.evidenceFiles || []).forEach((f) => form.append("evidence", f));
    return request<{ id: string; status: string; evidenceFilesReceived: number }>("/public/complaints", { method: "POST", body: form });
  },
  submitIllegalGamingReport: (payload: { locationDescription: string; description: string; evidenceFiles?: File[] }) => {
    const form = new FormData();
    form.append("locationDescription", payload.locationDescription);
    form.append("description", payload.description);
    (payload.evidenceFiles || []).forEach((f) => form.append("evidence", f));
    return request<{ id: string; status: string; evidenceFilesReceived: number }>("/public/illegal-gaming-reports", { method: "POST", body: form });
  },
  getResponsibleGamblingResources: () => request<any>("/public/responsible-gambling-resources"),

  // ---- Admin (system administrators only) ----
  getAdminUsers: () => request<any[]>("/api/admin/users"),
  createUser: (payload: { userType: string; email: string; password: string; fullName: string; roleCodes: string[]; operatorId?: string }) =>
    request<any>("/api/admin/users", { method: "POST", body: JSON.stringify(payload) }),
  updateUser: (id: string, payload: { isActive?: boolean; roleCodes?: string[] }) =>
    request<any>(`/api/admin/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  getAdminRoles: () => request<any[]>("/api/admin/roles"),
  getSystemCheck: () => request<any>("/api/admin/system-check"),
};

export { ApiError };
