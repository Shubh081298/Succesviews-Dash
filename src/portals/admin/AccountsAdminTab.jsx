/**
 * AccountsAdminTab.jsx — Admin view of the Accounts portal
 * Manage accountant credentials (create / pause / revoke / reset password)
 * and browse the accounts activity log.
 */
import { useState, useEffect, useCallback } from "react";
import { Plus, Pencil, Trash2, Eye, EyeOff, RefreshCw, Shield, ShieldOff, Activity, X } from "lucide-react";
import { supabase } from "../../utils/supabaseClient";
import { hashPassword } from "../../utils/auth";
import { fmtDate } from "../../utils/helpers";

/* ── tiny shared UI ─────────────────────────────────────── */
function Modal({ open, onClose, title, children, width = 480 }) {
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <div style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: width, maxHeight: "88vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.22)" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 22px 14px", borderBottom: "1px solid #E8ECF0" }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>{title}</h3>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "#94A3B8" }}><X size={17} /></button>
        </div>
        <div style={{ padding: 22 }}>{children}</div>
      </div>
    </div>
  );
}

function FormRow({ label, children, required }) {
  return (
    <div style={{ marginBottom: 15 }}>
      <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 5 }}>
        {label}{required && <span style={{ color: "#DC2626" }}> *</span>}
      </label>
      {children}
    </div>
  );
}

const STATUS_STYLE = {
  active:  { bg: "#F0FDF4", color: "#16A34A", border: "#BBF7D0", label: "Active" },
  paused:  { bg: "#FFFBEB", color: "#D97706", border: "#FDE68A", label: "Paused" },
  revoked: { bg: "#FEF2F2", color: "#DC2626", border: "#FECACA", label: "Revoked" },
};

function StatusPill({ status }) {
  const s = STATUS_STYLE[status] || STATUS_STYLE.active;
  return (
    <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20, background: s.bg, color: s.color, border: `1px solid ${s.border}` }}>
      {s.label}
    </span>
  );
}

