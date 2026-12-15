import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeOff, BookOpen, TrendingUp, FileText } from "lucide-react";
import { useAccountsAuth } from "./AccountsAuthContext";
import logo from "../../assets/successviews-logo.png";

export default function AccountsLoginPage() {
  const { accountsUser, login } = useAccountsAuth();
  const navigate = useNavigate();
  const [email, setEmail]     = useState("");
  const [pwd, setPwd]         = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy]       = useState(false);
  const [err, setErr]         = useState("");

  if (accountsUser) { navigate("/accounts", { replace: true }); return null; }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email.trim() || !pwd) { setErr("Enter your email and password."); return; }
    setBusy(true); setErr("");
    const res = await login(email, pwd);
    setBusy(false);
    if (res.success) navigate("/accounts", { replace: true });
    else setErr(res.error);
  };

  return (
    <div style={{ minHeight: "100vh", display: "flex", background: "#F2F5FF" }}>
      {/* Left panel — branding */}
      <div style={{
        display: "none",
        flex: "0 0 420px",
        background: "linear-gradient(160deg, #162B55 0%, #1e3a6e 60%, #0f5c5c 100%)",
        flexDirection: "column", justifyContent: "center", alignItems: "flex-start",
        padding: "60px 48px", color: "#fff", position: "relative", overflow: "hidden",
      }} className="sv-accounts-panel">
        <div style={{ position: "absolute", top: -60, right: -60, width: 240, height: 240, borderRadius: "50%", background: "rgba(45,196,196,0.08)" }} />
        <div style={{ position: "absolute", bottom: -40, left: -40, width: 180, height: 180, borderRadius: "50%", background: "rgba(255,255,255,0.04)" }} />
        <img src={logo} alt="SuccessViews" style={{ height: 54, objectFit: "contain", marginBottom: 48, filter: "brightness(0) invert(1)", opacity: 0.9 }} />
        <div style={{ fontSize: 13, fontWeight: 700, color: "#2DC4C4", letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 12 }}>Accounts Department</div>
        <h1 style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.2, marginBottom: 16 }}>Financial Dashboard</h1>
        <p style={{ fontSize: 14, color: "rgba(255,255,255,0.6)", lineHeight: 1.6, marginBottom: 40 }}>
          Manage expenses, track payments, handle confirmation orders, and generate financial reports — all in one place.
        </p>
        {[
          { icon: <BookOpen size={16} />, text: "Expense & Payment Management" },
          { icon: <TrendingUp size={16} />, text: "P&L Reports & Export" },
          { icon: <FileText size={16} />, text: "Confirmation Orders & Documents" },
        ].map((f, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: "rgba(45,196,196,0.2)", display: "flex", alignItems: "center", justifyContent: "center", color: "#2DC4C4" }}>{f.icon}</div>
            <span style={{ fontSize: 13, color: "rgba(255,255,255,0.8)" }}>{f.text}</span>
          </div>
        ))}
      </div>

      {/* Right panel — login form */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "24px 20px" }}>
        <div style={{ width: "100%", maxWidth: 400 }}>
          <div className="sv-login-logo" style={{ marginBottom: 20 }}>
            <img src={logo} alt="SuccessViews" />
          </div>
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 20, padding: "4px 14px", fontSize: 11, fontWeight: 700, color: "#1D4ED8", letterSpacing: "0.06em", textTransform: "uppercase", marginBottom: 10 }}>
              Accounts Portal
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", marginBottom: 6 }}>Sign in to your account</h2>
            <p style={{ fontSize: 13, color: "#64748B" }}>Use the credentials provided by your admin</p>
          </div>

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 6 }}>Email Address</label>
              <input
                className="sv-input"
                type="email"
                placeholder="your@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                style={{ fontSize: 14 }}
              />
            </div>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 6 }}>Password</label>
              <div style={{ position: "relative" }}>
                <input
                  className="sv-input"
                  type={showPwd ? "text" : "password"}
                  placeholder="••••••••"
                  value={pwd}
                  onChange={(e) => setPwd(e.target.value)}
                  autoComplete="current-password"
                  style={{ fontSize: 14, paddingRight: 44 }}
                />
                <button type="button" onClick={() => setShowPwd(v => !v)} tabIndex={-1}
                  style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94A3B8", padding: 0 }}>
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {err && (
              <div style={{ background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 8, padding: "10px 14px", fontSize: 13, color: "#DC2626", fontWeight: 500 }}>
                {err}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="sv-btn sv-btn--primary"
              style={{ width: "100%", height: 44, fontSize: 14, fontWeight: 700, marginTop: 4 }}
            >
              {busy ? "Signing in…" : "Sign In"}
            </button>
          </form>

          <p style={{ textAlign: "center", fontSize: 12, color: "#94A3B8", marginTop: 28 }}>
            Credentials managed by your Admin Portal
          </p>
        </div>
      </div>

      <style>{`
        @media (min-width: 768px) { .sv-accounts-panel { display: flex !important; } }
      `}</style>
    </div>
  );
}
