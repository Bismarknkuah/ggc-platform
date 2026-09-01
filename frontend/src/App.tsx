import React from "react";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import Login from "./pages/Login";
import IntelligenceCenter from "./pages/IntelligenceCenter";
import OperatorPortal from "./pages/OperatorPortal";
import MobileInspector from "./pages/MobileInspector";
import PublicPortal from "./pages/PublicPortal";
import Admin from "./pages/Admin";
import { isLoggedIn } from "./lib/api";

function RequireAuth({ children }: { children: React.ReactElement }) {
  const location = useLocation();
  if (!isLoggedIn()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <div style={{ minHeight: "100vh" }}>
        <Routes>
          {/* Public — no login required, matches the backend's /public/* routes */}
          <Route path="/" element={<Navigate to="/public" replace />} />
          <Route path="/public" element={<PublicPortal />} />

          {/* Staff / operator login */}
          <Route path="/login" element={<Login />} />

          {/* Commission staff */}
          <Route
            path="/intelligence-center"
            element={
              <RequireAuth>
                <IntelligenceCenter />
              </RequireAuth>
            }
          />

          {/* Operator staff */}
          <Route
            path="/operator"
            element={
              <RequireAuth>
                <OperatorPortal />
              </RequireAuth>
            }
          />

          {/* Field inspectors */}
          <Route
            path="/inspector"
            element={
              <RequireAuth>
                <MobileInspector />
              </RequireAuth>
            }
          />

          {/* System administrators */}
          <Route
            path="/admin"
            element={
              <RequireAuth>
                <Admin />
              </RequireAuth>
            }
          />

          <Route path="*" element={<Navigate to="/public" replace />} />
        </Routes>
      </div>
    </BrowserRouter>
  );
}