/* ═══════════════════════════════════════════════════════════
   Main Component
═══════════════════════════════════════════════════════════ */
export default function AccountsAdminTab({ showToast }) {
  const [users, setUsers]         = useState([]);
  const [actLog, setActLog]       = useState([]);
  const [loading, setLoading]     = useState(true);
  const [logLoading, setLogLoading] = useState(false);
  const [view, setView]           = useState("users"); // "users" | "log"

  /* modals */
  const [addModal, setAddModal]   = useState(false);
  const [editModal, setEditModal] = useState(null); // user object
  const [pwdModal, setPwdModal]   = useState(null); // user object

  /* forms */
  const [form, setForm]           = useState({ email: "", name: "", password: "", status: "active" });
  const [pwdForm, setPwdForm]     = useState({ password: "", confirm: "" });
  const [showPwd, setShowPwd]     = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [saving, setSaving]       = useState(false);

  /* ── loaders ─────────────────────────────────────────── */
  const loadUsers = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("account_users").select("*").order("created_at", { ascending: false });
    setUsers(data || []);
    setLoading(false);
  }, []);

  const loadLog = useCallback(async () => {
    setLogLoading(true);
    const { data } = await supabase.from("account_activity_log").select("*").order("created_at", { ascending: false }).limit(100);
    setActLog(data || []);
    setLogLoading(false);
  }, []);

  useEffect(() => { loadUsers(); }, [loadUsers]);
  useEffect(() => { if (view === "log") loadLog(); }, [view, loadLog]);

  /* ── create accountant ───────────────────────────────── */
  const handleAdd = async () => {
    if (!form.email.trim() || !form.name.trim() || !form.password) {
      showToast("Fill in all required fields.", "error"); return;
    }
    if (form.password.length < 6) {
      showToast("Password must be at least 6 characters.", "error"); return;
    }
    setSaving(true);
    try {
      const hash = await hashPassword(form.password);
      const { error } = await supabase.from("account_users").insert({
        email: form.email.trim().toLowerCase(),
        name: form.name.trim(),
        password_hash: hash,
        status: form.status || "active",
        created_by: "admin",
      });
      if (error) {
        showToast(error.code === "23505" ? "An accountant with that email already exists." : error.message, "error");
      } else {
        showToast(`Accountant "${form.name}" created successfully.`, "success");
        setAddModal(false);
        setForm({ email: "", name: "", password: "", status: "active" });
        loadUsers();
      }
    } catch (e) {
      showToast("Failed to create accountant.", "error");
    }
    setSaving(false);
  };

  /* ── edit name / status ──────────────────────────────── */
  const handleEdit = async () => {
    if (!editModal?.name?.trim()) { showToast("Name is required.", "error"); return; }
    setSaving(true);
    const { error } = await supabase.from("account_users").update({ name: editModal.name.trim(), status: editModal.status }).eq("id", editModal.id);
    if (error) showToast(error.message, "error");
    else { showToast("Accountant updated.", "success"); setEditModal(null); loadUsers(); }
    setSaving(false);
  };

  /* ── quick status toggle ─────────────────────────────── */
  const setStatus = async (id, status, name) => {
    const labels = { active: "activate", paused: "pause", revoked: "revoke" };
    if (!window.confirm(`${labels[status]?.charAt(0).toUpperCase()}${labels[status]?.slice(1)} accountant "${name}"?`)) return;
    const { error } = await supabase.from("account_users").update({ status }).eq("id", id);
    if (error) showToast(error.message, "error");
    else { showToast(`Accountant ${labels[status]}d.`, "success"); loadUsers(); }
  };

  /* ── reset password ──────────────────────────────────── */
  const handleResetPwd = async () => {
    if (!pwdForm.password || pwdForm.password.length < 6) {
      showToast("Password must be at least 6 characters.", "error"); return;
    }
    if (pwdForm.password !== pwdForm.confirm) {
      showToast("Passwords do not match.", "error"); return;
    }
    setSaving(true);
    try {
      const hash = await hashPassword(pwdForm.password);
      const { error } = await supabase.from("account_users").update({ password_hash: hash }).eq("id", pwdModal.id);
      if (error) showToast(error.message, "error");
      else { showToast(`Password reset for ${pwdModal.name}.`, "success"); setPwdModal(null); setPwdForm({ password: "", confirm: "" }); }
    } catch (e) {
      showToast("Password reset failed.", "error");
    }
    setSaving(false);
  };

  /* ── delete ──────────────────────────────────────────── */
  const handleDelete = async (id, name) => {
    if (!window.confirm(`Permanently delete accountant "${name}"? This cannot be undone.`)) return;
    await supabase.from("account_users").delete().eq("id", id);
    showToast(`Accountant "${name}" deleted.`, "success");
    loadUsers();
  };

  /* ── render ──────────────────────────────────────────── */
  return (
    <div style={{ padding: "0 0 40px" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: "#0F172A", marginBottom: 3 }}>Accounts Management</h1>
          <p style={{ fontSize: 13, color: "#64748B" }}>Manage accountant login credentials and access</p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {/* View toggle */}
          <div style={{ display: "flex", background: "#F1F5F9", borderRadius: 8, padding: 3 }}>
            {[{ key: "users", icon: <Shield size={14} />, label: "Accountants" }, { key: "log", icon: <Activity size={14} />, label: "Activity Log" }].map(({ key, icon, label }) => (
              <button key={key} onClick={() => setView(key)}
                style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 12px", borderRadius: 6, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600, background: view === key ? "#fff" : "transparent", color: view === key ? "#0F172A" : "#64748B", boxShadow: view === key ? "0 1px 3px rgba(0,0,0,0.08)" : "none" }}>
                {icon} {label}
              </button>
            ))}
          </div>
          {view === "users" && (
            <button onClick={() => { setForm({ email: "", name: "", password: "", status: "active" }); setAddModal(true); }}
              className="sv-btn sv-btn--primary" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <Plus size={14} /> Add Accountant
            </button>
          )}
          {view === "log" && (
            <button onClick={loadLog} className="sv-btn sv-btn--outline" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <RefreshCw size={13} /> Refresh
            </button>
          )}
        </div>
      </div>

      {/* ── Accountants List ─────────────────────────────────── */}
      {view === "users" && (
        <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden" }}>
          {loading ? (
            <div style={{ padding: 48, textAlign: "center", color: "#94A3B8" }}>Loading…</div>
          ) : users.length === 0 ? (
            <div style={{ padding: "60px 20px", textAlign: "center" }}>
              <div style={{ fontSize: 36, marginBottom: 12 }}>🔐</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: "#64748B", marginBottom: 6 }}>No accountants yet</div>
              <div style={{ fontSize: 13, color: "#94A3B8", marginBottom: 20 }}>Create accountant credentials so your team can access the Accounts portal</div>
              <button onClick={() => { setForm({ email: "", name: "", password: "", status: "active" }); setAddModal(true); }}
                className="sv-btn sv-btn--primary" style={{ fontSize: 13 }}>
                <Plus size={14} style={{ marginRight: 6 }} /> Add First Accountant
              </button>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC" }}>
                    {["Name", "Email", "Status", "Last Login", "Created", "Actions"].map((h) => (
                      <th key={h} style={{ padding: "11px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "13px 16px", fontWeight: 700, color: "#0F172A" }}>{u.name}</td>
                      <td style={{ padding: "13px 16px", color: "#64748B" }}>{u.email}</td>
                      <td style={{ padding: "13px 16px" }}><StatusPill status={u.status} /></td>
                      <td style={{ padding: "13px 16px", color: "#94A3B8", fontSize: 12 }}>{u.last_login ? fmtDate(u.last_login) : "Never"}</td>
                      <td style={{ padding: "13px 16px", color: "#94A3B8", fontSize: 12 }}>{fmtDate(u.created_at)}</td>
                      <td style={{ padding: "13px 16px" }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {/* Edit name/status */}
                          <button onClick={() => setEditModal({ ...u })}
                            className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 9px" }} title="Edit">
                            <Pencil size={12} />
                          </button>
                          {/* Reset password */}
                          <button onClick={() => { setPwdModal(u); setPwdForm({ password: "", confirm: "" }); }}
                            className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 9px" }} title="Reset Password">
                            🔑
                          </button>
                          {/* Status actions */}
                          {u.status === "active" && (
                            <button onClick={() => setStatus(u.id, "paused", u.name)}
                              className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 9px", color: "#D97706", borderColor: "#FDE68A" }} title="Pause">
                              <ShieldOff size={12} />
                            </button>
                          )}
                          {u.status === "paused" && (
                            <button onClick={() => setStatus(u.id, "active", u.name)}
                              className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 9px", color: "#16A34A", borderColor: "#BBF7D0" }} title="Activate">
                              <Shield size={12} />
                            </button>
                          )}
                          {u.status !== "revoked" && (
                            <button onClick={() => setStatus(u.id, "revoked", u.name)}
                              className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 9px", color: "#DC2626", borderColor: "#FECACA" }} title="Revoke Access">
                              <Trash2 size={12} />
                            </button>
                          )}
                          {u.status === "revoked" && (
                            <>
                              <button onClick={() => setStatus(u.id, "active", u.name)}
                                className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 9px", color: "#16A34A", borderColor: "#BBF7D0" }} title="Restore">
                                <Shield size={12} />
                              </button>
                              <button onClick={() => handleDelete(u.id, u.name)}
                                className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 9px", color: "#DC2626", borderColor: "#FECACA" }} title="Delete Permanently">
                                <Trash2 size={12} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Activity Log ─────────────────────────────────────── */}
      {view === "log" && (
        <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden" }}>
          {logLoading ? (
            <div style={{ padding: 48, textAlign: "center", color: "#94A3B8" }}>Loading activity…</div>
          ) : actLog.length === 0 ? (
            <div style={{ padding: "48px 20px", textAlign: "center", color: "#94A3B8" }}>No activity logged yet</div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC" }}>
                    {["Time", "User", "Module", "Action", "Details"].map((h) => (
                      <th key={h} style={{ padding: "11px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {actLog.map((log) => (
                    <tr key={log.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "11px 16px", color: "#94A3B8", fontSize: 11, whiteSpace: "nowrap" }}>{fmtDate(log.created_at)}</td>
                      <td style={{ padding: "11px 16px", color: "#64748B" }}>{log.user_email || "—"}</td>
                      <td style={{ padding: "11px 16px" }}>
                        <span style={{ fontSize: 11, fontWeight: 600, background: "#F1F5F9", color: "#64748B", padding: "2px 8px", borderRadius: 10 }}>
                          {(log.module || "—").replace(/_/g, " ")}
                        </span>
                      </td>
                      <td style={{ padding: "11px 16px", fontWeight: 600 }}>{(log.action || "—").replace(/_/g, " ")}</td>
                      <td style={{ padding: "11px 16px", color: "#94A3B8", fontSize: 11 }}>
                        {log.details && Object.keys(log.details).length > 0
                          ? Object.entries(log.details).map(([k, v]) => `${k}: ${v}`).join(", ")
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ── Add Accountant Modal ─────────────────────────────── */}
      <Modal open={addModal} onClose={() => setAddModal(false)} title="Add New Accountant">
        <FormRow label="Full Name" required>
          <input className="sv-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Priya Sharma" />
        </FormRow>
        <FormRow label="Email Address" required>
          <input className="sv-input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="priya@company.com" />
        </FormRow>
        <FormRow label="Password" required>
          <div style={{ position: "relative" }}>
            <input className="sv-input" type={showPwd ? "text" : "password"} value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Min. 6 characters" style={{ paddingRight: 40 }} />
            <button type="button" onClick={() => setShowPwd((v) => !v)}
              style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94A3B8" }}>
              {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </FormRow>
        <FormRow label="Access Status">
          <select className="sv-input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
          </select>
        </FormRow>
        <div style={{ padding: "10px 14px", background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 8, fontSize: 12, color: "#15803D", marginBottom: 16 }}>
          The accountant will log in at <strong>/accounts/login</strong> with their email and this password.
        </div>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={() => setAddModal(false)} className="sv-btn sv-btn--outline">Cancel</button>
          <button onClick={handleAdd} disabled={saving} className="sv-btn sv-btn--primary">
            {saving ? "Creating…" : "Create Accountant"}
          </button>
        </div>
      </Modal>

      {/* ── Edit Modal ───────────────────────────────────────── */}
      <Modal open={!!editModal} onClose={() => setEditModal(null)} title="Edit Accountant">
        {editModal && (
          <>
            <FormRow label="Full Name" required>
              <input className="sv-input" value={editModal.name} onChange={(e) => setEditModal({ ...editModal, name: e.target.value })} />
            </FormRow>
            <FormRow label="Email (read-only)">
              <input className="sv-input" value={editModal.email} disabled style={{ opacity: 0.6 }} />
            </FormRow>
            <FormRow label="Access Status">
              <select className="sv-input" value={editModal.status} onChange={(e) => setEditModal({ ...editModal, status: e.target.value })}>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="revoked">Revoked</option>
              </select>
            </FormRow>
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setEditModal(null)} className="sv-btn sv-btn--outline">Cancel</button>
              <button onClick={handleEdit} disabled={saving} className="sv-btn sv-btn--primary">
                {saving ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </>
        )}
      </Modal>

      {/* ── Reset Password Modal ─────────────────────────────── */}
      <Modal open={!!pwdModal} onClose={() => setPwdModal(null)} title={`Reset Password — ${pwdModal?.name || ""}`}>
        {pwdModal && (
          <>
            <FormRow label="New Password" required>
              <div style={{ position: "relative" }}>
                <input className="sv-input" type={showPwd ? "text" : "password"} value={pwdForm.password}
                  onChange={(e) => setPwdForm({ ...pwdForm, password: e.target.value })}
                  placeholder="Min. 6 characters" style={{ paddingRight: 40 }} />
                <button type="button" onClick={() => setShowPwd((v) => !v)}
                  style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94A3B8" }}>
                  {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </FormRow>
            <FormRow label="Confirm New Password" required>
              <div style={{ position: "relative" }}>
                <input className="sv-input" type={showConfirm ? "text" : "password"} value={pwdForm.confirm}
                  onChange={(e) => setPwdForm({ ...pwdForm, confirm: e.target.value })}
                  placeholder="Re-enter password" style={{ paddingRight: 40 }} />
                <button type="button" onClick={() => setShowConfirm((v) => !v)}
                  style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "#94A3B8" }}>
                  {showConfirm ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </FormRow>
            {pwdForm.password && pwdForm.confirm && pwdForm.password !== pwdForm.confirm && (
              <div style={{ fontSize: 12, color: "#DC2626", marginBottom: 12 }}>Passwords do not match</div>
            )}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button onClick={() => setPwdModal(null)} className="sv-btn sv-btn--outline">Cancel</button>
              <button onClick={handleResetPwd} disabled={saving || !pwdForm.password || pwdForm.password !== pwdForm.confirm} className="sv-btn sv-btn--primary">
                {saving ? "Resetting…" : "Reset Password"}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
