/**
 * AccountsTabs.jsx — all 9 Accounts portal modules
 * ─────────────────────────────────────────────────
 * Each exported component is one sidebar tab.
 * Data is fetched directly from Supabase (anon key) via
 * SECURITY DEFINER RPCs for protected tables.
 */
import { useState, useEffect, useCallback } from "react";
import {
  TrendingUp, TrendingDown, DollarSign, Plus, Pencil, Trash2,
  Download, Upload, X, Check, Search, FileText, RefreshCw,
  ChevronDown, AlertCircle, Eye, Filter,
} from "lucide-react";
import { supabase } from "../../utils/supabaseClient";
import { fmtDate, downloadCSV, getTodayStr } from "../../utils/helpers";

/* ── Shared helpers ─────────────────────────────────────── */
const CUR_SYM = { USD: "$", INR: "₹", AED: "د.إ", EUR: "€", GBP: "£" };
const fmtMoney = (v, cur = "USD") => `${CUR_SYM[cur] || ""}${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const CURRENCIES = ["USD", "INR", "AED", "EUR", "GBP"];
const today = () => getTodayStr();

const STATUS_COLORS = {
  Draft:   { bg: "#F1F5F9", color: "#64748B", border: "#CBD5E1" },
  Sent:    { bg: "#EFF6FF", color: "#2563EB", border: "#BFDBFE" },
  Signed:  { bg: "#F0FDF4", color: "#16A34A", border: "#BBF7D0" },
  active:  { bg: "#F0FDF4", color: "#16A34A", border: "#BBF7D0" },
  Pending: { bg: "#FFFBEB", color: "#D97706", border: "#FDE68A" },
  Paid:    { bg: "#F0FDF4", color: "#16A34A", border: "#BBF7D0" },
};

function Pill({ label, type }) {
  const s = STATUS_COLORS[type || label] || { bg: "#F1F5F9", color: "#64748B", border: "#CBD5E1" };
  return <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 20, background: s.bg, color: s.color, border: `1px solid ${s.border}` }}>{label}</span>;
}

function KpiCard({ title, value, sub, icon, color = "#2DC4C4", trend }) {
  return (
    <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, padding: "20px 22px", flex: "1 1 200px", minWidth: 0, boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 12 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.06em" }}>{title}</div>
        <div style={{ width: 36, height: 36, borderRadius: 10, background: color + "18", display: "flex", alignItems: "center", justifyContent: "center", color, flexShrink: 0 }}>{icon}</div>
      </div>
      <div style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", marginBottom: 4, lineHeight: 1 }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: "#94A3B8" }}>{sub}</div>}
    </div>
  );
}

function PageHeader({ title, sub, action }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", marginBottom: 24, gap: 16, flexWrap: "wrap" }}>
      <div>
        <h1 style={{ fontSize: 20, fontWeight: 800, color: "#0F172A", marginBottom: 3 }}>{title}</h1>
        {sub && <p style={{ fontSize: 13, color: "#64748B" }}>{sub}</p>}
      </div>
      {action}
    </div>
  );
}

function EmptyState({ icon, title, sub }) {
  return (
    <div style={{ textAlign: "center", padding: "60px 20px", color: "#94A3B8" }}>
      <div style={{ fontSize: 40, marginBottom: 12 }}>{icon}</div>
      <div style={{ fontSize: 15, fontWeight: 700, color: "#64748B", marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 13 }}>{sub}</div>
    </div>
  );
}

function Modal({ open, onClose, title, children, width = 520 }) {
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
      <div style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: width, maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.2)" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "20px 24px 16px", borderBottom: "1px solid #E8ECF0" }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, color: "#0F172A" }}>{title}</h3>
          <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "#94A3B8", padding: 4 }}><X size={18} /></button>
        </div>
        <div style={{ padding: 24 }}>{children}</div>
      </div>
    </div>
  );
}

function FormRow({ label, children, required }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#374151", marginBottom: 6 }}>{label}{required && <span style={{ color: "#DC2626" }}> *</span>}</label>
      {children}
    </div>
  );
}

function logActivity(user, module, action, details = {}) {
  supabase.from("account_activity_log").insert({ user_email: user?.email, module, action, details }).then(() => {});
}

/* ═══════════════════════════════════════════════════════════
   1. OVERVIEW TAB
═══════════════════════════════════════════════════════════ */
export function AccOverviewTab({ user }) {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("month");

  useEffect(() => {
    supabase.rpc("accounts_get_expenses").then(({ data }) => {
      setExpenses(data || []);
      setLoading(false);
    });
  }, []);

  const now = new Date();
  const filtered = expenses.filter((e) => {
    if (!e.payment_date) return true;
    const d = new Date(e.payment_date);
    if (period === "month") return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    if (period === "quarter") {
      const q = Math.floor(now.getMonth() / 3);
      return Math.floor(d.getMonth() / 3) === q && d.getFullYear() === now.getFullYear();
    }
    return d.getFullYear() === now.getFullYear();
  });

  const income     = filtered.filter((e) => e.type === "payment_received");
  const outflows   = filtered.filter((e) => e.type !== "payment_received");

  const sumByCur = (arr) => arr.reduce((acc, e) => {
    const c = e.currency || "USD";
    acc[c] = (acc[c] || 0) + Number(e.amount || 0);
    return acc;
  }, {});

  const incomeMap   = sumByCur(income);
  const outflowMap  = sumByCur(outflows);

  const multiLine = (map) => Object.entries(map).filter(([, v]) => v > 0)
    .map(([c, v]) => fmtMoney(v, c)).join(" · ") || "—";

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: "#94A3B8" }}>Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Financial Overview"
        sub="Company income, outflows, and net balance"
        action={
          <select value={period} onChange={(e) => setPeriod(e.target.value)} className="sv-input" style={{ width: "auto", fontSize: 13 }}>
            <option value="month">This Month</option>
            <option value="quarter">This Quarter</option>
            <option value="year">This Year</option>
          </select>
        }
      />

      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 28 }}>
        <KpiCard title="Total Income" value={multiLine(incomeMap)} sub={`${income.length} payments received`} icon={<TrendingUp size={18} />} color="#16A34A" />
        <KpiCard title="Total Outflow" value={multiLine(outflowMap)} sub={`${outflows.length} expense records`} icon={<TrendingDown size={18} />} color="#DC2626" />
        <KpiCard title="Total Records" value={filtered.length} sub="All expense entries" icon={<FileText size={18} />} color="#2563EB" />
      </div>

      {/* Breakdown by currency */}
      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden", marginBottom: 20 }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #F1F5F9", background: "#FAFBFF" }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "#0F172A" }}>Currency Breakdown</h3>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC" }}>
                {["Currency", "Total Income", "Total Outflow", "Net"].map((h) => (
                  <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CURRENCIES.filter((c) => incomeMap[c] || outflowMap[c]).map((c) => {
                const inc = incomeMap[c] || 0;
                const out = outflowMap[c] || 0;
                const net = inc - out;
                return (
                  <tr key={c} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "12px 16px", fontWeight: 700 }}>{c}</td>
                    <td style={{ padding: "12px 16px", color: "#16A34A", fontWeight: 600 }}>{fmtMoney(inc, c)}</td>
                    <td style={{ padding: "12px 16px", color: "#DC2626", fontWeight: 600 }}>{fmtMoney(out, c)}</td>
                    <td style={{ padding: "12px 16px", color: net >= 0 ? "#16A34A" : "#DC2626", fontWeight: 700 }}>{fmtMoney(Math.abs(net), c)} {net < 0 ? "↓" : "↑"}</td>
                  </tr>
                );
              })}
              {!CURRENCIES.some((c) => incomeMap[c] || outflowMap[c]) && (
                <tr><td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>No data for this period</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent income */}
      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #F1F5F9", background: "#FAFBFF" }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "#0F172A" }}>Recent Payments Received</h3>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC" }}>
                {["Date", "Client", "Amount", "Method"].map((h) => (
                  <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {income.slice(0, 8).map((e) => (
                <tr key={e.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "11px 16px", color: "#64748B" }}>{fmtDate(e.payment_date)}</td>
                  <td style={{ padding: "11px 16px", fontWeight: 600 }}>{e.client_name || e.title || "—"}</td>
                  <td style={{ padding: "11px 16px", color: "#16A34A", fontWeight: 700 }}>{fmtMoney(e.amount, e.currency)}</td>
                  <td style={{ padding: "11px 16px", color: "#64748B" }}>{e.payment_method || "—"}</td>
                </tr>
              ))}
              {!income.length && <tr><td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>No income records this period</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   2. EXPENSES TAB
═══════════════════════════════════════════════════════════ */
export function AccExpensesTab({ user }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState("");
  const [filterMonth, setFilterMonth] = useState("");
  const [modal, setModal] = useState(null); // null | "add" | row (edit)
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.rpc("accounts_get_expenses");
    setRows((data || []).filter((e) => e.type !== "payment_received" && e.type !== "salary"));
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = rows.filter((r) => {
    if (search && !(r.title || r.client_name || "").toLowerCase().includes(search.toLowerCase())) return false;
    if (filterCat && r.category !== filterCat) return false;
    if (filterMonth && r.payment_date && !r.payment_date.startsWith(filterMonth)) return false;
    return true;
  });

  const cats = [...new Set(rows.map((r) => r.category).filter(Boolean))];

  const openAdd = () => { setForm({ currency: "USD", payment_date: today(), category: "Company" }); setModal("add"); };
  const openEdit = (r) => { setForm({ ...r }); setModal("edit"); };

  const save = async () => {
    if (!form.title || !form.amount) return;
    setSaving(true);
    if (modal === "add") {
      await supabase.from("expenses").insert({
        title: form.title, category: form.category || "Company",
        amount: Number(form.amount), currency: form.currency || "USD",
        payment_date: form.payment_date || today(),
        notes: form.notes || "", type: form.type || "company",
      });
      logActivity(user, "expenses", "add_expense", { title: form.title });
    } else {
      await supabase.from("expenses").update({
        title: form.title, category: form.category,
        amount: Number(form.amount), currency: form.currency,
        payment_date: form.payment_date, notes: form.notes,
      }).eq("id", form.id);
      logActivity(user, "expenses", "edit_expense", { title: form.title });
    }
    setSaving(false);
    setModal(null);
    load();
  };

  const del = async (id) => {
    if (!window.confirm("Delete this expense?")) return;
    await supabase.from("expenses").delete().eq("id", id);
    logActivity(user, "expenses", "delete_expense", { id });
    load();
  };

  const exportCSV = () => {
    downloadCSV("expenses.csv", filtered.map((r) => ({
      Date: r.payment_date, Title: r.title, Category: r.category,
      Amount: r.amount, Currency: r.currency, Notes: r.notes,
    })));
  };

  const totalsByCur = filtered.reduce((acc, r) => {
    const c = r.currency || "USD"; acc[c] = (acc[c] || 0) + Number(r.amount || 0); return acc;
  }, {});

  return (
    <div>
      <PageHeader
        title="Expense Management"
        sub="Track and manage all company expenses"
        action={
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={exportCSV} className="sv-btn sv-btn--outline" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <Download size={14} /> Export CSV
            </button>
            <button onClick={openAdd} className="sv-btn sv-btn--primary" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <Plus size={14} /> Add Expense
            </button>
          </div>
        }
      />

      {/* KPI totals */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20 }}>
        {Object.entries(totalsByCur).filter(([, v]) => v > 0).map(([c, v]) => (
          <div key={c} style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 10, padding: "12px 18px", fontSize: 13 }}>
            <span style={{ color: "#94A3B8", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 2 }}>{c} TOTAL</span>
            <span style={{ fontWeight: 800, color: "#DC2626", fontSize: 17 }}>{fmtMoney(v, c)}</span>
          </div>
        ))}
        <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 10, padding: "12px 18px", fontSize: 13 }}>
          <span style={{ color: "#94A3B8", fontSize: 11, fontWeight: 600, display: "block", marginBottom: 2 }}>RECORDS</span>
          <span style={{ fontWeight: 800, color: "#0F172A", fontSize: 17 }}>{filtered.length}</span>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 220px" }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} />
          <input className="sv-input" placeholder="Search expenses…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 32, fontSize: 13 }} />
        </div>
        <select className="sv-input" value={filterCat} onChange={(e) => setFilterCat(e.target.value)} style={{ flex: "0 0 160px", fontSize: 13 }}>
          <option value="">All Categories</option>
          {cats.map((c) => <option key={c}>{c}</option>)}
        </select>
        <input className="sv-input" type="month" value={filterMonth} onChange={(e) => setFilterMonth(e.target.value)} style={{ flex: "0 0 160px", fontSize: 13 }} />
        {(search || filterCat || filterMonth) && (
          <button onClick={() => { setSearch(""); setFilterCat(""); setFilterMonth(""); }} className="sv-btn sv-btn--outline" style={{ fontSize: 13 }}>Clear</button>
        )}
      </div>

      {/* Table */}
      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC" }}>
                {["Date", "Title / Description", "Category", "Amount", "Actions"].map((h) => (
                  <th key={h} style={{ padding: "11px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={5} style={{ padding: 40, textAlign: "center", color: "#94A3B8" }}>Loading…</td></tr>
              ) : filtered.length ? filtered.map((r) => (
                <tr key={r.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "11px 16px", color: "#64748B", whiteSpace: "nowrap" }}>{fmtDate(r.payment_date)}</td>
                  <td style={{ padding: "11px 16px" }}>
                    <div style={{ fontWeight: 600 }}>{r.title || r.client_name || "—"}</div>
                    {r.notes && <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{r.notes}</div>}
                  </td>
                  <td style={{ padding: "11px 16px" }}><Pill label={r.category || "General"} /></td>
                  <td style={{ padding: "11px 16px", fontWeight: 700, color: "#DC2626" }}>{fmtMoney(r.amount, r.currency)}</td>
                  <td style={{ padding: "11px 16px" }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button onClick={() => openEdit(r)} className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 10px" }}><Pencil size={12} /></button>
                      <button onClick={() => del(r.id)} className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 10px", color: "#DC2626", borderColor: "#FECACA" }}><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              )) : (
                <tr><td colSpan={5}><EmptyState icon="💸" title="No expenses found" sub="Add your first expense or adjust filters" /></td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Modal */}
      <Modal open={!!modal} onClose={() => setModal(null)} title={modal === "add" ? "Add Expense" : "Edit Expense"}>
        <FormRow label="Title / Description" required>
          <input className="sv-input" value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Office supplies" />
        </FormRow>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <FormRow label="Amount" required>
            <input className="sv-input" type="number" min="0" value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
          </FormRow>
          <FormRow label="Currency">
            <select className="sv-input" value={form.currency || "USD"} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </FormRow>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <FormRow label="Category">
            <input className="sv-input" value={form.category || ""} onChange={(e) => setForm({ ...form, category: e.target.value })} placeholder="Company, Salary, etc." />
          </FormRow>
          <FormRow label="Date">
            <input className="sv-input" type="date" value={form.payment_date || today()} onChange={(e) => setForm({ ...form, payment_date: e.target.value })} />
          </FormRow>
        </div>
        <FormRow label="Notes">
          <textarea className="sv-input" rows={3} value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional notes…" style={{ resize: "vertical" }} />
        </FormRow>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
          <button onClick={() => setModal(null)} className="sv-btn sv-btn--outline">Cancel</button>
          <button onClick={save} disabled={saving} className="sv-btn sv-btn--primary">{saving ? "Saving…" : "Save Expense"}</button>
        </div>
      </Modal>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   3. INSERTION ORDERS TAB
═══════════════════════════════════════════════════════════ */
export function AccInsertionOrdersTab({ user }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ title: "", file_url: "" });
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("account_documents").select("*").eq("type", "insertion_order").order("created_at", { ascending: false });
    setOrders(data || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = orders.filter((o) => !search || o.title.toLowerCase().includes(search.toLowerCase()));

  const save = async () => {
    if (!form.title) return;
    setSaving(true);
    await supabase.from("account_documents").insert({ title: form.title, type: "insertion_order", file_url: form.file_url, uploaded_by: user?.email });
    logActivity(user, "insertion_orders", "add", { title: form.title });
    setSaving(false);
    setModal(false);
    setForm({ title: "", file_url: "" });
    load();
  };

  const del = async (id) => {
    if (!window.confirm("Delete this insertion order?")) return;
    await supabase.from("account_documents").delete().eq("id", id);
    load();
  };

  return (
    <div>
      <PageHeader
        title="Insertion Orders"
        sub="Manage all insertion order documents"
        action={
          <button onClick={() => setModal(true)} className="sv-btn sv-btn--primary" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <Plus size={14} /> New Insertion Order
          </button>
        }
      />
      <div style={{ display: "flex", gap: 10, marginBottom: 16 }}>
        <div style={{ position: "relative", flex: 1 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} />
          <input className="sv-input" placeholder="Search orders…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 32, fontSize: 13 }} />
        </div>
      </div>
      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC" }}>
                {["Title", "Uploaded By", "Date", "Actions"].map((h) => (
                  <th key={h} style={{ padding: "11px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={4} style={{ padding: 40, textAlign: "center", color: "#94A3B8" }}>Loading…</td></tr>
                : filtered.length ? filtered.map((o) => (
                  <tr key={o.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "11px 16px" }}>
                      <div style={{ fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
                        <FileText size={14} style={{ color: "#2563EB" }} /> {o.title}
                      </div>
                    </td>
                    <td style={{ padding: "11px 16px", color: "#64748B" }}>{o.uploaded_by || "—"}</td>
                    <td style={{ padding: "11px 16px", color: "#64748B" }}>{fmtDate(o.created_at)}</td>
                    <td style={{ padding: "11px 16px" }}>
                      <div style={{ display: "flex", gap: 6 }}>
                        {o.file_url && <a href={o.file_url} target="_blank" rel="noreferrer" className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 10px", textDecoration: "none" }}><Download size={12} /></a>}
                        <button onClick={() => del(o.id)} className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 10px", color: "#DC2626", borderColor: "#FECACA" }}><Trash2 size={12} /></button>
                      </div>
                    </td>
                  </tr>
                )) : <tr><td colSpan={4}><EmptyState icon="📋" title="No insertion orders" sub="Add your first insertion order document" /></td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modal} onClose={() => setModal(false)} title="New Insertion Order">
        <FormRow label="Order Title" required>
          <input className="sv-input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. IO-2026-001 - Client Name" />
        </FormRow>
        <FormRow label="File URL (Google Drive, Dropbox, etc.)">
          <input className="sv-input" value={form.file_url} onChange={(e) => setForm({ ...form, file_url: e.target.value })} placeholder="https://..." />
        </FormRow>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={() => setModal(false)} className="sv-btn sv-btn--outline">Cancel</button>
          <button onClick={save} disabled={saving || !form.title} className="sv-btn sv-btn--primary">{saving ? "Saving…" : "Save Order"}</button>
        </div>
      </Modal>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   4. CONFIRMATION ORDERS TAB
═══════════════════════════════════════════════════════════ */
export function AccConfirmationOrdersTab({ user }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("confirmation_orders").select("*").order("created_at", { ascending: false });
    setOrders(data || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = orders.filter((o) => {
    if (search && !o.client_name.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterStatus && o.status !== filterStatus) return false;
    return true;
  });

  const openAdd = () => { setForm({ currency: "USD", date: today(), status: "Draft" }); setModal("add"); };
  const openEdit = (o) => { setForm({ ...o }); setModal("edit"); };

  const save = async () => {
    if (!form.client_name) return;
    setSaving(true);
    if (modal === "add") {
      await supabase.from("confirmation_orders").insert({ ...form, created_by: user?.email });
      logActivity(user, "confirmation_orders", "add", { client: form.client_name });
    } else {
      await supabase.from("confirmation_orders").update({ ...form, updated_at: new Date().toISOString() }).eq("id", form.id);
      logActivity(user, "confirmation_orders", "edit", { client: form.client_name });
    }
    setSaving(false);
    setModal(null);
    load();
  };

  const updateStatus = async (id, status) => {
    await supabase.from("confirmation_orders").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    logActivity(user, "confirmation_orders", "status_change", { id, status });
    load();
  };

  const del = async (id) => {
    if (!window.confirm("Delete this confirmation order?")) return;
    await supabase.from("confirmation_orders").delete().eq("id", id);
    load();
  };

  return (
    <div>
      <PageHeader
        title="Confirmation Orders"
        sub="Track client confirmation documents and their status"
        action={
          <button onClick={openAdd} className="sv-btn sv-btn--primary" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <Plus size={14} /> New Confirmation Order
          </button>
        }
      />

      {/* Status summary */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20 }}>
        {["Draft", "Sent", "Signed"].map((s) => {
          const count = orders.filter((o) => o.status === s).length;
          const sc = STATUS_COLORS[s];
          return (
            <div key={s} style={{ background: sc.bg, border: `1px solid ${sc.border}`, borderRadius: 10, padding: "10px 16px", cursor: "pointer" }}
              onClick={() => setFilterStatus(filterStatus === s ? "" : s)}>
              <div style={{ fontSize: 11, fontWeight: 600, color: sc.color, marginBottom: 2 }}>{s}</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: sc.color }}>{count}</div>
            </div>
          );
        })}
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} />
          <input className="sv-input" placeholder="Search by client…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 32, fontSize: 13 }} />
        </div>
        <select className="sv-input" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={{ flex: "0 0 160px", fontSize: 13 }}>
          <option value="">All Statuses</option>
          {["Draft", "Sent", "Signed"].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC" }}>
                {["Date", "Client", "Project", "Amount", "Status", "Actions"].map((h) => (
                  <th key={h} style={{ padding: "11px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={6} style={{ padding: 40, textAlign: "center", color: "#94A3B8" }}>Loading…</td></tr>
                : filtered.length ? filtered.map((o) => (
                  <tr key={o.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "11px 16px", color: "#64748B" }}>{fmtDate(o.date)}</td>
                    <td style={{ padding: "11px 16px", fontWeight: 600 }}>{o.client_name}</td>
                    <td style={{ padding: "11px 16px", color: "#64748B" }}>{o.project || "—"}</td>
                    <td style={{ padding: "11px 16px", fontWeight: 700 }}>{fmtMoney(o.amount, o.currency)}</td>
                    <td style={{ padding: "11px 16px" }}>
                      <select value={o.status} onChange={(e) => updateStatus(o.id, e.target.value)}
                        style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 20, border: `1px solid ${STATUS_COLORS[o.status]?.border || "#CBD5E1"}`, background: STATUS_COLORS[o.status]?.bg || "#F1F5F9", color: STATUS_COLORS[o.status]?.color || "#64748B", cursor: "pointer" }}>
                        {["Draft", "Sent", "Signed"].map((s) => <option key={s}>{s}</option>)}
                      </select>
                    </td>
                    <td style={{ padding: "11px 16px" }}>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button onClick={() => openEdit(o)} className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 10px" }}><Pencil size={12} /></button>
                        {o.file_url && <a href={o.file_url} target="_blank" rel="noreferrer" className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 10px", textDecoration: "none" }}><Download size={12} /></a>}
                        <button onClick={() => del(o.id)} className="sv-btn sv-btn--sm sv-btn--outline" style={{ padding: "5px 10px", color: "#DC2626", borderColor: "#FECACA" }}><Trash2 size={12} /></button>
                      </div>
                    </td>
                  </tr>
                )) : <tr><td colSpan={6}><EmptyState icon="✅" title="No confirmation orders" sub="Create your first confirmation order" /></td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal === "add" ? "New Confirmation Order" : "Edit Confirmation Order"}>
        <FormRow label="Client Name" required>
          <input className="sv-input" value={form.client_name || ""} onChange={(e) => setForm({ ...form, client_name: e.target.value })} placeholder="Client name" />
        </FormRow>
        <FormRow label="Project / Campaign">
          <input className="sv-input" value={form.project || ""} onChange={(e) => setForm({ ...form, project: e.target.value })} placeholder="e.g. Website redesign" />
        </FormRow>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <FormRow label="Amount">
            <input className="sv-input" type="number" min="0" value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" />
          </FormRow>
          <FormRow label="Currency">
            <select className="sv-input" value={form.currency || "USD"} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </FormRow>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <FormRow label="Date">
            <input className="sv-input" type="date" value={form.date || today()} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </FormRow>
          <FormRow label="Status">
            <select className="sv-input" value={form.status || "Draft"} onChange={(e) => setForm({ ...form, status: e.target.value })}>
              {["Draft", "Sent", "Signed"].map((s) => <option key={s}>{s}</option>)}
            </select>
          </FormRow>
        </div>
        <FormRow label="Document URL (Google Drive, etc.)">
          <input className="sv-input" value={form.file_url || ""} onChange={(e) => setForm({ ...form, file_url: e.target.value })} placeholder="https://..." />
        </FormRow>
        <FormRow label="Notes">
          <textarea className="sv-input" rows={2} value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} style={{ resize: "vertical" }} />
        </FormRow>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={() => setModal(null)} className="sv-btn sv-btn--outline">Cancel</button>
          <button onClick={save} disabled={saving || !form.client_name} className="sv-btn sv-btn--primary">{saving ? "Saving…" : "Save"}</button>
        </div>
      </Modal>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   5. SIGNED CONFIRMATIONS TAB
═══════════════════════════════════════════════════════════ */
export function AccSignedConfirmationsTab({ user }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(null);
  const [signedUrl, setSignedUrl] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("confirmation_orders").select("*").order("date", { ascending: false });
    setOrders(data || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const uploadSigned = async (id) => {
    const url = signedUrl[id];
    if (!url) return;
    setUploading(id);
    await supabase.from("confirmation_orders").update({ signed_file_url: url, status: "Signed", updated_at: new Date().toISOString() }).eq("id", id);
    logActivity(user, "signed_confirmations", "upload_signed", { id });
    setUploading(null);
    setSignedUrl((p) => ({ ...p, [id]: "" }));
    load();
  };

  const signed   = orders.filter((o) => o.status === "Signed");
  const pending  = orders.filter((o) => o.status !== "Signed");

  return (
    <div>
      <PageHeader
        title="Signed Confirmation Orders"
        sub="Upload and track signed copies from clients"
      />

      {/* Summary pills */}
      <div style={{ display: "flex", gap: 10, marginBottom: 24 }}>
        <div style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 10, padding: "10px 18px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#16A34A", marginBottom: 2 }}>SIGNED</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#16A34A" }}>{signed.length}</div>
        </div>
        <div style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: "10px 18px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#D97706", marginBottom: 2 }}>PENDING SIGNATURE</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#D97706" }}>{pending.length}</div>
        </div>
      </div>

      {/* Pending uploads */}
      {pending.length > 0 && (
        <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden", marginBottom: 20 }}>
          <div style={{ padding: "14px 18px", background: "#FFFBEB", borderBottom: "1px solid #FDE68A" }}>
            <h3 style={{ fontSize: 13, fontWeight: 700, color: "#D97706" }}>Awaiting Signed Copy</h3>
          </div>
          {pending.map((o) => (
            <div key={o.id} style={{ padding: "14px 18px", borderBottom: "1px solid #F1F5F9", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 180 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{o.client_name}</div>
                <div style={{ fontSize: 11, color: "#94A3B8" }}>{o.project} · {fmtDate(o.date)} · {fmtMoney(o.amount, o.currency)}</div>
              </div>
              {o.file_url && <a href={o.file_url} target="_blank" rel="noreferrer" className="sv-btn sv-btn--sm sv-btn--outline" style={{ textDecoration: "none", fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}><Eye size={12} /> View Original</a>}
              <input className="sv-input" placeholder="Paste signed doc URL…" value={signedUrl[o.id] || ""} onChange={(e) => setSignedUrl((p) => ({ ...p, [o.id]: e.target.value }))} style={{ flex: "1 1 240px", fontSize: 12 }} />
              <button onClick={() => uploadSigned(o.id)} disabled={!signedUrl[o.id] || uploading === o.id} className="sv-btn sv-btn--primary" style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}>
                <Upload size={12} /> {uploading === o.id ? "Saving…" : "Mark Signed"}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Signed list */}
      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ padding: "14px 18px", background: "#F0FDF4", borderBottom: "1px solid #BBF7D0" }}>
          <h3 style={{ fontSize: 13, fontWeight: 700, color: "#16A34A" }}>Completed — Signed Confirmations</h3>
        </div>
        {loading ? <div style={{ padding: 30, textAlign: "center", color: "#94A3B8" }}>Loading…</div>
          : signed.length ? signed.map((o) => (
            <div key={o.id} style={{ padding: "14px 18px", borderBottom: "1px solid #F1F5F9", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
              <Check size={16} style={{ color: "#16A34A", flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{o.client_name}</div>
                <div style={{ fontSize: 11, color: "#94A3B8" }}>{o.project} · {fmtDate(o.date)} · {fmtMoney(o.amount, o.currency)}</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {o.file_url && <a href={o.file_url} target="_blank" rel="noreferrer" className="sv-btn sv-btn--sm sv-btn--outline" style={{ textDecoration: "none", fontSize: 12 }}><Eye size={12} /> Original</a>}
                {o.signed_file_url && <a href={o.signed_file_url} target="_blank" rel="noreferrer" className="sv-btn sv-btn--sm sv-btn--outline" style={{ textDecoration: "none", fontSize: 12, color: "#16A34A", borderColor: "#BBF7D0" }}><Download size={12} /> Signed</a>}
              </div>
            </div>
          )) : <EmptyState icon="✍️" title="No signed confirmations yet" sub="Mark orders as signed above" />}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   6. PAYMENTS RECEIVED TAB
═══════════════════════════════════════════════════════════ */
export function AccPaymentsTab({ user }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterCur, setFilterCur] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.rpc("accounts_get_expenses");
    setRows((data || []).filter((e) => e.type === "payment_received"));
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const filtered = rows.filter((r) => {
    if (search && !(r.client_name || r.title || "").toLowerCase().includes(search.toLowerCase())) return false;
    if (filterCur && r.currency !== filterCur) return false;
    return true;
  });

  const totals = filtered.reduce((acc, r) => {
    const c = r.currency || "USD"; acc[c] = (acc[c] || 0) + Number(r.amount || 0); return acc;
  }, {});

  const exportCSV = () => {
    downloadCSV("payments_received.csv", filtered.map((r) => ({
      Date: r.payment_date, Client: r.client_name, Amount: r.amount, Currency: r.currency,
      Method: r.payment_method, Reference: r.contract_order, Notes: r.notes,
    })));
  };

  return (
    <div>
      <PageHeader
        title="Payments Received"
        sub="All client income and payment records"
        action={
          <button onClick={exportCSV} className="sv-btn sv-btn--outline" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <Download size={14} /> Export CSV
          </button>
        }
      />

      {/* Running totals by currency */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 20 }}>
        {Object.entries(totals).filter(([, v]) => v > 0).map(([c, v]) => (
          <div key={c} style={{ background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 10, padding: "12px 18px", cursor: "pointer" }}
            onClick={() => setFilterCur(filterCur === c ? "" : c)}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "#16A34A", marginBottom: 2 }}>{c} RECEIVED</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: "#16A34A" }}>{fmtMoney(v, c)}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} />
          <input className="sv-input" placeholder="Search by client…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 32, fontSize: 13 }} />
        </div>
        <select className="sv-input" value={filterCur} onChange={(e) => setFilterCur(e.target.value)} style={{ flex: "0 0 140px", fontSize: 13 }}>
          <option value="">All Currencies</option>
          {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC" }}>
                {["Date", "Client", "Amount", "Currency", "Method", "Reference / ID", "Notes"].map((h) => (
                  <th key={h} style={{ padding: "11px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {loading ? <tr><td colSpan={7} style={{ padding: 40, textAlign: "center", color: "#94A3B8" }}>Loading…</td></tr>
                : filtered.length ? filtered.map((r) => (
                  <tr key={r.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "11px 16px", color: "#64748B", whiteSpace: "nowrap" }}>{fmtDate(r.payment_date)}</td>
                    <td style={{ padding: "11px 16px", fontWeight: 600 }}>{r.client_name || r.title || "—"}</td>
                    <td style={{ padding: "11px 16px", fontWeight: 800, color: "#16A34A" }}>{fmtMoney(r.amount, r.currency)}</td>
                    <td style={{ padding: "11px 16px" }}><Pill label={r.currency || "USD"} /></td>
                    <td style={{ padding: "11px 16px", color: "#64748B" }}>{r.payment_method || "—"}</td>
                    <td style={{ padding: "11px 16px", color: "#64748B", fontSize: 11 }}>{r.contract_order || "—"}</td>
                    <td style={{ padding: "11px 16px", color: "#94A3B8", fontSize: 11 }}>{r.notes || "—"}</td>
                  </tr>
                )) : <tr><td colSpan={7}><EmptyState icon="💰" title="No payments found" sub="Payments added in the Admin portal appear here" /></td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   7. SALARY & FREELANCER TAB (read-only)
═══════════════════════════════════════════════════════════ */
export function AccSalaryTab({ user }) {
  const [salaries, setSalaries] = useState([]);
  const [freelancers, setFreelancers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      supabase.rpc("accounts_get_salaries"),
      supabase.rpc("accounts_get_expenses"),
    ]).then(([sal, exp]) => {
      setSalaries(sal.data || []);
      setFreelancers((exp.data || []).filter((e) => e.type === "salary" || e.type === "freelancer"));
      setLoading(false);
    });
  }, []);

  const totalSalaryInr = salaries.reduce((sum, s) => {
    const payments = s.payments || {};
    return sum + Object.values(payments).reduce((a, p) => a + (Number(p?.netPay || p?.amount || 0)), 0);
  }, 0);

  const totalFreelancer = freelancers.reduce((acc, e) => {
    const c = e.currency || "INR"; acc[c] = (acc[c] || 0) + Number(e.amount || 0); return acc;
  }, {});

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: "#94A3B8" }}>Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Salary & Freelancer Payouts"
        sub="Read-only view of all salary disbursements and freelancer payments"
      />

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 24 }}>
        <div style={{ background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 10, padding: "12px 18px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#2563EB", marginBottom: 2 }}>EMPLOYEES ON PAYROLL</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#2563EB" }}>{salaries.length}</div>
        </div>
        <div style={{ background: "#FDF4FF", border: "1px solid #E9D5FF", borderRadius: 10, padding: "12px 18px" }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#7C3AED", marginBottom: 2 }}>FREELANCER PAYMENTS</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#7C3AED" }}>{freelancers.length}</div>
        </div>
        {Object.entries(totalFreelancer).filter(([, v]) => v > 0).map(([c, v]) => (
          <div key={c} style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 10, padding: "12px 18px" }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: "#D97706", marginBottom: 2 }}>{c} FREELANCER TOTAL</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: "#D97706" }}>{fmtMoney(v, c)}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 14px", background: "#F0FDF4", border: "1px solid #BBF7D0", borderRadius: 8, marginBottom: 20, fontSize: 12, color: "#15803D" }}>
        <AlertCircle size={14} /> Salary and freelancer records are managed by Admin. This is a read-only view.
      </div>

      {/* Freelancer expense records */}
      {freelancers.length > 0 && (
        <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden", marginBottom: 20 }}>
          <div style={{ padding: "14px 18px", borderBottom: "1px solid #F1F5F9", background: "#FAFBFF" }}>
            <h3 style={{ fontSize: 14, fontWeight: 700, color: "#0F172A" }}>Freelancer Payouts</h3>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#F8FAFC" }}>
                  {["Date", "Name / Description", "Type", "Amount"].map((h) => (
                    <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {freelancers.map((e) => (
                  <tr key={e.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "11px 16px", color: "#64748B" }}>{fmtDate(e.payment_date)}</td>
                    <td style={{ padding: "11px 16px", fontWeight: 600 }}>{e.title || e.client_name || "—"}</td>
                    <td style={{ padding: "11px 16px" }}><Pill label={e.type === "salary" ? "Salary" : "Freelancer"} /></td>
                    <td style={{ padding: "11px 16px", fontWeight: 700, color: "#7C3AED" }}>{fmtMoney(e.amount, e.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!freelancers.length && !salaries.length && (
        <EmptyState icon="👥" title="No salary records found" sub="Salary data is managed in the Admin portal" />
      )}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   8. DOCUMENTS LIBRARY TAB
═══════════════════════════════════════════════════════════ */
export function AccDocumentsTab({ user }) {
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data } = await supabase.from("account_documents").select("*").order("created_at", { ascending: false });
    setDocs(data || []);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const types = [...new Set(docs.map((d) => d.type).filter(Boolean))];
  const filtered = docs.filter((d) => {
    if (search && !d.title.toLowerCase().includes(search.toLowerCase())) return false;
    if (filterType && d.type !== filterType) return false;
    return true;
  });

  const save = async () => {
    if (!form.title) return;
    setSaving(true);
    await supabase.from("account_documents").insert({ title: form.title, type: form.type || "document", file_url: form.file_url, tags: form.tags ? form.tags.split(",").map((t) => t.trim()) : [], uploaded_by: user?.email });
    logActivity(user, "documents", "upload", { title: form.title });
    setSaving(false);
    setModal(false);
    setForm({});
    load();
  };

  const del = async (id) => {
    if (!window.confirm("Remove this document?")) return;
    await supabase.from("account_documents").delete().eq("id", id);
    load();
  };

  const DOC_TYPE_COLORS = {
    insertion_order:    { bg: "#EFF6FF", color: "#2563EB" },
    confirmation_order: { bg: "#F0FDF4", color: "#16A34A" },
    receipt:            { bg: "#FFFBEB", color: "#D97706" },
    contract:           { bg: "#FDF4FF", color: "#7C3AED" },
    document:           { bg: "#F1F5F9", color: "#64748B" },
  };

  return (
    <div>
      <PageHeader
        title="Documents Library"
        sub="Central repository for all account documents"
        action={
          <button onClick={() => { setForm({}); setModal(true); }} className="sv-btn sv-btn--primary" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <Plus size={14} /> Add Document
          </button>
        }
      />

      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: 1 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} />
          <input className="sv-input" placeholder="Search documents…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ paddingLeft: 32, fontSize: 13 }} />
        </div>
        <select className="sv-input" value={filterType} onChange={(e) => setFilterType(e.target.value)} style={{ flex: "0 0 180px", fontSize: 13 }}>
          <option value="">All Types</option>
          {types.map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      {loading ? <div style={{ padding: 40, textAlign: "center", color: "#94A3B8" }}>Loading…</div>
        : filtered.length ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
            {filtered.map((d) => {
              const tc = DOC_TYPE_COLORS[d.type] || DOC_TYPE_COLORS.document;
              return (
                <div key={d.id} style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                    <div style={{ width: 36, height: 36, borderRadius: 8, background: tc.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      <FileText size={16} style={{ color: tc.color }} />
                    </div>
                    <button onClick={() => del(d.id)} style={{ background: "none", border: "none", cursor: "pointer", color: "#CBD5E1", padding: 2 }}><Trash2 size={13} /></button>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 13, color: "#0F172A", marginBottom: 3 }}>{d.title}</div>
                    <div style={{ fontSize: 11, color: "#94A3B8" }}>{fmtDate(d.created_at)} · {d.uploaded_by || "—"}</div>
                  </div>
                  {d.tags?.length > 0 && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {d.tags.map((t) => <span key={t} style={{ fontSize: 10, background: "#F1F5F9", color: "#64748B", padding: "2px 7px", borderRadius: 10, fontWeight: 600 }}>{t}</span>)}
                    </div>
                  )}
                  <span style={{ display: "inline-flex", padding: "3px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, background: tc.bg, color: tc.color, width: "fit-content" }}>
                    {(d.type || "document").replace(/_/g, " ")}
                  </span>
                  {d.file_url && (
                    <a href={d.file_url} target="_blank" rel="noreferrer" className="sv-btn sv-btn--outline" style={{ fontSize: 12, textDecoration: "none", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}>
                      <Download size={12} /> Download
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        ) : <EmptyState icon="📁" title="No documents found" sub="Upload documents to build your library" />}

      <Modal open={modal} onClose={() => setModal(false)} title="Add Document">
        <FormRow label="Document Title" required>
          <input className="sv-input" value={form.title || ""} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Q4 Invoice - ClientName" />
        </FormRow>
        <FormRow label="Document Type">
          <select className="sv-input" value={form.type || "document"} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            {["document", "insertion_order", "confirmation_order", "receipt", "contract"].map((t) => (
              <option key={t} value={t}>{t.replace(/_/g, " ")}</option>
            ))}
          </select>
        </FormRow>
        <FormRow label="File URL (Google Drive, Dropbox, etc.)">
          <input className="sv-input" value={form.file_url || ""} onChange={(e) => setForm({ ...form, file_url: e.target.value })} placeholder="https://..." />
        </FormRow>
        <FormRow label="Tags (comma-separated)">
          <input className="sv-input" value={form.tags || ""} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="invoice, Q4, client-name" />
        </FormRow>
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button onClick={() => setModal(false)} className="sv-btn sv-btn--outline">Cancel</button>
          <button onClick={save} disabled={saving || !form.title} className="sv-btn sv-btn--primary">{saving ? "Saving…" : "Save Document"}</button>
        </div>
      </Modal>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════
   9. REPORTS & EXPORT TAB
═══════════════════════════════════════════════════════════ */
export function AccReportsTab({ user }) {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState(today());
  const [currency, setCurrency] = useState("all");

  useEffect(() => {
    supabase.rpc("accounts_get_expenses").then(({ data }) => {
      setExpenses(data || []);
      setLoading(false);
    });
  }, []);

  const inRange = (row) => {
    const d = row.payment_date;
    if (!d) return true;
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };
  const inCur = (row) => currency === "all" || row.currency === currency;

  const filtered = expenses.filter((e) => inRange(e) && inCur(e));
  const income    = filtered.filter((e) => e.type === "payment_received");
  const outflows  = filtered.filter((e) => e.type !== "payment_received");

  const sumByCur = (arr) => arr.reduce((acc, e) => {
    const c = e.currency || "USD"; acc[c] = (acc[c] || 0) + Number(e.amount || 0); return acc;
  }, {});
  const incomeByCur  = sumByCur(income);
  const outflowByCur = sumByCur(outflows);

  const exportFull = () => {
    downloadCSV("financial_report.csv", filtered.map((r) => ({
      Date: r.payment_date, Type: r.type, Title: r.title || r.client_name,
      Category: r.category, Amount: r.amount, Currency: r.currency,
      Method: r.payment_method, Reference: r.contract_order, Notes: r.notes,
    })));
    logActivity(user, "reports", "export_csv", { from: dateFrom, to: dateTo });
  };

  const exportPL = () => {
    const curList = [...new Set(filtered.map((e) => e.currency).filter(Boolean))];
    const rows = curList.map((c) => ({
      Currency: c,
      "Total Income": incomeByCur[c] || 0,
      "Total Outflow": outflowByCur[c] || 0,
      "Net Balance": (incomeByCur[c] || 0) - (outflowByCur[c] || 0),
    }));
    downloadCSV("pl_summary.csv", rows);
  };

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: "#94A3B8" }}>Loading…</div>;

  return (
    <div>
      <PageHeader
        title="Reports & Export"
        sub="Generate P&L summaries and export financial data"
      />

      {/* Filters */}
      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, padding: 20, marginBottom: 20 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 14 }}>Report Filters</div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 160px" }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: "#374151", display: "block", marginBottom: 5 }}>From Date</label>
            <input className="sv-input" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} style={{ fontSize: 13 }} />
          </div>
          <div style={{ flex: "1 1 160px" }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: "#374151", display: "block", marginBottom: 5 }}>To Date</label>
            <input className="sv-input" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} style={{ fontSize: 13 }} />
          </div>
          <div style={{ flex: "1 1 140px" }}>
            <label style={{ fontSize: 11, fontWeight: 600, color: "#374151", display: "block", marginBottom: 5 }}>Currency</label>
            <select className="sv-input" value={currency} onChange={(e) => setCurrency(e.target.value)} style={{ fontSize: 13 }}>
              <option value="all">All Currencies</option>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <button onClick={() => { setDateFrom(""); setDateTo(today()); setCurrency("all"); }} className="sv-btn sv-btn--outline" style={{ fontSize: 13 }}>
            <RefreshCw size={13} /> Reset
          </button>
        </div>
      </div>

      {/* P&L Summary */}
      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden", marginBottom: 20 }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #F1F5F9", background: "#FAFBFF", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "#0F172A" }}>P&L Summary — {filtered.length} records</h3>
          <button onClick={exportPL} className="sv-btn sv-btn--outline" style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}>
            <Download size={12} /> Export P&L
          </button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC" }}>
                {["Currency", "Total Income", "Total Outflow", "Net Balance"].map((h) => (
                  <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...new Set(filtered.map((e) => e.currency).filter(Boolean))].map((c) => {
                const inc = incomeByCur[c] || 0;
                const out = outflowByCur[c] || 0;
                const net = inc - out;
                return (
                  <tr key={c} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "12px 16px", fontWeight: 700 }}>{c}</td>
                    <td style={{ padding: "12px 16px", color: "#16A34A", fontWeight: 700 }}>{fmtMoney(inc, c)}</td>
                    <td style={{ padding: "12px 16px", color: "#DC2626", fontWeight: 700 }}>{fmtMoney(out, c)}</td>
                    <td style={{ padding: "12px 16px", fontWeight: 800, color: net >= 0 ? "#16A34A" : "#DC2626" }}>
                      {net < 0 ? "−" : "+"}{fmtMoney(Math.abs(net), c)}
                    </td>
                  </tr>
                );
              })}
              {!filtered.length && <tr><td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>No data in selected range</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* Category breakdown */}
      <div style={{ background: "#fff", border: "1px solid #E8ECF0", borderRadius: 12, overflow: "hidden", marginBottom: 20 }}>
        <div style={{ padding: "16px 20px", borderBottom: "1px solid #F1F5F9", background: "#FAFBFF" }}>
          <h3 style={{ fontSize: 14, fontWeight: 700, color: "#0F172A" }}>Expense Breakdown by Category</h3>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC" }}>
                {["Category", "Records", "Total Amount (mixed currencies)"].map((h) => (
                  <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontWeight: 600, color: "#64748B", fontSize: 11, textTransform: "uppercase", borderBottom: "1px solid #E8ECF0" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Object.entries(
                outflows.reduce((acc, e) => {
                  const cat = e.category || "General";
                  if (!acc[cat]) acc[cat] = { count: 0, byCur: {} };
                  acc[cat].count++;
                  const c = e.currency || "USD";
                  acc[cat].byCur[c] = (acc[cat].byCur[c] || 0) + Number(e.amount || 0);
                  return acc;
                }, {})
              ).sort(([, a], [, b]) => b.count - a.count).map(([cat, { count, byCur }]) => (
                <tr key={cat} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "11px 16px", fontWeight: 600 }}>{cat}</td>
                  <td style={{ padding: "11px 16px", color: "#64748B" }}>{count}</td>
                  <td style={{ padding: "11px 16px" }}>{Object.entries(byCur).map(([c, v]) => fmtMoney(v, c)).join(" · ")}</td>
                </tr>
              ))}
              {!outflows.length && <tr><td colSpan={3} style={{ padding: 20, textAlign: "center", color: "#94A3B8" }}>No expense data</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* Export actions */}
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <button onClick={exportFull} className="sv-btn sv-btn--primary" style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13 }}>
          <Download size={14} /> Export Full Ledger (CSV)
        </button>
        <button onClick={exportPL} className="sv-btn sv-btn--outline" style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13 }}>
          <Download size={14} /> Export P&L Summary (CSV)
        </button>
      </div>
    </div>
  );
}
