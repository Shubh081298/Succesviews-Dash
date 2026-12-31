/**
 * AdminTabs.jsx — Admin Portal tab content (Overview, Reports,
 * Leaderboard, Analytics, Departments, Leave Board, Settings).
 * Admin-only; never imported by the Employee Portal.
 */
import { useState, useEffect, useRef } from "react";
import {
  PieChart, Pie, Cell, BarChart, Bar, LineChart, Line, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";
import { ClickCard, Avatar } from "../../components/ui";
import { DeptCard } from "../../components/admin";
import {
  CHART_COLORS, TT, LEG, TICK, NAVY, BLUE, GREEN, ORANGE, PURPLE, AMBER,
} from "../../utils/constants";
import { fmtDate, fmtCurr, fmtSalary, sum, empLabel, humanizeKey, downloadCSV, domainColor } from "../../utils/helpers";
import { formatINR, convertToINRSync } from "../../utils/currency";
import { supabase } from "../../utils/supabaseClient";
import { Mail, Send, Target, Handshake, CheckCircle2, Megaphone, IndianRupee, FileText, Banknote } from "lucide-react";
import { Download, Plus, Pencil, KeyRound, Eye, EyeOff, X, Palette, Building2 } from "lucide-react";
import { Palmtree, CalendarDays, Clock, XCircle, Check, Search as SearchIcon, Inbox } from "lucide-react";
import { LayoutDashboard, Receipt, Users as UsersIcon } from "lucide-react";
import { Layers, TrendingUp, Trash2, UserPlus, FileSignature } from "lucide-react";
import { Users, ShieldCheck, MessageSquare, Globe2, Image as ImageIcon, Briefcase as BriefcaseIcon, UserCog } from "lucide-react";
import { FolderOpen, BookOpen, Wallet, Bell, ArrowLeft, AlertTriangle } from "lucide-react";
import { UserX, UserCheck, RotateCcw, History as HistoryIcon } from "lucide-react";
import DesignPushToggle from "../../components/design/DesignPushToggle";
import AddEmployeeModal from "../../components/admin/AddEmployeeModal";
import EmployeeProfileModal from "../../components/admin/EmployeeProfileModal";
import WorkflowTimeline, { buildRevisions } from "../../components/design/WorkflowTimeline";
import { ClientHub } from "../../components/employee/Pipeline";
import { isOnHold, holdInfo, completedAt, isCompleted, sortWithCompletedLast } from "../../utils/designMeta";
import LeadWorkflow from "../../components/crm/LeadWorkflow";
import LeadTimeline from "../../components/crm/LeadTimeline";
import LeadReverseActions from "../../components/crm/LeadReverseActions";
import { NURTURE_STATUSES, WORKFLOW_STEPS, stageColour, progressOf, isClosed } from "../../utils/crmWorkflow";

/* ───────────────────────────────────────────────────────────────
 * OverviewTab — 5 primary + 5 secondary KPI cards (period-filtered)
 * + analytics charts + today's submission grid + recent pending.
 * ──────────────────────────────────────────────────────────────*/
export function OverviewTab({ empStats, ovFiltered, employees = [], ovFrom = "", ovTo = "", ovPeriod, setOvPeriod, ovDateFrom, setOvDateFrom, ovDateTo, setOvDateTo, ovPieData, ovBarData, openDM, pipelineClients = [], pipelineStatuses = [], pipelineFollowups = [], pipelineSales = [], pipelinePayments = [], pipelineContracts = [], pipelineNotes = [], pipelineHistory = [], softDeletePipelineClient = () => {}, restorePipelineClient = () => {}, hardDeletePipelineClient = () => {}, updatePipelineClient = () => {}, uploadPipelineFile = () => {}, addPipelineClient = () => {}, addPipelinePayment = () => {}, updatePipelinePayment = () => {}, deletePipelinePayment = () => {}, domains = [], showToast = () => {}, settingsPwd = "" }) {
  const [clpOpen, setClpOpen] = useState(false);
  const [clpAddOpen, setClpAddOpen] = useState(false);   // Admin "Add Client" modal
  const [clpAdd, setClpAdd] = useState({ clientName: "", projectName: "", assignedEmailId: "", domainName: "", region: "", employeeId: "", manualEmployeeName: "", notes: "" });
  const [clpAddSaving, setClpAddSaving] = useState(false);
  const [clpPanel, setClpPanel] = useState(null); // inline expandable KPI panel (quick key)
  const [clpSearch, setClpSearch] = useState("");
  const [clpFilter, setClpFilter] = useState({ employee: "", status: "", domain: "" });
  const [clpDetail, setClpDetail] = useState(null);
  const [clpDelete, setClpDelete] = useState(null);
  const [clpShowDeleted, setClpShowDeleted] = useState(false);
  const [clpHardDel, setClpHardDel] = useState(null); // client pending permanent delete
  const [opDetail, setOpDetail] = useState(null);
  const [trendCur, setTrendCur] = useState("");
  // Emails/reminders are from DSR (employees still fill these in).
  const salesSubs = ovFiltered.filter((s) => (s.department || "") === "Sales");
  const freshEmails = sum(salesSubs, "freshEmails");
  const reminderEmails = sum(salesSubs, "reminderEmails");
  const dsrSubmitted = ovFiltered.filter((s) => s.status === "Submitted").length;
  const updates = ovFiltered.filter((s) => s.updatesForTeamLead).length;
  // Operations submissions in the period (used by the Operations Overview + its drill-down modal)
  const opSubsAll = (ovFiltered || []).filter((s) => (s.department || "") === "Operations");
  // Helper for pipeline date filtering.
  const pipeInRange = (d) => { const s = d ? String(d).slice(0, 10) : ""; return !!s && (!ovFrom || s >= ovFrom) && (!ovTo || s <= ovTo); };

  // C1: currency-correct money — read the real pipeline rows and group by
  // currency for the selected period (never sum different currencies together).
  const CUR_SYM = { USD: "$", INR: "₹", AED: "AED ", EUR: "€", GBP: "£", AUD: "A$", SGD: "S$" };
  // Use the SAME period range as the DSR filter (passed from the parent) so the money KPIs
  // honour Today/Week/Month exactly, instead of drifting to the min/max of submission dates.
  const _from = ovFrom || "";
  const _to = ovTo || "";
  const _bounded = !!(_from && _to); // a real period is selected (today/week/month or custom range)
  const _inRange = (d) => !!d && (!_from || d >= _from) && (!_to || d <= _to);
  // F1: only count money for live (non-deleted) clients — deleted clients must
  // not leave orphaned sales/payments inflating the analytics.
  const _liveIds = new Set((pipelineClients || []).filter((c) => !c.isDeleted).map((c) => c.id));
  const groupByCur = (rows, dateKey) => {
    const m = {};
    (rows || []).forEach((x) => { if (_liveIds.has(x.clientId) && _inRange(String(x[dateKey]))) { const c = x.currency || "USD"; m[c] = (m[c] || 0) + (Number(x.amount) || 0); } });
    return m;
  };
  const fmtMoneyLine = (c, v) => `${CUR_SYM[c] || c + " "}${Number(v).toLocaleString()}`;
  const fmtMoneyByCur = (m) => {
    const ents = Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!ents.length) return `${CUR_SYM.USD}0`;
    if (ents.length === 1) return fmtMoneyLine(ents[0][0], ents[0][1]);
    return (<div style={{ display: "flex", flexDirection: "column", gap: 1, fontSize: "0.6em", lineHeight: 1.3 }}>{ents.map(([c, v]) => <span key={c}>{fmtMoneyLine(c, v)}</span>)}</div>);
  };
  // Pipeline v2: Sales = contract SENT amount, Payments = PAID payments.
  // Sales counts the contractAmount the moment a contract is sent to the client.
  const clientAmtByCur = (filterFn, amtField, curField, dateField) => {
    const m = {};
    (pipelineClients || []).forEach((c) => {
      if (c.isDeleted || !filterFn(c)) return;
      const amt = Number(c[amtField]); if (!amt) return;
      const dv = c[dateField] ? String(c[dateField]).slice(0, 10) : (c.updatedAt ? String(c.updatedAt).slice(0, 10) : "");
      if (_bounded) { if (!dv || !_inRange(dv)) return; }
      else if (dv && !_inRange(dv)) return;
      const cur = c[curField] || "USD"; m[cur] = (m[cur] || 0) + amt;
    });
    return m;
  };
  // Pipeline financial KPIs — NO period filter. A contract signed last month is still a sale.
  // The period filter applies to DSR activity (emails, DSR count) but not to pipeline money.
  const salesByCur = (() => {
    const m = {};
    (pipelineClients || []).forEach((c) => {
      if (c.isDeleted || c.contractStatus === "Opted Out") return;
      const isSigned = c.contractStatus === "Signed";
      const isSent = !!c.contractSent;
      if (!isSigned && !isSent) return;
      const amt = isSigned ? (Number(c.signedAmount) || Number(c.contractAmount) || 0) : (Number(c.contractAmount) || 0);
      if (!amt) return;
      const cur = c.contractCurrency || "USD";
      m[cur] = (m[cur] || 0) + amt;
    });
    return m;
  })();
  // Payments = ALL payments ever received from pipeline_payments table (all-time total).
  const payByCur = (() => {
    const m = {};
    (pipelinePayments || []).forEach((pay) => {
      if (!_liveIds.has(pay.clientId) || !(pay.amount > 0)) return;
      const cur = pay.currency || "USD";
      m[cur] = (m[cur] || 0) + pay.amount;
    });
    return m;
  })();
  const contractsSentCount = (pipelineClients || []).filter((c) => !c.isDeleted && !!c.contractSent && c.contractStatus !== "Opted Out").length;
  // Outstanding = total contract value (ALL time, not period-filtered) minus ALL payments received.
  // Period filter intentionally excluded so a contract signed last month still shows outstanding.
  const outstandingByCur = (() => {
    const m = {};
    // Total received per client across all time
    const recvByClient = {};
    (pipelinePayments || []).forEach((pay) => {
      if (_liveIds.has(pay.clientId) && pay.amount > 0)
        recvByClient[pay.clientId] = (recvByClient[pay.clientId] || 0) + pay.amount;
    });
    (pipelineClients || []).forEach((c) => {
      if (c.isDeleted || c.contractStatus === "Opted Out") return;
      const isSigned = c.contractStatus === "Signed";
      const isSent = !!c.contractSent;
      if (!isSigned && !isSent) return;
      const contractVal = Number(c.signedAmount) || Number(c.contractAmount) || 0;
      if (!contractVal) return;
      const cur = c.contractCurrency || "USD";
      const received = recvByClient[c.id] || 0;
      const outstanding = contractVal - received;
      if (outstanding > 0) m[cur] = (m[cur] || 0) + outstanding;
    });
    return m;
  })();

  // Team Messages — employee updates written to the team lead in their DSR
  // (existing data; no backend change). Newest first.
  const todayISO = new Date().toISOString().slice(0, 10);
  const empMap = Object.fromEntries((employees || []).map((e) => [e.id, e]));
  const teamMessages = (ovFiltered || [])
    .filter((s) => s.updatesForTeamLead && String(s.updatesForTeamLead).trim())
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 8)
    .map((s) => {
      const e = empMap[s.empId] || {};
      return {
        id: s.id || `${s.empId}-${s.date}`,
        name: s.empName || e.name || "Employee",
        teamLead: e.team_lead || e.teamLead || "",
        photo: e.photo || "",
        text: String(s.updatesForTeamLead).trim(),
        date: s.date,
        unread: s.date === todayISO,
      };
    });
  const initials = (n) => (n || "?").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const statusMeta = { submitted: { cls: "submitted", label: "Submitted" }, draft: { cls: "draft", label: "Draft" }, none: { cls: "none", label: "Not Submitted" } };

  return (
    <div className="sv-tab">
      <div className="sv-ov-banner">
        <div>
          <h2 className="sv-ov-banner-title">Welcome back, Admin 👋</h2>
          <p className="sv-ov-banner-sub">Here's what's happening today.</p>
        </div>
      </div>

      <div className="sv-flex sv-gap-sm" style={{ flexWrap: "wrap" }}>
        {["today", "week", "month", "custom"].map((p) => (
          <button key={p} className={`sv-period-btn ${ovPeriod === p ? "sv-period-btn--active" : ""}`} onClick={() => setOvPeriod(p)}>
            {p === "today" ? "Today" : p === "week" ? "This Week" : p === "month" ? "This Month" : "Custom"}
          </button>
        ))}
        {ovPeriod === "custom" && (
          <div className="sv-flex sv-gap-sm">
            <input className="sv-input" type="date" value={ovDateFrom} onChange={(e) => setOvDateFrom(e.target.value)} style={{ width: 150 }} />
            <input className="sv-input" type="date" value={ovDateTo} onChange={(e) => setOvDateTo(e.target.value)} style={{ width: 150 }} />
          </div>
        )}
      </div>

      <div className="sv-kpi-grid sv-kpi-grid--4">
        <ClickCard idx={0} label="Fresh Emails" value={freshEmails} icon={<Mail size={20} />} c1="#EAF4FF" c2="#CFE6FF" accent="#2563EB" onClick={() => openDM("emails")} />
        <ClickCard idx={1} label="Reminder Emails" value={reminderEmails} icon={<Bell size={20} />} c1="#F3E8FF" c2="#E3D0FF" accent="#7C3AED" onClick={() => openDM("reminders")} />
        <ClickCard idx={2} label="DSR Submitted" value={dsrSubmitted} icon={<CheckCircle2 size={20} />} c1="#EEF2FF" c2="#DCE7FF" accent="#4F46E5" onClick={() => openDM("dsr")} />
        <ClickCard idx={3} label="Team Lead Updates" value={updates} icon={<Megaphone size={20} />} c1="#ECFEFF" c2="#C9F7FF" accent="#0891B2" onClick={() => openDM("updates")} />
        <ClickCard idx={4} label="Sales (Signed)" value={fmtMoneyByCur(salesByCur)} icon={<TrendingUp size={20} />} c1="#ECFDF5" c2="#C9F7D8" accent="#059669" onClick={() => openDM("sales")} />
        <ClickCard idx={5} label="Contract Orders Sent" value={contractsSentCount} icon={<FileSignature size={20} />} c1="#F5F0FF" c2="#DDCCFF" accent="#6D28D9" onClick={() => openDM("orders")} />
        <ClickCard idx={6} label="Payment Received" value={fmtMoneyByCur(payByCur)} icon={<Wallet size={20} />} c1="#FFF8E6" c2="#FFE49C" accent="#CA8A04" onClick={() => openDM("payments")} />
        <ClickCard idx={7} label="Outstanding" value={fmtMoneyByCur(outstandingByCur)} icon={<AlertTriangle size={20} />} c1="#FEF2F2" c2="#FEE2E2" accent="#DC2626" onClick={() => openDM("sales")} />
      </div>

      {(() => {
        const ALL_ST = [...NURTURE_STATUSES, ...WORKFLOW_STEPS];
        const statusList = ALL_ST.map((name) => ({ name, colour: stageColour(name) }));
        const colourOf = (name) => stageColour(name);
        const needsFU = (c) => { const p = progressOf(c.status); return p >= 0 && p < 3; };
        const live = (pipelineClients || []).filter((c) => !c.isDeleted);
        const t = todayISO;
        const isOver = (c) => needsFU(c) && c.nextFollowUp && c.nextFollowUp < t;
        const isDue = (c) => needsFU(c) && c.nextFollowUp === t;
        const active = live.filter((c) => progressOf(c.status) >= 0 && !isClosed(c.status)).length;
        const overdue = live.filter(isOver).length;
        const dueToday = live.filter(isDue).length;
        const byStatus = {}; live.forEach((c) => { byStatus[c.status] = (byStatus[c.status] || 0) + 1; });
        const segments = statusList.filter((s) => byStatus[s.name]);
        const rank = (c) => (isDue(c) ? 0 : isOver(c) ? 1 : 2);
        const recent = [...live].sort((a, b) => {
          const aPaid = a.paymentStatus === "Paid"; const bPaid = b.paymentStatus === "Paid";
          if (aPaid && !bPaid) return 1; if (!aPaid && bPaid) return -1;   // Paid clients go to the bottom
          if (aPaid && bPaid) return String(b.paymentDate || b.updatedAt || "").localeCompare(String(a.paymentDate || a.updatedAt || ""));
          return String(b.createdAt || b.updatedAt || "").localeCompare(String(a.createdAt || a.updatedAt || ""));  // newest client first
        }).slice(0, 200);
        const empMapAll = Object.fromEntries((employees || []).map((e) => [e.id, e]));
        const empName = (id) => (empMapAll[id] || {}).name || (id ? "—" : "Unassigned");
        const empLabel = (c) => (c.employeeId ? empName(c.employeeId) : (c.manualEmployeeName || "Unassigned"));
        const codeOf = (id) => "SV-" + String(id || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase();
        const hasRec = (cid, arr) => (arr || []).some((x) => x.clientId === cid);
        const lastActivityOf = (cid) => {
          let best = "";
          [pipelineHistory, pipelineFollowups, pipelineSales, pipelinePayments, pipelineContracts, pipelineNotes]
            .forEach((arr) => (arr || []).forEach((x) => { if (x.clientId === cid && String(x.createdAt) > best) best = String(x.createdAt); }));
          return best || null;
        };
        const domainOpts = [...new Set(live.map((c) => c.domainName).filter(Boolean))];
        const q = clpSearch.trim().toLowerCase();
        const matchesQuick = (c) => !clpFilter.quick
          || (clpFilter.quick === "sent" ? !!c.contractSent
            : clpFilter.quick === "signed" ? c.contractStatus === "Signed"
              : clpFilter.quick === "pendingPay" ? (c.contractStatus === "Signed" && c.paymentStatus !== "Paid")
                : clpFilter.quick === "paid" ? c.paymentStatus === "Paid" : true);
        const filtered = live.filter((c) =>
          (!q || `${c.clientName} ${c.projectName} ${c.assignedEmailId} ${c.domainName} ${codeOf(c.id)} ${empName(c.employeeId)}`.toLowerCase().includes(q)) &&
          (!clpFilter.employee || c.employeeId === clpFilter.employee) &&
          (!clpFilter.status || c.status === clpFilter.status) &&
          (!clpFilter.domain || c.domainName === clpFilter.domain) && matchesQuick(c)
        ).sort((a, b) => {
          const aPaid = a.paymentStatus === "Paid"; const bPaid = b.paymentStatus === "Paid";
          if (aPaid && !bPaid) return 1; if (!aPaid && bPaid) return -1;   // Paid clients go to the bottom
          if (aPaid && bPaid) return String(b.paymentDate || b.updatedAt || "").localeCompare(String(a.paymentDate || a.updatedAt || ""));
          return String(b.createdAt || b.updatedAt || "").localeCompare(String(a.createdAt || a.updatedAt || ""));  // newest client first
        });
        const openClp = (quick) => { setClpSearch(""); setClpFilter({ employee: "", status: "", domain: "", quick: quick || "" }); setClpOpen(true); };
        const togglePanel = (k) => { setClpSearch(""); setClpFilter({ employee: "", status: "", domain: "", quick: k }); setClpPanel((p) => (p === k ? null : k)); };
        const dc = clpDetail ? live.find((c) => c.id === clpDetail) : null;
        const Controls = () => (
          <div className="sv-flex sv-gap-2" style={{ flexWrap: "wrap" }}>
            <div className="sv-mailids-search"><SearchIcon size={14} /><input placeholder="Search client / company / email / ID…" value={clpSearch} onChange={(e) => setClpSearch(e.target.value)} /></div>
            <select className="sv-select" value={clpFilter.employee} onChange={(e) => setClpFilter({ ...clpFilter, employee: e.target.value })} style={{ maxWidth: 160 }}><option value="">All employees</option>{[...new Set(live.map((c) => c.employeeId))].map((id) => <option key={id} value={id}>{empName(id)}</option>)}</select>
            <select className="sv-select" value={clpFilter.status} onChange={(e) => setClpFilter({ ...clpFilter, status: e.target.value })} style={{ maxWidth: 160 }}><option value="">All statuses</option>{statusList.map((sx) => <option key={sx.name}>{sx.name}</option>)}</select>
            <select className="sv-select" value={clpFilter.domain} onChange={(e) => setClpFilter({ ...clpFilter, domain: e.target.value })} style={{ maxWidth: 150 }}><option value="">All domains</option>{domainOpts.map((d) => <option key={d}>{d}</option>)}</select>
          </div>
        );
        const RowsTable = () => (
          filtered.length === 0 ? (
            <div className="sv-clp-empty">
              <span className="sv-clp-empty-ic"><Inbox size={26} /></span>
              <p className="sv-clp-empty-t">No leads here</p>
              <p className="sv-clp-empty-s">Nothing matches this view yet — try clearing the filters or pick another KPI card above.</p>
            </div>
          ) : (
            <div className="sv-mailids-scroll">
              <table className="sv-mailids-table" style={{ minWidth: 1240 }}>
                <thead><tr>{["Client", "Project", "Employee", "Contact Person ID", "Contract Status", "Sales (Signed)", "Payment", "Payment Amount"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {filtered.slice(0, 300).map((c) => {
                    const ccol = c.contractStatus === "Signed" ? "#16A34A" : c.contractStatus === "Not Signed" ? "#DC2626" : c.contractStatus === "Contract Sent" ? "#2563EB" : "#94A3B8";
                    const pcol = c.paymentStatus === "Paid" ? "#16A34A" : c.paymentStatus === "Pending" ? "#D97706" : "#94A3B8";
                    const amt = (a, cur) => (a === "" || a == null ? "—" : `${Number(a).toLocaleString()} ${cur || ""}`.trim());
                    return (
                      <tr key={c.id} onClick={() => setClpDetail(c.id)} className={c.paymentStatus === "Paid" ? "sv-clp-paid-row" : ""} style={{ cursor: "pointer" }}>
                        <td className="sv-text-navy sv-font-700" style={{ fontSize: 13 }}>{c.clientName}</td>
                        <td className="sv-text-muted" style={{ fontSize: 12.5 }}>{c.projectName || "—"}</td>
                        <td className="sv-text-muted" style={{ fontSize: 12.5 }}>{empLabel(c)}</td>
                        <td className="sv-text-muted" style={{ fontSize: 12 }}>{c.assignedEmailId || "—"}</td>
                        <td><span className="sv-clp-badge" style={{ background: ccol + "1A", color: ccol }}>{c.contractStatus || "No contract"}</span></td>
                        <td className="sv-font-700" style={{ fontSize: 12.5, whiteSpace: "nowrap", color: c.contractStatus === "Signed" ? "#0D9488" : "#94A3B8" }}>{c.contractStatus === "Signed" ? amt(c.signedAmount, c.contractCurrency) : "—"}</td>
                        <td><span className="sv-clp-badge" style={{ background: pcol + "1A", color: pcol }}>{c.paymentStatus || "—"}</span></td>
                        <td className="sv-font-700" style={{ fontSize: 12.5, whiteSpace: "nowrap", color: c.paymentStatus === "Paid" ? "#15803D" : "#94A3B8" }}>{c.paymentStatus === "Paid" ? amt(c.paymentAmount, c.paymentCurrency) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filtered.length > 300 && <p className="sv-text-muted" style={{ fontSize: 12, padding: "8px 4px", textAlign: "center" }}>Showing first 300 of {filtered.length.toLocaleString()} — refine your search or filters to narrow the list.</p>}
            </div>
          )
        );
        const KPIS = [
          ["", "Total Clients", live.length, "#475569", "#64748B", Layers],
          ["sent", "Contract Sent", live.filter((c) => c.contractSent).length, "#2563EB", "#3B82F6", FileSignature],
          ["signed", "Signed (Sales)", live.filter((c) => c.contractStatus === "Signed").length, "#0D9488", "#14B8A6", TrendingUp],
          ["pendingPay", "Payment Pending", live.filter((c) => c.contractStatus === "Signed" && c.paymentStatus !== "Paid").length, "#D97706", "#F59E0B", FileText],
          ["paid", "Paid", live.filter((c) => c.paymentStatus === "Paid").length, "#059669", "#10B981", Banknote],
        ];
        const panelMeta = KPIS.find((x) => x[0] === clpPanel) || ["", "All Leads", 0, "#475569", "#64748B", Layers];
        const panelLabel = panelMeta[1];
        const PanelIcon = panelMeta[5];
        return (<>
          <div className="sv-card">
            <div className="sv-flex sv-justify-between sv-items-center" style={{ flexWrap: "wrap", gap: 10 }}>
              <div><h3 style={{ margin: 0 }}>Client Pipeline</h3><p className="sv-text-muted" style={{ fontSize: 12.5, margin: "2px 0 0" }}>Track the current status of clients your team is working with.</p></div>
              <div className="sv-flex sv-gap-2" style={{ flexWrap: "wrap" }}>
                {live.length > 0 && <button className="sv-btn sv-btn--sm sv-btn--outline" onClick={() => openClp("")}>View all clients</button>}
                <button className="sv-btn sv-btn--sm sv-btn--primary" onClick={() => { setClpAdd({ clientName: "", projectName: "", assignedEmailId: "", domainName: "", region: "", employeeId: "", manualEmployeeName: "", notes: "" }); setClpAddOpen(true); }}><Plus size={14} /> Add Client</button>
              </div>
            </div>
            {/* Full-colour KPI cards — click to expand an inline panel below */}
            <div className="sv-clp-kpigrid">
              {KPIS.map(([k, l, v, c1, c2, Ic]) => (
                <button key={l} className={`sv-clp-card${clpPanel === k ? " is-open" : ""}`} style={{ "--c1": c1, "--c2": c2 }} onClick={() => togglePanel(k)}>
                  <span className="sv-clp-card-ic"><Ic size={18} /></span>
                  <div className="sv-clp-card-v">{v}</div>
                  <div className="sv-clp-card-l">{l}</div>
                  <span className="sv-clp-card-caret" aria-hidden>{clpPanel === k ? "▲" : "▼"}</span>
                </button>
              ))}
            </div>
            {/* Inline expandable panel — appears in context under the cards */}
            <div className={`sv-clp-panel${clpPanel !== null ? " is-open" : ""}`}>
              {clpPanel !== null && (
                <div className="sv-clp-panel-inner" style={{ "--pc": panelMeta[3], "--pc2": panelMeta[4] }}>
                  <div className="sv-clp-phead">
                    <span className="sv-clp-phead-ic"><PanelIcon size={18} /></span>
                    <div className="sv-clp-phead-txt">
                      <div className="sv-clp-phead-title">{panelLabel}</div>
                      <div className="sv-clp-phead-sub">{filtered.length} {filtered.length === 1 ? "lead" : "leads"}</div>
                    </div>
                    <button className="sv-clp-phead-x" onClick={() => setClpPanel(null)} aria-label="Close"><X size={16} /></button>
                  </div>
                  <div className="sv-clp-fbar"><Controls /></div>
                  <RowsTable />
                </div>
              )}
            </div>

            {live.length === 0 ? (
              <p className="sv-text-muted" style={{ fontSize: 13, marginTop: 12 }}>No clients in the pipeline yet. They appear here as your team adds them, or use Add Client above.</p>
            ) : (
              <>
                <div className="sv-section-label" style={{ marginTop: 16 }}>Recent clients <span className="sv-text-muted" style={{ fontWeight: 500, fontSize: 12 }}>({live.length})</span></div>
                <div className="sv-clp-recent">
                  <table className="sv-clp-rtable sv-clp-rhead">
                    <colgroup><col style={{ width: "18%" }} /><col style={{ width: "28%" }} /><col style={{ width: "16%" }} /><col style={{ width: "18%" }} /><col style={{ width: "12%" }} /><col style={{ width: "8%" }} /></colgroup>
                    <thead><tr>{["Client", "Project", "Domain", "Employee", "Contract", "Payment"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                  </table>
                  <div className="sv-clp-rbody">
                    <table className="sv-clp-rtable">
                      <colgroup><col style={{ width: "18%" }} /><col style={{ width: "28%" }} /><col style={{ width: "16%" }} /><col style={{ width: "18%" }} /><col style={{ width: "12%" }} /><col style={{ width: "8%" }} /></colgroup>
                      <tbody>
                        {recent.map((c) => {
                          const ccol = c.contractStatus === "Signed" ? "#16A34A" : c.contractStatus === "Not Signed" ? "#DC2626" : c.contractStatus === "Contract Sent" ? "#2563EB" : "#94A3B8";
                          const pcol = c.paymentStatus === "Paid" ? "#16A34A" : c.paymentStatus === "Pending" ? "#D97706" : "#94A3B8";
                          return (
                            <tr key={c.id} onClick={() => setClpDetail(c.id)} className={c.paymentStatus === "Paid" ? "sv-clp-paid-row" : ""} style={{ cursor: "pointer" }}>
                              <td className="sv-text-navy sv-font-700" style={{ fontSize: 13 }} title={c.clientName}>{c.clientName}</td>
                              <td className="sv-text-muted" title={c.projectName || ""}>{c.projectName || "—"}</td>
                              <td className="sv-text-muted" title={c.domainName || ""}>{c.domainName || "—"}</td>
                              <td className="sv-text-muted" title={empLabel(c)}>{empLabel(c)}</td>
                              <td><span className="sv-clp-badge" style={{ background: ccol + "1A", color: ccol }}>{c.contractStatus || "No contract"}</span></td>
                              <td><span className="sv-clp-badge" style={{ background: pcol + "1A", color: pcol }}>{c.paymentStatus || "—"}</span></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
            {(pipelineClients || []).filter((c) => !c.isDeleted && c.contractStatus === "Opted Out").length > 0 && (() => {
              const optedOutList = (pipelineClients || []).filter((c) => !c.isDeleted && c.contractStatus === "Opted Out");
              return (
                <div style={{ marginTop: 14, borderTop: "1px solid #F1F5F9", paddingTop: 10 }}>
                  <button className="sv-btn sv-btn--sm sv-btn--ghost" style={{ color: "#BE123C", borderColor: "#FECDD3" }} onClick={() => setClpShowDeleted((v) => v === "optout" ? false : "optout")}>
                    <UserX size={13} /> Opted Out Clients ({optedOutList.length})
                  </button>
                  {clpShowDeleted === "optout" && (
                    <div className="sv-rev-list" style={{ marginTop: 8 }}>
                      {optedOutList.map((c) => (
                        <div key={c.id} className="sv-rev-row">
                          <span className="sv-text-navy sv-font-700" style={{ fontSize: 12.5 }}>{c.clientName}</span>
                          <span className="sv-text-muted" style={{ fontSize: 11.5 }}>{c.lostReason || c.domainName || "—"}</span>
                          <button className="sv-btn sv-btn--sm sv-btn--outline" style={{ marginLeft: "auto" }} onClick={() => setClpDetail(c.id)}>View / Restore</button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
            {(pipelineClients || []).filter((c) => c.isDeleted).length > 0 && (
              <div style={{ marginTop: 14, borderTop: "1px solid #F1F5F9", paddingTop: 10 }}>
                <button className="sv-btn sv-btn--sm sv-btn--ghost" onClick={() => setClpShowDeleted((v) => v === "deleted" ? false : "deleted")}>
                  <Trash2 size={13} /> Recently deleted ({(pipelineClients || []).filter((c) => c.isDeleted).length})
                </button>
                {clpShowDeleted === "deleted" && (
                  <div className="sv-rev-list" style={{ marginTop: 8 }}>
                    {(pipelineClients || []).filter((c) => c.isDeleted).map((c) => (
                      <div key={c.id} className="sv-rev-row">
                        <span className="sv-text-navy sv-font-700" style={{ fontSize: 12.5 }}>{c.clientName}</span>
                        <span className="sv-text-muted" style={{ fontSize: 11.5 }}>{c.projectName || c.domainName || ""}</span>
                        <button className="sv-btn sv-btn--sm sv-btn--outline" style={{ marginLeft: "auto" }} onClick={async () => { await restorePipelineClient(c.id, c.employeeId); }}>Restore</button>
                        <button className="sv-btn sv-btn--sm" style={{ background: "#FEE2E2", color: "#B91C1C", border: "1px solid #FCA5A5" }} onClick={() => setClpHardDel(c)}><Trash2 size={12} /> Delete forever</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            {clpHardDel && (
              <div className="sv-modal-overlay" onClick={() => setClpHardDel(null)}>
                <div className="sv-modal" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
                  <div className="sv-modal-header"><span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>Delete permanently?</span><button className="sv-modal-close" onClick={() => setClpHardDel(null)}>×</button></div>
                  <div style={{ padding: "16px 20px" }}>
                    <p className="sv-text-muted" style={{ fontSize: 13, marginTop: 0 }}><b className="sv-text-navy">{clpHardDel.clientName}</b>{clpHardDel.projectName ? ` — ${clpHardDel.projectName}` : ""} and all its follow-ups, contracts, sales and payments will be erased. This cannot be undone.</p>
                    <div className="sv-flex sv-gap-2" style={{ marginTop: 12 }}>
                      <button className="sv-btn sv-btn--ghost" style={{ flex: 1 }} onClick={() => setClpHardDel(null)}>Cancel</button>
                      <button className="sv-btn" style={{ flex: 1, background: "#DC2626", color: "#fff" }} onClick={async () => { await hardDeletePipelineClient(clpHardDel.id); setClpHardDel(null); }}>Delete forever</button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {clpOpen && (
            <div className="sv-modal-overlay" onClick={() => setClpOpen(false)}>
              <div className="sv-modal" style={{ maxWidth: 920, maxHeight: "90vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
                <div className="sv-modal-header" style={{ flexShrink: 0 }}>
                  <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>All Clients <span className="sv-text-muted" style={{ fontSize: 13, fontWeight: 600 }}>({filtered.length})</span></span>
                  <button className="sv-modal-close" onClick={() => setClpOpen(false)}>×</button>
                </div>
                <div style={{ padding: "12px 20px", flexShrink: 0, borderBottom: "1px solid #F1F5F9" }}>
                  <div className="sv-flex sv-gap-2" style={{ flexWrap: "wrap" }}>
                    <div className="sv-mailids-search"><SearchIcon size={14} /><input placeholder="Search client / company / email / domain…" value={clpSearch} onChange={(e) => setClpSearch(e.target.value)} /></div>
                    <select className="sv-select" value={clpFilter.employee} onChange={(e) => setClpFilter({ ...clpFilter, employee: e.target.value })} style={{ maxWidth: 170 }}><option value="">All employees</option>{[...new Set(live.map((c) => c.employeeId))].map((id) => <option key={id} value={id}>{empName(id)}</option>)}</select>
                    <select className="sv-select" value={clpFilter.status} onChange={(e) => setClpFilter({ ...clpFilter, status: e.target.value })} style={{ maxWidth: 170 }}><option value="">All statuses</option>{statusList.map((sx) => <option key={sx.name}>{sx.name}</option>)}</select>
                    <select className="sv-select" value={clpFilter.domain} onChange={(e) => setClpFilter({ ...clpFilter, domain: e.target.value })} style={{ maxWidth: 160 }}><option value="">All domains</option>{domainOpts.map((d) => <option key={d}>{d}</option>)}</select>
                    {(clpSearch || clpFilter.employee || clpFilter.status || clpFilter.domain) && <button className="sv-btn sv-btn--sm sv-btn--ghost" onClick={() => { setClpSearch(""); setClpFilter({ employee: "", status: "", domain: "" }); }}>Clear</button>}
                  </div>
                </div>
                <div style={{ overflowY: "auto", padding: "10px 20px 18px" }}>
                  {filtered.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 13 }}>No clients match your search / filters.</p> : (
                    <div className="sv-mailids-scroll">
                      <table className="sv-mailids-table" style={{ minWidth: 1120 }}>
                        <thead><tr>{["Client ID", "Client", "Project", "Employee", "Contact Person ID", "Contract Status", "Sales (Signed)", "Payment", "Payment Amount"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                        <tbody>
                          {filtered.map((c) => {
                            const ccol = c.contractStatus === "Signed" ? "#16A34A" : c.contractStatus === "Not Signed" ? "#DC2626" : c.contractStatus === "Contract Sent" ? "#2563EB" : "#94A3B8";
                            const pcol = c.paymentStatus === "Paid" ? "#16A34A" : c.paymentStatus === "Pending" ? "#D97706" : "#94A3B8";
                            const amt = (a, cur) => (a === "" || a == null ? "—" : `${Number(a).toLocaleString()} ${cur || ""}`.trim());
                            return (
                              <tr key={c.id} onClick={() => { setClpDetail(c.id); setClpOpen(false); }} className={c.paymentStatus === "Paid" ? "sv-clp-paid-row" : ""} style={{ cursor: "pointer" }}>
                                <td><span className="sv-clp-code">{codeOf(c.id)}</span></td>
                                <td className="sv-text-navy sv-font-700" style={{ fontSize: 13 }}>{c.clientName}</td>
                                <td className="sv-text-muted" style={{ fontSize: 12.5 }}>{c.projectName || "—"}</td>
                                <td className="sv-text-muted" style={{ fontSize: 12.5 }}>{empLabel(c)}</td>
                                <td className="sv-text-muted" style={{ fontSize: 12 }}>{c.assignedEmailId || "—"}</td>
                                <td><span className="sv-clp-badge" style={{ background: ccol + "1A", color: ccol }}>{c.contractStatus || "No contract"}</span></td>
                                <td className="sv-font-700" style={{ fontSize: 12.5, whiteSpace: "nowrap", color: c.contractStatus === "Signed" ? "#0D9488" : "#94A3B8" }}>{c.contractStatus === "Signed" ? amt(c.signedAmount, c.contractCurrency) : "—"}</td>
                                <td><span className="sv-clp-badge" style={{ background: pcol + "1A", color: pcol }}>{c.paymentStatus || "—"}</span></td>
                                <td className="sv-font-700" style={{ fontSize: 12.5, whiteSpace: "nowrap", color: c.paymentStatus === "Paid" ? "#15803D" : "#94A3B8" }}>{c.paymentStatus === "Paid" ? amt(c.paymentAmount, c.paymentCurrency) : "—"}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {dc && (
            <ClientHub
              client={dc}
              actorId="admin"
              ownerName={empName(dc.employeeId)}
              onClose={() => setClpDetail(null)}
              toast={showToast}
              updatePipelineClient={updatePipelineClient}
              uploadPipelineFile={uploadPipelineFile}
              addPipelinePayment={addPipelinePayment}
              updatePipelinePayment={updatePipelinePayment}
              deletePipelinePayment={deletePipelinePayment}
              settingsPwd={settingsPwd}
              pipelinePayments={pipelinePayments}
              extraFooter={(
                clpDelete === dc.id ? (
                  <div className="sv-flex sv-gap-2 sv-items-center" style={{ flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <span className="sv-text-muted" style={{ fontSize: 12.5 }}>Remove this client and its contract &amp; payment details? You can restore it later from Recently deleted.</span>
                    <button className="sv-btn sv-btn--sm sv-btn--ghost" onClick={() => setClpDelete(null)}>Cancel</button>
                    <button className="sv-btn sv-btn--sm sv-btn--danger" onClick={async () => { await softDeletePipelineClient(dc.id, dc.employeeId); setClpDelete(null); setClpDetail(null); }}><Trash2 size={13} /> Delete Client</button>
                  </div>
                ) : (
                  <button className="sv-btn sv-btn--sm sv-btn--danger" onClick={() => setClpDelete(dc.id)}><Trash2 size={13} /> Delete Client</button>
                )
              )}
            />
          )}

          {clpAddOpen && (
            <div className="sv-modal-overlay" style={{ zIndex: 320 }} onClick={() => setClpAddOpen(false)}>
              <div className="sv-modal" style={{ maxWidth: 520, maxHeight: "90vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
                <div className="sv-modal-header" style={{ flexShrink: 0 }}>
                  <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>Add Client</span>
                  <button className="sv-modal-close" onClick={() => setClpAddOpen(false)}>×</button>
                </div>
                <div style={{ overflowY: "auto", padding: "16px 20px", display: "grid", gap: 12 }}>
                  <label className="sv-pl-field"><span>Client Name <b>*</b></span><input className="sv-input" value={clpAdd.clientName} onChange={(e) => setClpAdd({ ...clpAdd, clientName: e.target.value })} /></label>
                  <label className="sv-pl-field"><span>Project Name</span><input className="sv-input" value={clpAdd.projectName} onChange={(e) => setClpAdd({ ...clpAdd, projectName: e.target.value })} placeholder="e.g. Q3 Feature Campaign" /></label>
                  <label className="sv-pl-field"><span>Contact Person ID</span><input className="sv-input" value={clpAdd.assignedEmailId} onChange={(e) => setClpAdd({ ...clpAdd, assignedEmailId: e.target.value })} placeholder="Assigned mail ID / contact" /></label>
                  <div className="sv-pl-2col">
                    <label className="sv-pl-field"><span>Domain <b>*</b></span><input className="sv-input" list="clp-add-domains" value={clpAdd.domainName} onChange={(e) => setClpAdd({ ...clpAdd, domainName: e.target.value })} placeholder="Type or pick…" /><datalist id="clp-add-domains">{[...new Set([...(domains || []).map((d) => d.name), ...domainOpts])].filter(Boolean).map((d) => <option key={d} value={d} />)}</datalist></label>
                    <label className="sv-pl-field"><span>Region</span><input className="sv-input" value={clpAdd.region} onChange={(e) => setClpAdd({ ...clpAdd, region: e.target.value })} placeholder="e.g. UAE" /></label>
                  </div>
                  <label className="sv-pl-field"><span>Assign Employee <span style={{ color: "#94A3B8", fontWeight: 500 }}>(optional)</span></span>
                    <select className="sv-select" value={clpAdd.employeeId} onChange={(e) => setClpAdd({ ...clpAdd, employeeId: e.target.value })}>
                      <option value="">Unassigned</option>
                      {(employees || []).filter((e) => e.status !== "terminated").map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                    </select>
                  </label>
                  {!clpAdd.employeeId && (
                    <label className="sv-pl-field"><span>Employee Name <span style={{ color: "#94A3B8", fontWeight: 500 }}>(manual, if not in list)</span></span><input className="sv-input" value={clpAdd.manualEmployeeName} onChange={(e) => setClpAdd({ ...clpAdd, manualEmployeeName: e.target.value })} placeholder="Type employee name" /></label>
                  )}
                  <label className="sv-pl-field"><span>Notes</span><textarea className="sv-input" rows={3} value={clpAdd.notes} onChange={(e) => setClpAdd({ ...clpAdd, notes: e.target.value })} placeholder="Any notes about this client…" style={{ resize: "vertical" }} /></label>
                  <p className="sv-text-muted" style={{ fontSize: 11.5, margin: 0 }}>Add the contract and payment details after saving.</p>
                  <button className="sv-btn sv-btn--primary" style={{ marginTop: 4 }} disabled={clpAddSaving} onClick={async () => {
                    if (!clpAdd.clientName.trim()) return showToast("Client Name is required.", "error");
                    if (!clpAdd.domainName.trim()) return showToast("Domain is required.", "error");
                    setClpAddSaving(true);
                    const domainId = ((domains || []).find((d) => d.name === clpAdd.domainName) || {}).id || null;
                    const rec = await addPipelineClient({ clientName: clpAdd.clientName.trim(), projectName: clpAdd.projectName.trim(), assignedEmailId: clpAdd.assignedEmailId.trim(), domainName: clpAdd.domainName.trim(), domainId, region: clpAdd.region.trim(), employeeId: clpAdd.employeeId || null, manualEmployeeName: clpAdd.employeeId ? "" : clpAdd.manualEmployeeName.trim(), notes: clpAdd.notes.trim(), status: "New Lead" });
                    setClpAddSaving(false);
                    if (rec) { setClpAddOpen(false); showToast("Client added to the pipeline.", "success"); }
                  }}>{clpAddSaving ? "Saving…" : "Save Client"}</button>
                </div>
              </div>
            </div>
          )}
        </>);
      })()}

      <div className="sv-card">
        {(() => {
          // Period-aware DSR counts (respect Today / Week / Month / Custom via ovFiltered)
          const dsrSub = ovFiltered.filter((s) => s.status === "Submitted").length;
          const dsrPend = ovFiltered.filter((s) => s.status !== "Submitted").length;
          // Two distinct pools: email activity vs DSR compliance. Percentages are
          // shown relative to each row's own pool (otherwise the huge email counts
          // swamp DSR and it always reads 0%).
          const emailPool = (Number(freshEmails) || 0) + (Number(reminderEmails) || 0) || 1;
          const dsrPool = (Number(dsrSub) || 0) + (Number(dsrPend) || 0) || 1;
          const taskData = [
            { name: "Fresh Emails", value: freshEmails, color: "#2563EB", pool: emailPool },
            { name: "Reminder Emails", value: reminderEmails, color: "#7C3AED", pool: emailPool },
            { name: "DSR Submitted", value: dsrSub, color: "#16A34A", pool: dsrPool },
            { name: "DSR Pending", value: dsrPend, color: "#F59E0B", pool: dsrPool },
          ];
          const taskTotal = taskData.reduce((s, d) => s + (Number(d.value) || 0), 0) || 1;
          const pct = (d) => Math.round(((Number(d.value) || 0) / d.pool) * 100);
          // Currency-aware Sales & Payments trend — built from real pipeline records,
          // grouped by the selected currency so different currencies are never mixed.
          const CUR_SYM = { USD: "$", INR: "₹", AED: "AED ", EUR: "€", GBP: "£", AUD: "A$", SGD: "S$" };
          // Pipeline v2: Sales = SIGNED contracts (signedAmount/signedDate), Payments = PAID
          // (paymentAmount/paymentDate) read from the client record itself — the old
          // pipelineSales/pipelinePayments child tables are deprecated and empty after the migration.
          const liveClientsCur = (pipelineClients || []).filter((c) => !c.isDeleted);
          const curVol = {};
          liveClientsCur.forEach((c) => {
            if (c.contractStatus === "Signed" && Number(c.signedAmount)) { const cu = c.contractCurrency || "USD"; curVol[cu] = (curVol[cu] || 0) + Number(c.signedAmount); }
            if (c.paymentStatus === "Paid" && Number(c.paymentAmount)) { const cu = c.paymentCurrency || "USD"; curVol[cu] = (curVol[cu] || 0) + Number(c.paymentAmount); }
          });
          const curList = Object.keys(curVol).sort((a, b) => (curVol[b] || 0) - (curVol[a] || 0));
          if (!curList.length) curList.push("USD");
          const activeCur = curList.includes(trendCur) ? trendCur : curList[0];
          const curSym = CUR_SYM[activeCur] || (activeCur + " ");
          const trendData = (ovBarData || []).map((row) => ({
            date: row.date,
            sales: liveClientsCur.filter((c) => c.contractStatus === "Signed" && (c.contractCurrency || "USD") === activeCur && String(c.signedDate) === row.date).reduce((a, c) => a + (Number(c.signedAmount) || 0), 0),
            payment: liveClientsCur.filter((c) => c.paymentStatus === "Paid" && (c.paymentCurrency || "USD") === activeCur && String(c.paymentDate) === row.date).reduce((a, c) => a + (Number(c.paymentAmount) || 0), 0),
          }));
          return (
            <>
              <h3>Analytics</h3>
              <div className="sv-grid-2 sv-gap-md" style={{ marginTop: 16 }}>
                <div className="sv-anacard">
                  <div className="sv-anacard-head"><h4>Task Summary</h4><span className="sv-anacard-sub">Today's distribution</span></div>
                  <div className="sv-tasksum">
                    <div className="sv-tasksum-chart">
                      <ResponsiveContainer width="100%" height={196}>
                        <PieChart>
                          <Pie data={taskData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={2} stroke="none">
                            {taskData.map((d, i) => <Cell key={i} fill={d.color} />)}
                          </Pie>
                          <Tooltip {...TT} />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="sv-tasksum-center"><b>{taskTotal.toLocaleString()}</b><span>total</span></div>
                    </div>
                    <div className="sv-tasksum-list">
                      {taskData.map((d) => (
                        <div key={d.name} className="sv-tasksum-row">
                          <span className="sv-tasksum-dot" style={{ background: d.color }} />
                          <span className="sv-tasksum-label">{d.name}</span>
                          <span className="sv-tasksum-count">{Number(d.value).toLocaleString()}</span>
                          <span className="sv-tasksum-pct" style={{ color: d.color }}>{pct(d)}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="sv-anacard">
                  <div className="sv-anacard-head">
                    <h4>Sales &amp; Payments Trend</h4>
                    <div className="sv-flex sv-gap-sm" style={{ flexWrap: "wrap", alignItems: "center" }}>
                      <select className="sv-select sv-select--sm" value={activeCur} onChange={(e) => setTrendCur(e.target.value)} title="Currency">
                        {curList.map((c) => <option key={c} value={c}>{c}{curVol[c] ? ` · ${curSym}${Math.round(curVol[c]).toLocaleString()}` : ""}</option>)}
                      </select>
                      {["today", "week", "month"].map((p) => (
                        <button key={p} className={`sv-period-btn sv-period-btn--sm ${ovPeriod === p ? "sv-period-btn--active" : ""}`} onClick={() => setOvPeriod(p)}>{p === "today" ? "Today" : p === "week" ? "Week" : "Month"}</button>
                      ))}
                    </div>
                  </div>
                  <ResponsiveContainer width="100%" height={220}>
                    <AreaChart data={trendData} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#16A34A" stopOpacity={0.32} /><stop offset="100%" stopColor="#16A34A" stopOpacity={0} /></linearGradient>
                        <linearGradient id="gPay" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#2563EB" stopOpacity={0.30} /><stop offset="100%" stopColor="#2563EB" stopOpacity={0} /></linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#EEF2F7" />
                      <XAxis dataKey="date" tick={TICK} axisLine={false} tickLine={false} />
                      <YAxis tick={TICK} axisLine={false} tickLine={false} width={54} tickFormatter={(v) => `${curSym}${Number(v).toLocaleString()}`} />
                      <Tooltip {...TT} formatter={(v, n) => [`${curSym}${Number(v).toLocaleString()}`, n]} />
                      <Legend {...LEG} />
                      <Area type="monotone" dataKey="sales" name={`Sales (${activeCur})`} stroke="#16A34A" strokeWidth={2.5} fill="url(#gSales)" dot={false} activeDot={{ r: 4 }} />
                      <Area type="monotone" dataKey="payment" name={`Payments (${activeCur})`} stroke="#2563EB" strokeWidth={2.5} fill="url(#gPay)" dot={false} activeDot={{ r: 4 }} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          );
        })()}
      </div>

      <div className="sv-grid-2 sv-gap-md">
        <div className="sv-card">
          <h3>Today's Submission Status</h3>
          <div className="sv-status-grid">
            {empStats.map((e) => {
              const m = statusMeta[e.todayStatus] || statusMeta.none;
              const att = e.todayAttendance;
              const attStyle = att === "Absent" ? { bg: "#FEE2E2", fg: "#B91C1C", label: "On Leave" }
                : att === "Half Day" ? { bg: "#FEF3C7", fg: "#B45309", label: "Half Day" } : null;
              return (
                <div key={e.id} className={`sv-status-pill sv-status-pill--${m.cls}`}>
                  <span className="sv-status-pill-dot" />
                  <span className="sv-status-pill-name">{e.name}</span>
                  {attStyle && <span className="sv-status-att" style={{ background: attStyle.bg, color: attStyle.fg }}>{attStyle.label}</span>}
                  <span className="sv-status-pill-tag">{m.label}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="sv-card">
          <h3>Team Messages</h3>
          <div className="sv-msg-list">
            {teamMessages.length === 0 && (
              <p className="sv-msg-empty">No team messages in this period. 💬</p>
            )}
            {teamMessages.map((msg) => (
              <div key={msg.id} className={`sv-msg-card${msg.unread ? " sv-msg-card--unread" : ""}`}>
                <div className="sv-msg-avatar">
                  {msg.photo ? <img src={msg.photo} alt="" /> : <span>{initials(msg.name)}</span>}
                </div>
                <div className="sv-msg-body">
                  <div className="sv-msg-head">
                    <span className="sv-msg-name">{msg.name}</span>
                    {msg.teamLead && <span className="sv-msg-lead">→ {msg.teamLead}</span>}
                    {msg.unread && <span className="sv-msg-unread-dot" title="Unread" />}
                    <span className="sv-msg-time">{fmtDate(msg.date)}</span>
                  </div>
                  <div className="sv-msg-preview">{msg.text}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── Operations Overview — clickable KPI cards + inline report panel ── */}
      {(() => {
        let webLive = 0, digitalLive = 0, postsDone = 0;
        const plat = { Facebook: 0, Instagram: 0, LinkedIn: 0 };
        let present = 0, half = 0, absent = 0;
        opSubsAll.forEach((s) => {
          const op = s.customFields && s.customFields.__op;
          if (op) {
            (op.magazine || []).forEach((m) => { if (!m.domain) return; if (m.webLive === "Yes") webLive++; if (m.digitalLive === "Yes") digitalLive++; });
            (op.social || []).forEach((x) => {
              if (!x.domain) return;
              if (x.fb === "Yes") { postsDone++; plat.Facebook++; }
              if (x.ig === "Yes") { postsDone++; plat.Instagram++; }
              if (x.li === "Yes") { postsDone++; plat.LinkedIn++; }
            });
          }
          const a = s.attendance; if (a === "Present") present++; else if (a === "Half Day") half++; else if (a === "Absent") absent++;
        });
        const opUpd = opSubsAll.filter((s) => s.updatesForTeamLead && String(s.updatesForTeamLead).trim()).length;
        const stat = (label, value, color) => (
          <div className="sv-op-ov-stat"><span className="sv-op-ov-statv" style={{ color }}>{value}</span><span className="sv-op-ov-statl">{label}</span></div>
        );
        const toggleOp = (key, e) => { e.stopPropagation(); setOpDetail((p) => (p === key ? null : key)); };
        const TITLES = { web: "Website & Digital Live Report", social: "Social Media Report", attendance: "Attendance Report", updates: "Team Lead Updates Report" };
        const sorted = opSubsAll.slice().sort((a, b) => (a.date > b.date ? 1 : -1));
        const attColor = (a) => a === "Present" ? "#16A34A" : a === "Half Day" ? "#CA8A04" : a === "Absent" ? "#DC2626" : "#94A3B8";
        const thS = { padding: "8px 12px", textAlign: "left", fontWeight: 600, color: "#64748B", borderBottom: "1px solid var(--sv-border, #E2E8F0)", fontSize: 12 };
        const tdS = { padding: "7px 12px", fontSize: 12.5 };

        const renderPanel = () => {
          if (!opDetail) return null;

          /* ── WEB ── */
          if (opDetail === "web") {
            const byDate = {};
            sorted.forEach((s) => {
              const op = (s.customFields && s.customFields.__op) || {};
              const d = byDate[s.date] || (byDate[s.date] = { date: s.date, webLive: 0, digitalLive: 0, rows: [] });
              (op.websiteWork || []).filter((w) => w.domain).forEach((w) => d.rows.push({ emp: s.empName, type: "Website", domain: w.domain, detail: w.today || "", pending: w.pending || "" }));
              (op.magazine || []).filter((m) => m.domain).forEach((m) => {
                if (m.webLive === "Yes") { d.webLive++; d.rows.push({ emp: s.empName, type: "Web Live", domain: m.domain, detail: m.webClient || "", pending: "" }); }
                if (m.digitalLive === "Yes") { d.digitalLive++; d.rows.push({ emp: s.empName, type: "Digital Live", domain: m.domain, detail: m.digitalClient || "", pending: "" }); }
              });
            });
            const chartData = Object.values(byDate).map((d) => ({ name: fmtDate(d.date), "Web Live": d.webLive, "Digital Live": d.digitalLive }));
            const allRows = Object.values(byDate).flatMap((d) => d.rows.map((r) => ({ ...r, date: d.date }))).reverse();
            return (<>
              {chartData.length > 1 && <div style={{ marginBottom: 18 }}><div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Daily Trend</div><ResponsiveContainer width="100%" height={170}><BarChart data={chartData} barGap={2}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" /><XAxis dataKey="name" {...TICK} /><YAxis allowDecimals={false} {...TICK} /><Tooltip {...TT} /><Legend {...LEG} /><Bar dataKey="Web Live" fill="#2563EB" radius={[4,4,0,0]} /><Bar dataKey="Digital Live" fill="#0891B2" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div>}
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Detailed Activity ({allRows.length})</div>
              {allRows.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 13 }}>No website/live data in this period.</p> : (
                <div style={{ border: "1px solid var(--sv-border, #E2E8F0)", borderRadius: 8, overflow: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr style={{ background: "var(--sv-bg-subtle, #F8FAFC)" }}><th style={thS}>Date</th><th style={thS}>Employee</th><th style={thS}>Type</th><th style={thS}>Domain</th><th style={thS}>Details</th><th style={{ ...thS, color: "#DC2626" }}>Pending</th></tr></thead>
                    <tbody>{allRows.map((r, i) => (
                      <tr key={i} style={{ borderBottom: i < allRows.length - 1 ? "1px solid var(--sv-border, #F1F5F9)" : "none" }}>
                        <td style={{ ...tdS, color: "#64748B", whiteSpace: "nowrap" }}>{fmtDate(r.date)}</td>
                        <td style={{ ...tdS, fontWeight: 600, color: "var(--sv-navy, #1E293B)" }}>{r.emp}</td>
                        <td style={tdS}><span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, fontWeight: 600, background: r.type === "Website" ? "#EFF6FF" : r.type === "Web Live" ? "#F0FDF4" : "#ECFEFF", color: r.type === "Website" ? "#2563EB" : r.type === "Web Live" ? "#16A34A" : "#0891B2" }}>{r.type}</span></td>
                        <td style={{ ...tdS, fontWeight: 500 }}>{r.domain}</td>
                        <td style={{ ...tdS, color: "var(--sv-text, #334155)", maxWidth: 200, wordBreak: "break-word" }}>{r.detail || "—"}</td>
                        <td style={{ ...tdS, color: r.pending ? "#DC2626" : "#94A3B8" }}>{r.pending || "—"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </>);
          }

          /* ── SOCIAL ── */
          if (opDetail === "social") {
            const byDate = {};
            sorted.forEach((s) => {
              const op = (s.customFields && s.customFields.__op) || {};
              const d = byDate[s.date] || (byDate[s.date] = { date: s.date, fb: 0, ig: 0, li: 0, rows: [] });
              (op.social || []).filter((x) => x.domain).forEach((x) => {
                if (x.fb === "Yes") { d.fb++; d.rows.push({ emp: s.empName, domain: x.domain, platform: "Facebook", desc: x.fbDesc || "" }); }
                if (x.ig === "Yes") { d.ig++; d.rows.push({ emp: s.empName, domain: x.domain, platform: "Instagram", desc: x.igDesc || "" }); }
                if (x.li === "Yes") { d.li++; d.rows.push({ emp: s.empName, domain: x.domain, platform: "LinkedIn", desc: x.liDesc || "" }); }
              });
            });
            const chartData = Object.values(byDate).map((d) => ({ name: fmtDate(d.date), Facebook: d.fb, Instagram: d.ig, LinkedIn: d.li }));
            const allRows = Object.values(byDate).flatMap((d) => d.rows.map((r) => ({ ...r, date: d.date }))).reverse();
            return (<>
              {chartData.length > 1 && <div style={{ marginBottom: 18 }}><div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Daily Posts</div><ResponsiveContainer width="100%" height={170}><BarChart data={chartData} barGap={2}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" /><XAxis dataKey="name" {...TICK} /><YAxis allowDecimals={false} {...TICK} /><Tooltip {...TT} /><Legend {...LEG} /><Bar dataKey="Facebook" fill="#1877F2" radius={[4,4,0,0]} /><Bar dataKey="Instagram" fill="#E4405F" radius={[4,4,0,0]} /><Bar dataKey="LinkedIn" fill="#0A66C2" radius={[4,4,0,0]} /></BarChart></ResponsiveContainer></div>}
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>All Posts ({allRows.length})</div>
              {allRows.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 13 }}>No social media posts in this period.</p> : (
                <div style={{ border: "1px solid var(--sv-border, #E2E8F0)", borderRadius: 8, overflow: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr style={{ background: "var(--sv-bg-subtle, #F8FAFC)" }}><th style={thS}>Date</th><th style={thS}>Employee</th><th style={thS}>Domain</th><th style={thS}>Platform</th><th style={thS}>Description</th></tr></thead>
                    <tbody>{allRows.map((r, i) => (
                      <tr key={i} style={{ borderBottom: i < allRows.length - 1 ? "1px solid var(--sv-border, #F1F5F9)" : "none" }}>
                        <td style={{ ...tdS, color: "#64748B", whiteSpace: "nowrap" }}>{fmtDate(r.date)}</td>
                        <td style={{ ...tdS, fontWeight: 600, color: "var(--sv-navy, #1E293B)" }}>{r.emp}</td>
                        <td style={{ ...tdS, fontWeight: 500 }}>{r.domain}</td>
                        <td style={tdS}><span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, fontWeight: 600, background: r.platform === "Facebook" ? "#EFF6FF" : r.platform === "Instagram" ? "#FFF1F2" : "#EFF6FF", color: r.platform === "Facebook" ? "#1877F2" : r.platform === "Instagram" ? "#E4405F" : "#0A66C2" }}>{r.platform}</span></td>
                        <td style={{ ...tdS, color: "var(--sv-text, #334155)", maxWidth: 240, wordBreak: "break-word" }}>{r.desc || "—"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </>);
          }

          /* ── ATTENDANCE ── */
          if (opDetail === "attendance") {
            const byDate = {};
            sorted.forEach((s) => {
              const d = byDate[s.date] || (byDate[s.date] = { date: s.date, Present: 0, "Half Day": 0, Absent: 0, rows: [] });
              const a = s.attendance || "";
              if (a === "Present") d.Present++; else if (a === "Half Day") d["Half Day"]++; else if (a === "Absent") d.Absent++;
              d.rows.push({ emp: s.empName, attendance: a, hours: s.workingHours || "" });
            });
            const chartData = Object.values(byDate).map((d) => ({ name: fmtDate(d.date), Present: d.Present, "Half Day": d["Half Day"], Absent: d.Absent }));
            const allRows = Object.values(byDate).flatMap((d) => d.rows.map((r) => ({ ...r, date: d.date }))).reverse();
            return (<>
              {chartData.length > 1 && <div style={{ marginBottom: 18 }}><div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Daily Attendance</div><ResponsiveContainer width="100%" height={170}><AreaChart data={chartData}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" /><XAxis dataKey="name" {...TICK} /><YAxis allowDecimals={false} {...TICK} /><Tooltip {...TT} /><Legend {...LEG} /><Area type="monotone" dataKey="Present" stackId="1" fill="#BBF7D0" stroke="#16A34A" /><Area type="monotone" dataKey="Half Day" stackId="1" fill="#FDE68A" stroke="#CA8A04" /><Area type="monotone" dataKey="Absent" stackId="1" fill="#FECACA" stroke="#DC2626" /></AreaChart></ResponsiveContainer></div>}
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>All Records ({allRows.length})</div>
              {allRows.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 13 }}>No attendance data in this period.</p> : (
                <div style={{ border: "1px solid var(--sv-border, #E2E8F0)", borderRadius: 8, overflow: "auto" }}>
                  <table style={{ width: "100%", borderCollapse: "collapse" }}>
                    <thead><tr style={{ background: "var(--sv-bg-subtle, #F8FAFC)" }}><th style={thS}>Date</th><th style={thS}>Employee</th><th style={thS}>Status</th><th style={thS}>Hours</th></tr></thead>
                    <tbody>{allRows.map((r, i) => (
                      <tr key={i} style={{ borderBottom: i < allRows.length - 1 ? "1px solid var(--sv-border, #F1F5F9)" : "none" }}>
                        <td style={{ ...tdS, color: "#64748B", whiteSpace: "nowrap" }}>{fmtDate(r.date)}</td>
                        <td style={{ ...tdS, fontWeight: 600, color: "var(--sv-navy, #1E293B)" }}>{r.emp}</td>
                        <td style={tdS}><span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, padding: "2px 10px", borderRadius: 6, fontWeight: 600, color: attColor(r.attendance), background: `${attColor(r.attendance)}18` }}><span style={{ width: 6, height: 6, borderRadius: "50%", background: attColor(r.attendance) }} />{r.attendance || "—"}</span></td>
                        <td style={{ ...tdS, color: "var(--sv-text, #334155)" }}>{r.hours ? `${r.hours}h` : "—"}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </>);
          }

          /* ── UPDATES ── */
          if (opDetail === "updates") {
            const updRows = opSubsAll.filter((s) => s.updatesForTeamLead && String(s.updatesForTeamLead).trim()).sort((a, b) => (a.date < b.date ? 1 : -1));
            const byEmp = {};
            updRows.forEach((s) => { byEmp[s.empName] = (byEmp[s.empName] || 0) + 1; });
            const empChart = Object.entries(byEmp).map(([name, count]) => ({ name, Updates: count })).sort((a, b) => b.Updates - a.Updates);
            return (<>
              {empChart.length > 1 && <div style={{ marginBottom: 18 }}><div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 6 }}>Updates by Employee</div><ResponsiveContainer width="100%" height={Math.max(100, empChart.length * 34)}><BarChart data={empChart} layout="vertical" barSize={16}><CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" /><XAxis type="number" allowDecimals={false} {...TICK} /><YAxis type="category" dataKey="name" width={110} {...TICK} /><Tooltip {...TT} /><Bar dataKey="Updates" fill="#0891B2" radius={[0,4,4,0]} /></BarChart></ResponsiveContainer></div>}
              <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: "0.5px", marginBottom: 8 }}>All Updates ({updRows.length})</div>
              {updRows.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 13 }}>No team lead updates in this period.</p> : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {updRows.map((s, i) => (
                    <div key={s.id || `${s.empId}-${s.date}-${i}`} style={{ padding: "10px 14px", background: "var(--sv-bg-subtle, #F8FAFC)", borderRadius: 8, borderLeft: "3px solid #0891B2" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                        <span style={{ fontWeight: 700, fontSize: 12.5, color: "var(--sv-navy, #1E293B)" }}>{s.empName}</span>
                        <span style={{ fontSize: 11, color: "#64748B", background: "var(--sv-card-bg, #fff)", padding: "2px 8px", borderRadius: 6 }}>{fmtDate(s.date)}</span>
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--sv-text, #334155)", lineHeight: 1.5 }}>{s.updatesForTeamLead}</div>
                    </div>
                  ))}
                </div>
              )}
            </>);
          }
          return null;
        };

        return (
          <div style={{ marginTop: 20 }}>
            <h3 style={{ display: "flex", alignItems: "center", gap: 8 }}><span style={{ width: 4, height: 18, background: "#2563EB", borderRadius: 3, display: "inline-block" }} />Operations Overview</h3>
            <div className="sv-op-ov-grid">
              {[
                ["web", "Website Work", <Globe2 size={16} />, "#2563EB", <>{stat("Web Live", webLive, "#2563EB")}{stat("Digital Live", digitalLive, "#0891B2")}</>],
                ["social", "Social Media", <Megaphone size={16} />, "#7C3AED", <>{stat("Posts Done", postsDone, "#7C3AED")}<div className="sv-op-ov-sub">FB {plat.Facebook} · IG {plat.Instagram} · IN {plat.LinkedIn}</div></>],
                ["attendance", "Attendance", <CheckCircle2 size={16} />, "#16A34A", <>{stat("Present", present, "#16A34A")}{stat("Half Day", half, "#CA8A04")}{stat("Absent", absent, "#DC2626")}</>],
                ["updates", "Team Lead Updates", <MessageSquare size={16} />, "#0891B2", stat("Updates", opUpd, "#0891B2")],
              ].map(([key, label, icon, color, body]) => (
                <div key={key} className={`sv-op-ov-card sv-op-ov-card--click${opDetail === key ? " is-active" : ""}`} style={{ "--oc": color, outline: opDetail === key ? `2px solid ${color}` : "none" }} onClick={(e) => toggleOp(key, e)}>
                  <div className="sv-op-ov-head">{icon} {label} <span className="sv-op-ov-more">{opDetail === key ? "Close ✕" : "View Report →"}</span></div>
                  <div className="sv-op-ov-stats">{body}</div>
                </div>
              ))}
            </div>

            {/* Inline report panel — expands directly below KPI cards */}
            {opDetail && (
              <div style={{ marginTop: 12, background: "var(--sv-card-bg, #fff)", border: "1px solid var(--sv-border, #E2E8F0)", borderRadius: 12, overflow: "hidden", animation: "svFadeIn .2s ease" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 18px", borderBottom: "1px solid var(--sv-border, #E2E8F0)", background: "var(--sv-bg-subtle, #F8FAFC)" }}>
                  <div>
                    <span style={{ fontWeight: 800, fontSize: 14.5, color: "var(--sv-navy, #1E293B)" }}>{TITLES[opDetail]}</span>
                    <span style={{ marginLeft: 10, fontSize: 11.5, color: "#64748B" }}>{ovFrom && ovTo ? `${fmtDate(ovFrom)} — ${fmtDate(ovTo)}` : "All time"}</span>
                  </div>
                  <button onClick={(e) => { e.stopPropagation(); setOpDetail(null); }} style={{ background: "none", border: "none", cursor: "pointer", padding: "4px 8px", borderRadius: 6, color: "#64748B", fontSize: 18, lineHeight: 1 }} onMouseEnter={(e) => e.currentTarget.style.background = "var(--sv-border, #E2E8F0)"} onMouseLeave={(e) => e.currentTarget.style.background = "none"}>✕</button>
                </div>
                <div style={{ padding: "16px 18px", maxHeight: 480, overflowY: "auto" }}>
                  {renderPanel()}
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────
 * ReportsTab — filterable submissions table + CSV export + view.
 * ──────────────────────────────────────────────────────────────*/
export function ReportsTab({ reportEmpSearch, setReportEmpSearch, reportDept, setReportDept, departments = [], reportDateFrom, setReportDateFrom, reportDateTo, setReportDateTo, rows, onView, onExport, pipelineClients = [], pipelineSales = [], pipelinePayments = [] }) {
  // C1: currency-correct money per row — read the real pipeline rows for that
  // employee + date and group by currency (never sum different currencies).
  const CUR_SYM = { USD: "$", INR: "₹", AED: "AED ", EUR: "€", GBP: "£", AUD: "A$", SGD: "S$" };
  const cliEmp = Object.fromEntries((pipelineClients || []).filter((c) => !c.isDeleted).map((c) => [c.id, c.employeeId]));
  const moneyFor = (src, dateKey, empId, date) => {
    const m = {};
    (src || []).forEach((x) => { if (cliEmp[x.clientId] === empId && String(x[dateKey]) === date) { const c = x.currency || "USD"; m[c] = (m[c] || 0) + (Number(x.amount) || 0); } });
    return m;
  };
  const fmtMoneyByCur = (m, fallback) => {
    const ents = Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (!ents.length) return fallback; // no pipeline rows that day → show the legacy scalar
    const [c, v] = ents[0];
    const head = `${CUR_SYM[c] || c + " "}${Number(v).toLocaleString()}`;
    return ents.length > 1 ? `${head} +${ents.length - 1}` : head;
  };
  return (
    <div className="sv-tab">
      <div className="sv-flex sv-flex--between" style={{ flexWrap: "wrap", gap: 10 }}>
        <h2 className="sv-tab-title">Reports</h2>
        <button className="sv-btn sv-btn--outline" onClick={onExport}><Download size={15} /> Export CSV</button>
      </div>
      <div className="sv-card">
        <div className="sv-flex sv-justify-between sv-items-center" style={{ flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          <div className="sv-flex sv-gap-sm" style={{ flexWrap: "wrap" }}>
            <div className="sv-mailids-search"><SearchIcon size={14} /><input placeholder="Search employee…" value={reportEmpSearch} onChange={(e) => setReportEmpSearch(e.target.value)} /></div>
            <select className="sv-select" value={reportDept} onChange={(e) => setReportDept(e.target.value)} style={{ maxWidth: 180 }}>
              <option value="">All Departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <input className="sv-input" type="date" value={reportDateFrom} onChange={(e) => setReportDateFrom(e.target.value)} style={{ maxWidth: 160 }} />
            <input className="sv-input" type="date" value={reportDateTo} onChange={(e) => setReportDateTo(e.target.value)} style={{ maxWidth: 160 }} />
          </div>
          <span className="sv-text-muted" style={{ fontSize: 12.5, whiteSpace: "nowrap" }}>{rows.length} report{rows.length !== 1 ? "s" : ""}</span>
        </div>
        {rows.length === 0 ? (
          <div className="sv-leave-empty"><FileText size={26} /><span>No reports match your search / filters.</span></div>
        ) : (
          <div className="sv-mailids-scroll">
            <table className="sv-mailids-table" style={{ minWidth: 920 }}>
              <thead>
                <tr>
                  <th>Employee</th><th>Dept</th><th>Attendance</th><th>Date</th><th>Status</th>
                  <th>Emails</th><th>Leads</th><th>Calls</th><th>Sales</th><th>Payments</th><th>Hrs</th><th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="sv-text-navy sv-font-700" style={{ fontSize: 13 }}>{r.empName}</td>
                    <td className="sv-text-muted">{r.department}</td><td className="sv-text-muted">{r.attendance}</td><td className="sv-text-muted" style={{ whiteSpace: "nowrap" }}>{fmtDate(r.date)}</td>
                    <td><span className={`sv-badge sv-badge--${(r.status || "pending").toLowerCase()}`}>{r.status}</span></td>
                    <td>{(Number(r.freshEmails) || 0) + (Number(r.reminderEmails) || 0)}</td>
                    <td>{r.newLeadsInterested}</td><td>{r.callsScheduled}</td>
                    <td className="sv-font-700" style={{ whiteSpace: "nowrap" }}>{fmtMoneyByCur(moneyFor(pipelineSales, "salesDate", r.empId, r.date), fmtCurr(r.salesGenerated))}</td>
                    <td className="sv-font-700" style={{ whiteSpace: "nowrap" }}>{fmtMoneyByCur(moneyFor(pipelinePayments, "paymentDate", r.empId, r.date), fmtCurr(r.paymentReceived))}</td>
                    <td>{r.workingHours}</td>
                    <td><button className="sv-btn sv-btn--sm sv-btn--outline" onClick={() => onView(r)}>View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────
 * LeaderboardTab — Sales & Payments ranking with Week/Month/Year.
 * ──────────────────────────────────────────────────────────────*/
export function LeaderboardTab({ empStats, submissions, lbPeriod, setLbPeriod, pipelineClients = [], pipelinePayments = [] }) {
  const days = { week: 7, month: 30, year: 365 }[lbPeriod] ?? 30;
  const fromDate = new Date(); fromDate.setDate(fromDate.getDate() - days);
  const fromStr = fromDate.toISOString().split("T")[0];

  const toINR = (amt, cur) => { const r = convertToINRSync(amt, cur); return r ? r.inrAmount : (Number(amt) || 0); };
  const live = pipelineClients.filter((c) => !c.isDeleted);
  const liveIds = new Set(live.map((c) => c.id));
  // Build per-employee payments map from pipeline_payments table (multi-payment)
  const clientEmpMap = Object.fromEntries(live.map((c) => [c.id, c.employeeId]));
  const empPayMap = {};
  (pipelinePayments || []).forEach((pay) => {
    if (!liveIds.has(pay.clientId) || !(pay.amount > 0)) return;
    if (pay.paymentDate && String(pay.paymentDate).slice(0, 10) < fromStr) return;
    const empId = clientEmpMap[pay.clientId] || pay.employeeId;
    if (!empId) return;
    empPayMap[empId] = (empPayMap[empId] || 0) + toINR(pay.amount, pay.currency);
  });
  const ranked = empStats.map((e) => {
    let sales = 0;
    live.forEach((c) => {
      if (c.employeeId !== e.id) return;
      if (c.contractStatus === "Signed" && String(c.signedDate || "") >= fromStr)
        sales += toINR(c.signedAmount, c.contractCurrency);
    });
    return { id: e.id, name: e.name, sales, payments: empPayMap[e.id] || 0 };
  }).sort((a, b) => b.sales - a.sales);
  const medals = ["🥇", "🥈", "🥉"];

  return (
    <div className="sv-tab">
      <div className="sv-flex sv-flex--between">
        <h2 className="sv-tab-title">Leaderboard</h2>
        <div className="sv-flex sv-gap-sm">
          {["week", "month", "year"].map((p) => (
            <button key={p} className={`sv-period-btn ${lbPeriod === p ? "sv-period-btn--active" : ""}`} onClick={() => setLbPeriod(p)}>
              {p[0].toUpperCase() + p.slice(1)}
            </button>
          ))}
        </div>
      </div>

      <table className="sv-table">
        <thead><tr><th>Rank</th><th>Employee</th><th>Sales (INR)</th><th>Payments (INR)</th></tr></thead>
        <tbody>
          {ranked.map((e, i) => (
            <tr key={e.id}>
              <td>{medals[i] || `#${i + 1}`}</td><td>{e.name}</td>
              <td>{formatINR(e.sales)}</td><td>{formatINR(e.payments)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 style={{ marginTop: 12 }}>7-Day Submission Tracker</h3>
      <div className="sv-grid-7 sv-gap-xs">
        {empStats.map((e) => {
          const daysArr = Array.from({ length: 7 }, (_, i) => {
            const d = new Date(); d.setDate(d.getDate() - i);
            const ds = d.toISOString().split("T")[0];
            return submissions.some((s) => s.empId === e.id && s.date === ds && s.status === "Submitted");
          });
          return (
            <div key={e.id} className="sv-flex sv-gap-xs sv-flex--center" style={{ justifyContent: "flex-start" }}>
              <span>{e.name}</span>
              {daysArr.reverse().map((ok, i) => <span key={i} className={`sv-dot ${ok ? "sv-dot--green" : "sv-dot--red"}`} />)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────
 * AnalyticsTab — chart cards + full employee summary table.
 * ──────────────────────────────────────────────────────────────*/
export function AnalyticsTab({ empStats, statusPie, chartData, monthlySalary = [] }) {
  const [selMonth, setSelMonth] = useState(null);
  return (
    <div className="sv-tab">
      <h2 className="sv-tab-title">Analytics</h2>
      <div className="sv-grid-2 sv-gap-md">
        <div className="sv-card">
          <h4>Individual Sales Performance</h4>
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={empStats} layout="vertical" barGap={4} barCategoryGap="24%" margin={{ left: 4, right: 12 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" tick={TICK} /><YAxis type="category" dataKey="name" tick={TICK} width={100} />
              <Tooltip {...TT} /><Legend {...LEG} />
              <Bar dataKey="totalSales" name="Sales" fill={GREEN} radius={[0, 5, 5, 0]} />
              <Bar dataKey="totalPayments" name="Payment Received" fill={ORANGE} radius={[0, 5, 5, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="sv-card">
          <h4>Monthly Salary Distribution</h4>
          {monthlySalary.length === 0 ? (
            <p className="sv-text-muted" style={{ fontSize: 13, padding: "40px 0", textAlign: "center" }}>No salary payments recorded yet. Mark salaries as Paid to see monthly totals.</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={monthlySalary}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="label" tick={TICK} /><YAxis tick={TICK} />
                <Tooltip {...TT} formatter={(v, n) => [fmtSalary(v), n]} />
                <Legend {...LEG} />
                <Bar dataKey="empTotal" stackId="sal" name="Employees" fill={GREEN} cursor="pointer" radius={[0, 0, 0, 0]} onClick={(d) => setSelMonth(d && d.monthKey)} />
                <Bar dataKey="freeTotal" stackId="sal" name="Freelancers" fill={AMBER} cursor="pointer" radius={[6, 6, 0, 0]} onClick={(d) => setSelMonth(d && d.monthKey)} />
              </BarChart>
            </ResponsiveContainer>
          )}
          <p className="sv-text-muted" style={{ fontSize: 11, marginTop: 6 }}>Click a bar to see the employee-wise breakdown.</p>
        </div>
        <div className="sv-card">
          <h4>Work Status Breakdown</h4>
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={statusPie} dataKey="value" nameKey="name" innerRadius={54} outerRadius={82} paddingAngle={2}>
                {statusPie.map((d, i) => <Cell key={i} fill={d.color} />)}
              </Pie>
              <Tooltip {...TT} /><Legend {...LEG} />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="sv-card">
          <h4>Multi-Metric Trend</h4>
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={TICK} /><YAxis tick={TICK} />
              <Tooltip {...TT} /><Legend {...LEG} />
              <Line dataKey="emails" name="Emails" stroke={BLUE} /><Line dataKey="leads" name="Leads" stroke={GREEN} />
              <Line dataKey="calls" name="Calls" stroke={ORANGE} /><Line dataKey="fu" name="Follow-ups" stroke={NAVY} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
      {selMonth && (() => {
        const mo = monthlySalary.find((m) => m.monthKey === selMonth);
        if (!mo) return null;
        return (
          <div className="sv-card" style={{ marginTop: 16 }}>
            <div className="sv-flex sv-justify-between sv-items-center" style={{ marginBottom: 10 }}>
              <h4 style={{ margin: 0 }}>{mo.label} Salary Distribution</h4>
              <button onClick={() => setSelMonth(null)} style={{ border: "none", background: "transparent", color: "#64748B", cursor: "pointer", fontWeight: 700, fontSize: 13 }}><X size={14} /> Close</button>
            </div>
            <table className="sv-table">
              <thead><tr><th>Name</th><th>Type</th><th style={{ textAlign: "right" }}>Salary Paid</th></tr></thead>
              <tbody>
                {mo.breakdown.map((r, i) => (
                  <tr key={i}>
                    <td>{r.name}</td>
                    <td><span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, color: r.kind === "Freelancer" ? "#B45309" : "#15803D", background: r.kind === "Freelancer" ? "#FEF3C7" : "#DCFCE7" }}>{r.kind}</span></td>
                    <td style={{ textAlign: "right", fontWeight: 700 }}>{fmtSalary(r.amount)}</td>
                  </tr>
                ))}
                <tr><td style={{ fontWeight: 800 }}>Total</td><td /><td style={{ textAlign: "right", fontWeight: 800, color: GREEN }}>{fmtSalary(mo.total)}</td></tr>
              </tbody>
            </table>
          </div>
        );
      })()}
      <table className="sv-table" style={{ marginTop: 24 }}>
        <thead><tr><th>Employee</th><th>Emails</th><th>Leads</th><th>Calls</th><th>Sales</th><th>Payments</th><th>Follow-ups</th></tr></thead>
        <tbody>
          {empStats.map((e) => (
            <tr key={e.id}><td>{e.name}</td><td>{e.totalEmails}</td><td>{e.totalLeads}</td><td>{e.totalCalls}</td><td>{fmtCurr(e.totalSales)}</td><td>{fmtCurr(e.totalPayments)}</td><td>{e.totalFollowUps}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────
 * DepartmentsTab — add/remove depts, broadcast announcements,
 * per-department breakdown cards.
 * ──────────────────────────────────────────────────────────────*/
export function DepartmentsTab({ departments, employees, submissions, newDept, setNewDept, addDept, removeDept, annText, setAnnText, annDepts, setAnnDepts, publishAnnouncement, announcements, customFields, setCustomFields, onPublishDeptAnnouncement, onDeleteAnnouncement, onAddField, onEditField, onRemoveField, todayStr, editMode = false }) {
  const toggleAnnDept = (d) => setAnnDepts((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]);
  const DEPT_COLORS = ["#3B82F6", "#22C55E", "#8B5CF6", "#F59E0B", "#EC4899", "#14B8A6"];
  const colorFor = (d) => { let h = 0; for (let i = 0; i < d.length; i++) h = (h * 31 + d.charCodeAt(i)) >>> 0; return DEPT_COLORS[h % DEPT_COLORS.length]; };

  // Case-insensitive union of configured departments + departments actually
  // used by employees — so e.g. "Design" (designers) always shows, and any
  // case-variant duplicates ("Sales"/"sales") collapse into one.
  const lc = (x) => (x || "").trim().toLowerCase();
  // Department counts + rosters reflect ACTIVE staff only (terminated employees
  // drop out of live department lists). Their historical records stay elsewhere.
  const activeEmps = employees.filter((e) => e.status !== "terminated");
  const map = new Map();
  departments.forEach((d) => { const k = lc(d); if (d && !map.has(k)) map.set(k, d.trim()); });
  employees.forEach((e) => { const d = (e.department || "").trim(); const k = lc(d); if (d && !map.has(k)) map.set(k, d); });
  const allDepts = [...map.values()];
  const configuredLc = new Set(departments.map(lc));
  const autoDetected = allDepts.filter((d) => !configuredLc.has(lc(d)));
  const countFor = (d) => activeEmps.filter((e) => lc(e.department) === lc(d)).length;

  return (
    <div className="sv-tab">
      <h2 className="sv-tab-title">Departments</h2>

      <div className="sv-card">
        <div className="sv-flex sv-items-center sv-gap-2" style={{ marginBottom: 4 }}>
          <span className="sv-mod-icon"><Building2 size={16} /></span>
          <div>
            <p className="sv-text-navy sv-font-800" style={{ margin: 0, fontSize: 16 }}>Manage Departments</p>
            <p className="sv-text-muted" style={{ margin: 0, fontSize: 12 }}>Add or remove departments used across the workspace</p>
          </div>
        </div>
        <div className="sv-flex sv-gap-sm" style={{ marginTop: 12 }}>
          <input className="sv-input" placeholder="New department name" value={newDept} onChange={(e) => setNewDept(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addDept(); }} />
          <button className="sv-btn sv-btn--primary" onClick={addDept}><Plus size={14} /> Add</button>
        </div>
        <div className="sv-dept-chips">
          {departments.map((d) => (
            <span key={d} className="sv-dept-chip" style={{ "--dc": colorFor(d) }}>
              <span className="sv-dept-chip-dot" />
              {d}
              <span className="sv-dept-chip-count">{countFor(d)}</span>
              <button className="sv-dept-chip-x" title={`Remove ${d}`} onClick={() => removeDept(d)}><X size={12} /></button>
            </span>
          ))}
        </div>
        {autoDetected.length > 0 && (
          <div className="sv-dept-auto">
            <span className="sv-dept-auto-label">On employees but not in your list:</span>
            {autoDetected.map((d) => (
              <button key={d} className="sv-dept-auto-chip" onClick={() => { setNewDept(d); }}>
                {d} <span className="sv-dept-auto-count">{countFor(d)}</span> <Plus size={11} />
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="sv-card">
        <div className="sv-flex sv-items-center sv-gap-2" style={{ marginBottom: 4 }}>
          <span className="sv-mod-icon"><Megaphone size={16} /></span>
          <div>
            <p className="sv-text-navy sv-font-800" style={{ margin: 0, fontSize: 16 }}>Broadcast Announcement</p>
            <p className="sv-text-muted" style={{ margin: 0, fontSize: 12 }}>Send a message to one or more departments</p>
          </div>
        </div>
        <textarea className="sv-textarea" placeholder="Announcement text..." value={annText} onChange={(e) => setAnnText(e.target.value)} style={{ marginTop: 12 }} />
        <div className="sv-flex sv-gap-sm" style={{ marginTop: 10, flexWrap: "wrap" }}>
          {["All", ...allDepts].map((d) => (
            <label key={d} className={`sv-dept-pick${annDepts.includes(d) ? " sv-dept-pick--on" : ""}`}>
              <input type="checkbox" checked={annDepts.includes(d)} onChange={() => toggleAnnDept(d)} /> {d}
            </label>
          ))}
        </div>
        <button className="sv-btn sv-btn--primary" style={{ marginTop: 14 }} onClick={publishAnnouncement}><Megaphone size={14} /> Publish</button>
      </div>

      <div className="sv-dept-grid">
        {allDepts.map((d, i) => {
          const deptEmps = activeEmps.filter((e) => lc(e.department) === lc(d));
          const deptSubsToday = submissions.filter((s) => s.date === todayStr && s.status === "Submitted" && deptEmps.some((e) => e.id === s.empId));
          const deptSubmittedNames = deptSubsToday.map((s) => s.empName);
          const deptPendingNames = deptEmps.filter((e) => !deptSubsToday.some((s) => s.empId === e.id));
          const deptFiltered = submissions.filter((s) => deptEmps.some((e) => e.id === s.empId));
          return (
            <DeptCard
              key={d}
              dept={d}
              accent={colorFor(d)}
              deptEmps={deptEmps}
              deptSubmittedNames={deptSubmittedNames}
              deptPendingNames={deptPendingNames}
              deptFiltered={deptFiltered}
              customFields={customFields}
              onAddField={onAddField}
              onEditField={onEditField}
              onRemoveField={onRemoveField}
              announcements={announcements.filter((a) => a.departments?.includes(d))}
              onPublishAnnouncement={(text) => onPublishDeptAnnouncement(d, text)}
              onDeleteAnnouncement={onDeleteAnnouncement}
            />
          );
        })}
      </div>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────
 * LeaveBoardTab — approve/reject with mandatory remark + history.
 * ──────────────────────────────────────────────────────────────*/
export function LeaveBoardTab({ leaves, employees = [], setLeaveStatus, addLeave, editMode = false, submissions = [], attendanceOverrides = [], saveAttendanceOverride, companyHolidays = [], addCompanyHoliday, deleteCompanyHoliday, departments = [], showToast }) {
  const [remarks, setRemarks] = useState({});
  const [pendingRemark, setPendingRemark] = useState({}); // id -> "Approved"|"Rejected" awaiting confirm
  const [errorId, setErrorId] = useState(null);
  const [confirm, setConfirm] = useState(null); // { leave, status, remark }
  const [adminLeaveOpen, setAdminLeaveOpen] = useState(false);
  const [adminLeaveForm, setAdminLeaveForm] = useState({ empId: "", fromDate: "", toDate: "", leaveType: "", reason: "" });
  const [adminLeaveBusy, setAdminLeaveBusy] = useState(false);
  const [histSearch, setHistSearch] = useState("");
  const [histFilter, setHistFilter] = useState("All");
  const [histPeriod, setHistPeriod] = useState("Month"); // Month | Year
  // Employee attendance overview + detail
  const [calDetail, setCalDetail] = useState(null); // empId whose detail modal is open
  const [calMonth, setCalMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [attEdit, setAttEdit] = useState(null); // { empId, date, status, remark, prevStatus }
  const [attSaving, setAttSaving] = useState(false);
  // Company Holiday state
  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holidayForm, setHolidayForm] = useState({ date: "", name: "", department: "All" });
  const [holidayBusy, setHolidayBusy] = useState(false);
  const [holidayDeptFilter, setHolidayDeptFilter] = useState("All");
  const handleAddHoliday = async () => {
    if (!holidayForm.date || !holidayForm.name.trim()) return;
    setHolidayBusy(true);
    await addCompanyHoliday?.(holidayForm.date, holidayForm.name.trim(), holidayForm.department);
    setHolidayBusy(false);
    setHolidayForm({ date: "", name: "", department: "All" });
    setHolidayOpen(false);
  };
  const filteredHolidays = (companyHolidays || []).filter((h) => holidayDeptFilter === "All" ? true : h.department === "All" || h.department === holidayDeptFilter);
  const overrideMap = Object.fromEntries((attendanceOverrides || []).map((o) => [`${o.empId}|${o.date}`, o]));
  // Self-marked attendance from the DSR (Absent / Half Day) — all departments
  const [attSearch, setAttSearch] = useState("");
  const [attType, setAttType] = useState("All"); // All | Absent | Half Day
  const [attPeriod, setAttPeriod] = useState("Month"); // Month | Year | All

  const empById = Object.fromEntries(employees.map((e) => [e.id, e]));   // full list — for name resolution
  // The Leave Board is a LIVE roster view: terminated/removed employees drop out of the attendance
  // grid, the pending/decided leave lists and the self-marked attendance list. (Their history stays
  // in Former Employees.) empById above still resolves any legacy name.
  const terminatedIds = new Set(employees.filter((e) => e.status === "terminated").map((e) => e.id));
  const activeEmps = employees.filter((e) => e.status !== "terminated");
  const pending = leaves.filter((l) => l.status === "Pending" && !terminatedIds.has(l.empId));
  const decided = leaves.filter((l) => l.status !== "Pending" && !terminatedIds.has(l.empId));
  const approvedCount = decided.filter((l) => l.status === "Approved").length;
  const rejectedCount = decided.filter((l) => l.status === "Rejected").length;

  const days = (from, to) => {
    try { const a = new Date(from + "T00:00:00"); const b = new Date(to + "T00:00:00");
      return Math.max(1, Math.round((b - a) / 86400000) + 1); } catch { return 1; }
  };

  const ask = (l, status) => {
    const remark = (remarks[l.id] || "").trim();
    if (!remark) { setErrorId(l.id); return; }
    setErrorId(null);
    setConfirm({ leave: l, status, remark });
  };
  const applyDecision = () => {
    if (!confirm) return;
    setLeaveStatus(confirm.leave.id, confirm.status, confirm.remark);
    setRemarks((prev) => ({ ...prev, [confirm.leave.id]: "" }));
    setConfirm(null);
  };
  const handleAdminAddLeave = async () => {
    const { empId, fromDate, toDate, reason, leaveType } = adminLeaveForm;
    const emp = employees.find((e) => e.id === empId);
    if (!empId || !fromDate || !toDate || !reason.trim()) { showToast?.("Fill all fields.", "error"); return; }
    if (toDate < fromDate) { showToast?.("To Date cannot be before From Date.", "error"); return; }
    setAdminLeaveBusy(true);
    await addLeave?.(empId, emp?.name || empId, fromDate, toDate, reason, leaveType);
    setAdminLeaveBusy(false);
    setAdminLeaveForm({ empId: "", fromDate: "", toDate: "", leaveType: "", reason: "" });
    setAdminLeaveOpen(false);
    showToast?.("Leave added on behalf of employee.", "success");
  };

  const ATT_STATUSES = ["Present", "Half Day", "Leave", "Absent", "Holiday"];
  const doSaveAtt = async () => {
    if (!saveAttendanceOverride || !attEdit) return;
    setAttSaving(true);
    const ok = await saveAttendanceOverride({ empId: attEdit.empId, date: attEdit.date, status: attEdit.status, remark: attEdit.remark, prevStatus: attEdit.prevStatus, updatedBy: "Admin" });
    setAttSaving(false);
    if (ok) setAttEdit(null);
  };

  const StatCard = ({ icon, label, value, color }) => (
    <div className="sv-leave-stat">
      <span className="sv-leave-stat-ic" style={{ background: `${color}1A`, color }}>{icon}</span>
      <div><div className="sv-leave-stat-v">{value}</div><div className="sv-leave-stat-l">{label}</div></div>
    </div>
  );

  const Person = ({ l, size = 38 }) => {
    const emp = empById[l.empId];
    return (
      <div className="sv-flex sv-items-center sv-gap-2" style={{ minWidth: 0 }}>
        <Avatar emp={emp} name={l.empName} idx={0} size={size} />
        <div style={{ minWidth: 0 }}>
          <div className="sv-text-navy sv-font-700" style={{ fontSize: 13.5 }}>{l.empName}</div>
          <div className="sv-text-muted" style={{ fontSize: 11 }}>{emp?.department || "—"}</div>
        </div>
      </div>
    );
  };

  const DateRange = ({ l }) => {
    const d = days(l.fromDate, l.toDate);
    return (
      <span className="sv-leave-range">
        <CalendarDays size={13} /> {fmtDate(l.fromDate)}{l.toDate !== l.fromDate ? ` → ${fmtDate(l.toDate)}` : ""}
        <span className="sv-leave-days">{d} day{d !== 1 ? "s" : ""}</span>
      </span>
    );
  };

  const nowIso = new Date().toISOString();
  const periodPrefix = histPeriod === "Month" ? nowIso.slice(0, 7) : nowIso.slice(0, 4);
  const histFiltered = decided.filter((l) => {
    if (histFilter !== "All" && l.status !== histFilter) return false;
    if (!String(l.fromDate || "").startsWith(periodPrefix)) return false;
    if (histSearch) { const q = histSearch.toLowerCase();
      return [l.empName, l.reason, l.remark].some((v) => (v || "").toLowerCase().includes(q)); }
    return true;
  });

  return (
    <div className="sv-tab">
      <div className="sv-flex sv-items-center sv-justify-between" style={{ marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
        <h2 className="sv-tab-title" style={{ margin: 0 }}>Leave Board {pending.length > 0 && <span className="sv-badge sv-badge--pending" style={{ marginLeft: 8 }}>{pending.length} pending</span>}</h2>
        <button className="sv-btn sv-btn--primary sv-btn--sm" onClick={() => setAdminLeaveOpen(true)} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <CalendarDays size={14} /> Add Leave for Employee
        </button>
      </div>

      {/* Admin Add Leave Modal */}
      {adminLeaveOpen && (
        <div className="sv-modal-overlay" onClick={() => setAdminLeaveOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10002, padding: 16 }}>
          <div className="sv-modal" style={{ maxWidth: 440, width: "100%", background: "#fff", borderRadius: 16, overflow: "hidden" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: "1px solid #F1F5F9" }}>
              <div>
                <div style={{ fontWeight: 800, color: "#162B55", fontSize: 16 }}>Add Leave on Behalf</div>
                <div style={{ fontSize: 12, color: "#94A3B8" }}>Mark leave for any employee</div>
              </div>
              <button onClick={() => setAdminLeaveOpen(false)} style={{ border: "none", background: "transparent", fontSize: 22, cursor: "pointer", color: "#64748B", lineHeight: 1 }}>×</button>
            </div>
            <div style={{ padding: "16px 20px", display: "grid", gap: 12 }}>
              <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600, color: "#475569" }}>
                Employee
                <select className="sv-select" value={adminLeaveForm.empId} onChange={(e) => setAdminLeaveForm({ ...adminLeaveForm, empId: e.target.value })}>
                  <option value="">-- Select employee --</option>
                  {employees.filter((e) => e.status !== "terminated").sort((a, b) => a.name.localeCompare(b.name)).map((e) => (
                    <option key={e.id} value={e.id}>{e.name} ({e.department || "—"})</option>
                  ))}
                </select>
              </label>
              <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600, color: "#475569" }}>
                Leave Type
                <select className="sv-select" value={adminLeaveForm.leaveType} onChange={(e) => setAdminLeaveForm({ ...adminLeaveForm, leaveType: e.target.value })}>
                  <option value="">-- Select type --</option>
                  <option value="Sick Leave">Sick Leave</option>
                  <option value="Casual Leave">Casual Leave</option>
                  <option value="Annual Leave">Annual Leave</option>
                  <option value="Emergency Leave">Emergency Leave</option>
                </select>
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600, color: "#475569" }}>
                  From Date
                  <input type="date" className="sv-input" value={adminLeaveForm.fromDate} onChange={(e) => setAdminLeaveForm({ ...adminLeaveForm, fromDate: e.target.value })} />
                </label>
                <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600, color: "#475569" }}>
                  To Date
                  <input type="date" className="sv-input" value={adminLeaveForm.toDate} min={adminLeaveForm.fromDate} onChange={(e) => setAdminLeaveForm({ ...adminLeaveForm, toDate: e.target.value })} />
                </label>
              </div>
              <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600, color: "#475569" }}>
                Reason
                <textarea rows={2} className="sv-input" value={adminLeaveForm.reason} onChange={(e) => setAdminLeaveForm({ ...adminLeaveForm, reason: e.target.value })} placeholder="e.g. Medical appointment, family emergency…" style={{ resize: "vertical" }} />
              </label>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
                <button className="sv-btn sv-btn--outline sv-btn--sm" onClick={() => setAdminLeaveOpen(false)}>Cancel</button>
                <button className="sv-btn sv-btn--primary sv-btn--sm" onClick={handleAdminAddLeave} disabled={adminLeaveBusy}>{adminLeaveBusy ? "Adding…" : "Add Leave"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Company Holidays Section ── */}
      <div className="sv-card" style={{ marginBottom: 16, padding: 16, borderRadius: 14, border: "1px solid #EEF2F7" }}>
        <div className="sv-flex sv-items-center sv-justify-between" style={{ marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
          <div className="sv-flex sv-items-center sv-gap-2">
            <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, borderRadius: 10, background: "rgba(109,40,217,.12)", color: "#6D28D9" }}><Palmtree size={16} /></span>
            <div>
              <p className="sv-text-navy sv-font-800" style={{ margin: 0, fontSize: 15 }}>Company Holidays</p>
              <p className="sv-text-muted" style={{ margin: 0, fontSize: 11.5 }}>Applies automatically to all employees</p>
            </div>
          </div>
          <div className="sv-flex sv-items-center" style={{ gap: 8 }}>
            <select className="sv-select" style={{ fontSize: 12, padding: "5px 10px", minWidth: 120 }} value={holidayDeptFilter} onChange={(e) => setHolidayDeptFilter(e.target.value)}>
              <option value="All">All Departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <button className="sv-btn sv-btn--primary sv-btn--sm" onClick={() => setHolidayOpen(true)} style={{ display: "flex", alignItems: "center", gap: 5, whiteSpace: "nowrap" }}>
              <Palmtree size={13} /> Add Holiday
            </button>
          </div>
        </div>
        {filteredHolidays.length === 0 ? (
          <div style={{ textAlign: "center", padding: "16px 0", color: "#94A3B8", fontSize: 13 }}>No holidays added{holidayDeptFilter !== "All" ? ` for ${holidayDeptFilter}` : ""}.</div>
        ) : (
          <div style={{ display: "grid", gap: 6 }}>
            {filteredHolidays.sort((a, b) => a.date.localeCompare(b.date)).map((h) => (
              <div key={h.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 12px", borderRadius: 10, background: "#F5F3FF", border: "1px solid #EDE9FE", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <span style={{ fontWeight: 800, color: "#6D28D9", fontSize: 13, whiteSpace: "nowrap" }}>{new Date(h.date + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span>
                  <span style={{ fontWeight: 600, color: "#1E293B", fontSize: 13 }}>{h.name}</span>
                  {h.department !== "All" && <span style={{ fontSize: 10.5, padding: "2px 7px", borderRadius: 20, background: "#E0E7FF", color: "#4338CA", fontWeight: 700 }}>{h.department}</span>}
                  {h.department === "All" && <span style={{ fontSize: 10.5, padding: "2px 7px", borderRadius: 20, background: "#DCFCE7", color: "#15803D", fontWeight: 700 }}>All</span>}
                </div>
                <button onClick={() => { if (window.confirm(`Remove holiday "${h.name}" on ${h.date}?`)) deleteCompanyHoliday?.(h.id); }} style={{ background: "none", border: "none", cursor: "pointer", color: "#EF4444", fontSize: 16, padding: "2px 6px", borderRadius: 6, lineHeight: 1 }} title="Remove holiday">×</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Add Holiday Modal */}
      {holidayOpen && (
        <div className="sv-modal-overlay" onClick={() => setHolidayOpen(false)} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10002, padding: 16 }}>
          <div className="sv-modal" style={{ maxWidth: 400, width: "100%", background: "#fff", borderRadius: 16, overflow: "hidden" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: "1px solid #F1F5F9" }}>
              <div>
                <div style={{ fontWeight: 800, color: "#162B55", fontSize: 16 }}>Add Company Holiday</div>
                <div style={{ fontSize: 12, color: "#94A3B8" }}>Will apply to selected department(s)</div>
              </div>
              <button onClick={() => setHolidayOpen(false)} style={{ border: "none", background: "transparent", fontSize: 22, cursor: "pointer", color: "#64748B", lineHeight: 1 }}>×</button>
            </div>
            <div style={{ padding: "16px 20px", display: "grid", gap: 12 }}>
              <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600, color: "#475569" }}>
                Holiday Name
                <input type="text" className="sv-input" placeholder="e.g. Republic Day, Diwali…" value={holidayForm.name} onChange={(e) => setHolidayForm({ ...holidayForm, name: e.target.value })} />
              </label>
              <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600, color: "#475569" }}>
                Date
                <input type="date" className="sv-input" value={holidayForm.date} onChange={(e) => setHolidayForm({ ...holidayForm, date: e.target.value })} />
              </label>
              <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600, color: "#475569" }}>
                Department
                <select className="sv-select" value={holidayForm.department} onChange={(e) => setHolidayForm({ ...holidayForm, department: e.target.value })}>
                  <option value="All">All Departments</option>
                  {departments.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </label>
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 4 }}>
                <button className="sv-btn sv-btn--outline sv-btn--sm" onClick={() => setHolidayOpen(false)}>Cancel</button>
                <button className="sv-btn sv-btn--primary sv-btn--sm" onClick={handleAddHoliday} disabled={holidayBusy || !holidayForm.date || !holidayForm.name.trim()}>{holidayBusy ? "Adding…" : "Add Holiday"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

            <div className="sv-leave-stats">
        <StatCard icon={<Clock size={18} />} label="Pending" value={pending.length} color="#F59E0B" />
        <StatCard icon={<Check size={18} />} label="Approved" value={approvedCount} color="#22C55E" />
        <StatCard icon={<XCircle size={18} />} label="Rejected" value={rejectedCount} color="#EF4444" />
        <StatCard icon={<Palmtree size={18} />} label="Total requests" value={leaves.length} color="#3B82F6" />
      </div>

      {/* ── Compact Multi-Employee Attendance Overview ── */}
      {(() => {
        const y = calMonth.getFullYear(), m = calMonth.getMonth();
        const monthLabel = calMonth.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
        const pad = (n) => String(n).padStart(2, "0");
        const keyOf = (day) => `${y}-${pad(m + 1)}-${pad(day)}`;
        const daysInMonth = new Date(y, m + 1, 0).getDate();
        const dowOf = (day) => new Date(y, m, day).getDay();
        const todayKey = new Date().toISOString().slice(0, 10);
        const STc = {
          present: { bg: "#DCFCE7", bd: "#86EFAC", fg: "#15803D", label: "Present" },
          leave: { bg: "#FEE2E2", bd: "#FCA5A5", fg: "#B91C1C", label: "Leave" },
          absent: { bg: "#E2E8F0", bd: "#94A3B8", fg: "#334155", label: "Absent" },
          half: { bg: "#FEF3C7", bd: "#FDE68A", fg: "#B45309", label: "Half Day" },
          holiday: { bg: "#EDE9FE", bd: "#C4B5FD", fg: "#6D28D9", label: "Holiday" },
          weekend: { bg: "#F1F5F9", bd: "#E2E8F0", fg: "#94A3B8", label: "Weekend" },
          none: { bg: "#fff", bd: "#EEF2F7", fg: "#CBD5E1", label: "No data" },
        };
        const ovKey = (s) => ({ "Present": "present", "Present — Full Day": "present", "Present — Half Day": "half", "Half Day": "half", "Leave": "leave", "Absent": "absent", "Holiday": "holiday" }[s] || "present");
        // Precompute approved-leave dates per employee, and DSR submissions by emp+date.
        const leavesByEmp = {};
        (leaves || []).filter((l) => l.status === "Approved").forEach((l) => {
          try { let d = new Date((l.fromDate) + "T00:00:00"); const end = new Date((l.toDate || l.fromDate) + "T00:00:00"); let g = 0;
            while (d <= end && g < 400) { const k = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; (leavesByEmp[l.empId] = leavesByEmp[l.empId] || new Set()).add(k); d.setDate(d.getDate() + 1); g++; } } catch (e) { /* ignore */ }
        });
        const subMap = {};
        (submissions || []).forEach((s) => { subMap[`${s.empId}|${s.date}`] = s; });
        const statusOf = (empId, day) => {
          const key = keyOf(day); const dow = dowOf(day);
          const ov = overrideMap[`${empId}|${key}`];
          if (ov) return ovKey(ov.status); // admin override wins over everything
          // Check company holidays (All or matching department)
          const empDept = empById[empId]?.department || "";
          const isCompanyHoliday = (companyHolidays || []).some((h) => h.date === key && (h.department === "All" || h.department === empDept));
          if (isCompanyHoliday) return "holiday";
          if (leavesByEmp[empId] && leavesByEmp[empId].has(key)) return "leave";
          const s = subMap[`${empId}|${key}`];
          if (s) { if (s.attendance === "Absent") return "absent"; if (s.attendance === "Half Day") return "half"; return "present"; }
          if (dow === 0 || dow === 6) return "weekend";
          return "none";
        };
        let workingDays = 0; for (let d = 1; d <= daysInMonth; d++) { const dw = dowOf(d); if (dw !== 0 && dw !== 6) workingDays++; }
        // Only current (active) staff appear on the Leave Board attendance grid — removed/terminated
        // employees are excluded here (their attendance history remains under Former Employees).
        const monthEmps = activeEmps;
        let totLeave = 0, totAbsent = 0;
        monthEmps.forEach((e) => { for (let d = 1; d <= daysInMonth; d++) { const st = statusOf(e.id, d); if (st === "leave") totLeave++; else if (st === "absent") totAbsent++; } });
        const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
        const NAMEW = 170, COLW = 24, ROWH = 40;
        const totalW = NAMEW + daysInMonth * COLW;
        const initials = (n) => (n || "?").split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();
        const DOW = ["S", "M", "T", "W", "T", "F", "S"];
        const legendItem = (k) => (<span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#475569" }}><span style={{ width: 11, height: 11, borderRadius: 4, background: STc[k].bg, border: `1px solid ${STc[k].bd}` }} />{STc[k].label}</span>);
        const stickyName = { position: "sticky", left: 0, zIndex: 2, background: "#fff" };
        return (
          <div className="sv-card">
            <div className="sv-flex sv-items-center sv-gap-2" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 10 }}>
              <div className="sv-flex sv-items-center sv-gap-2" style={{ minWidth: 0 }}>
                <span className="sv-mod-icon" style={{ background: "rgba(37,99,235,.12)", color: "#2563EB" }}><CalendarDays size={16} /></span>
                <div style={{ minWidth: 0 }}>
                  <p className="sv-text-navy sv-font-800" style={{ margin: 0, fontSize: 16 }}>Attendance</p>
                  <p className="sv-text-muted" style={{ margin: 0, fontSize: 12 }}>{monthEmps.length} employees · {workingDays} working days · {totLeave} leaves{totAbsent ? ` · ${totAbsent} absent` : ""}</p>
                </div>
              </div>
              <div className="sv-flex sv-items-center" style={{ gap: 4, border: "1px solid #E9EEF4", borderRadius: 10, padding: 3 }}>
                <button className="sv-icon-btn" onClick={() => setCalMonth(new Date(y, m - 1, 1))} title="Previous month">‹</button>
                <span style={{ fontWeight: 800, color: "#162B55", fontSize: 13, minWidth: 120, textAlign: "center" }}>{monthLabel}</span>
                <button className="sv-icon-btn" onClick={() => setCalMonth(new Date(y, m + 1, 1))} title="Next month">›</button>
                <button className="sv-btn sv-btn--sm sv-btn--ghost" style={{ marginLeft: 4 }} onClick={() => { const d = new Date(); setCalMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Today</button>
              </div>
            </div>

            {monthEmps.length === 0 ? (
              <div className="sv-leave-empty"><Inbox size={26} /><span>No employees to show.</span></div>
            ) : (
              <div style={{ overflowX: "auto", border: "1px solid #EEF2F7", borderRadius: 12 }}>
                <div style={{ width: totalW, minWidth: "100%" }}>
                  {/* header row: date numbers */}
                  <div style={{ display: "grid", gridTemplateColumns: `${NAMEW}px repeat(${daysInMonth}, ${COLW}px)`, borderBottom: "1px solid #EEF2F7", background: "#F8FAFC" }}>
                    <div style={{ ...stickyName, background: "#F8FAFC", padding: "8px 12px", fontSize: 11, fontWeight: 800, color: "#64748B", textTransform: "uppercase", letterSpacing: .3 }}>Employee</div>
                    {days.map((d) => { const dw = dowOf(d); const wknd = dw === 0 || dw === 6; return (
                      <div key={d} title={new Date(y, m, d).toLocaleDateString("en-IN", { weekday: "long" })} style={{ textAlign: "center", padding: "4px 0", color: wknd ? "#CBD5E1" : "#94A3B8" }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700 }}>{d}</div>
                        <div style={{ fontSize: 8.5, fontWeight: 700 }}>{DOW[dw]}</div>
                      </div>
                    ); })}
                  </div>
                  {/* body: max 5 rows visible, rest scroll */}
                  <div style={{ maxHeight: ROWH * 5, overflowY: "auto" }}>
                    {monthEmps.map((e, ri) => (
                      <div key={e.id} onClick={() => setCalDetail(e.id)} title="Open detailed calendar"
                        style={{ display: "grid", gridTemplateColumns: `${NAMEW}px repeat(${daysInMonth}, ${COLW}px)`, alignItems: "center", cursor: "pointer", borderTop: ri ? "1px solid #F1F5F9" : "none" }}>
                        <div style={{ ...stickyName, display: "flex", alignItems: "center", gap: 8, padding: "5px 12px", height: ROWH, borderRight: "1px solid #EEF2F7" }}>
                          <span style={{ flexShrink: 0 }}><Avatar emp={e} name={e.name} idx={ri} size={26} /></span>
                          <span style={{ minWidth: 0 }}>
                            <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "#162B55", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 108 }}>{e.name}</span>
                            <span style={{ display: "block", fontSize: 10.5, color: "#94A3B8", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 108 }}>{e.department || "—"}</span>
                          </span>
                        </div>
                        {days.map((d) => { const st = statusOf(e.id, d); const c = STc[st]; const wknd = st === "weekend"; const isToday = keyOf(d) === todayKey; const dot = st !== "none" && st !== "weekend";
                          return (
                            <div key={d} title={`${e.name} · ${monthLabel.split(" ")[0]} ${d} · ${c.label}`} style={{ height: ROWH, display: "flex", alignItems: "center", justifyContent: "center", background: wknd ? "#F8FAFC" : (isToday ? "#EFF6FF" : "transparent") }}>
                              <span style={{ width: 13, height: 13, borderRadius: 5, background: dot ? c.bg : "transparent", border: dot ? `1px solid ${c.bd}` : (wknd ? "none" : "1px dashed #E2E8F0") }} />
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
            <div className="sv-flex sv-items-center" style={{ gap: 14, flexWrap: "wrap", marginTop: 10 }}>
              {legendItem("present")}{legendItem("leave")}{legendItem("absent")}{legendItem("half")}{legendItem("holiday")}{legendItem("weekend")}
              {monthEmps.length > 5 && <span style={{ marginLeft: "auto", fontSize: 11.5, color: "#94A3B8" }}>Scroll for all {monthEmps.length} employees · click a row for details</span>}
            </div>

            {/* ── Employee detail modal ── */}
            {calDetail && (() => {
              const emp = empById[calDetail];
              const firstDow = new Date(y, m, 1).getDay();
              const cells = []; for (let i = 0; i < firstDow; i++) cells.push(null); for (let d = 1; d <= daysInMonth; d++) cells.push(d);
              let cP = 0, cL = 0, cA = 0, cH = 0;
              for (let d = 1; d <= daysInMonth; d++) { const st = statusOf(calDetail, d); if (st === "present") cP++; else if (st === "leave") cL++; else if (st === "absent") cA++; else if (st === "half") cH++; }
              return (
                <div className="sv-modal-overlay" onClick={() => setCalDetail(null)} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, padding: 16 }}>
                  <div className="sv-modal" style={{ maxWidth: 560, width: "100%", background: "#fff", borderRadius: 16, overflow: "hidden" }} onClick={(ev) => ev.stopPropagation()}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 18px", borderBottom: "1px solid #F1F5F9" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <Avatar emp={emp} name={emp?.name} idx={0} size={34} />
                        <div><div style={{ fontWeight: 800, color: "#162B55", fontSize: 15 }}>{emp?.name || "Employee"}</div><div style={{ fontSize: 12, color: "#94A3B8" }}>{emp?.department || "—"} · {monthLabel}</div></div>
                      </div>
                      <button onClick={() => setCalDetail(null)} style={{ border: "none", background: "transparent", fontSize: 22, cursor: "pointer", color: "#64748B", lineHeight: 1 }}>×</button>
                    </div>
                    <div style={{ padding: "14px 18px" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 5 }}>
                        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((w) => <div key={w} style={{ textAlign: "center", fontSize: 10.5, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase" }}>{w}</div>)}
                        {cells.map((day, i) => {
                          if (day == null) return <div key={`b${i}`} />;
                          const st = statusOf(calDetail, day); const c = STc[st]; const isToday = keyOf(day) === todayKey; const show = st !== "none" && st !== "weekend";
                          const ov = overrideMap[`${calDetail}|${keyOf(day)}`];
                          return (
                            <div key={day} title={`${c.label} — click to edit`} onClick={() => setAttEdit({ empId: calDetail, date: keyOf(day), status: STc[st].label === "No data" || STc[st].label === "Weekend" ? "Present" : STc[st].label, remark: (ov && ov.remark) || "", prevStatus: c.label })}
                              style={{ minHeight: 46, borderRadius: 9, background: st === "weekend" ? "#F8FAFC" : (show ? c.bg : "#fff"), border: `1px solid ${isToday ? "#2563EB" : (show ? c.bd : "#EEF2F7")}`, padding: "5px 7px", display: "flex", flexDirection: "column", justifyContent: "space-between", cursor: "pointer", position: "relative" }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: show ? c.fg : "#64748B" }}>{day}</span>
                              {show && <span style={{ fontSize: 8.5, fontWeight: 800, color: c.fg, textTransform: "uppercase" }}>{c.label}</span>}
                              {ov && <span title="Admin edited" style={{ position: "absolute", top: 3, right: 4, width: 5, height: 5, borderRadius: "50%", background: "#2563EB" }} />}
                            </div>
                          );
                        })}
                      </div>
                      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 12, fontSize: 12.5, fontWeight: 600, alignItems: "center" }}>
                        <span style={{ color: "#15803D" }}>{cP} Present</span>
                        <span style={{ color: "#B91C1C" }}>{cL} Leave</span>
                        {cH > 0 && <span style={{ color: "#B45309" }}>{cH} Half Day</span>}
                        {cA > 0 && <span style={{ color: "#334155" }}>{cA} Absent</span>}
                        <span style={{ marginLeft: "auto", fontSize: 11, color: "#94A3B8", fontWeight: 500 }}>Click any day to edit</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        );
      })()}

      {pending.length > 0 && (
      <div className="sv-card">
        <div className="sv-flex sv-items-center sv-gap-2" style={{ marginBottom: 4 }}>
          <span className="sv-mod-icon" style={{ background: "rgba(245,158,11,.14)", color: "#D97706" }}><Clock size={16} /></span>
          <div>
            <p className="sv-text-navy sv-font-800" style={{ margin: 0, fontSize: 16 }}>Pending Requests</p>
            <p className="sv-text-muted" style={{ margin: 0, fontSize: 12 }}>Review and decide — a remark is required</p>
          </div>
        </div>

        {(
          <div className="sv-leave-pending-list">
            {pending.map((l) => (
              <div key={l.id} className="sv-leave-req">
                <div className="sv-leave-req-top">
                  <Person l={l} />
                  <span className="sv-badge sv-badge--pending">Pending</span>
                </div>
                <div className="sv-leave-req-meta">
                  <DateRange l={l} />
                  {l.leaveType && <span style={{ fontSize: 11.5, fontWeight: 700, color: "#7C3AED", background: "#F3E8FF", padding: "2px 8px", borderRadius: 12 }}>{l.leaveType}</span>}
                  <span className="sv-leave-reason">{l.reason}</span>
                </div>
                <input className={`sv-input sv-leave-remark${errorId === l.id ? " sv-input--err" : ""}`} placeholder="Add a remark (required)…"
                  value={remarks[l.id] || ""} onChange={(e) => { setRemarks((p) => ({ ...p, [l.id]: e.target.value })); if (errorId === l.id) setErrorId(null); }} />
                {errorId === l.id && <p className="sv-leave-err-msg">Please add a remark before deciding.</p>}
                <div className="sv-flex sv-gap-2" style={{ marginTop: 8 }}>
                  <button className="sv-btn sv-btn--sm sv-btn--success" onClick={() => ask(l, "Approved")}><Check size={13} /> Approve</button>
                  <button className="sv-btn sv-btn--sm sv-btn--danger" onClick={() => ask(l, "Rejected")}><XCircle size={13} /> Reject</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      <div className="sv-card">
        <div className="sv-leave-hist-head">
          <div className="sv-flex sv-items-center sv-gap-2">
            <span className="sv-mod-icon"><CalendarDays size={16} /></span>
            <div>
              <p className="sv-text-navy sv-font-800" style={{ margin: 0, fontSize: 16 }}>History</p>
              <p className="sv-text-muted" style={{ margin: 0, fontSize: 12 }}>{decided.length} decided request{decided.length !== 1 ? "s" : ""}</p>
            </div>
          </div>
          <div className="sv-leave-hist-tools">
            <div className="sv-mailids-search">
              <SearchIcon size={14} />
              <input placeholder="Search name, reason…" value={histSearch} onChange={(e) => setHistSearch(e.target.value)} />
            </div>
            <div className="sv-seg">
              {["Month", "Year"].map((p) => (
                <button key={p} className={`sv-seg-btn${histPeriod === p ? " sv-seg-btn--on" : ""}`} onClick={() => setHistPeriod(p)}>{p}</button>
              ))}
            </div>
            <div className="sv-seg">
              {["All", "Approved", "Rejected"].map((f) => (
                <button key={f} className={`sv-seg-btn${histFilter === f ? " sv-seg-btn--on" : ""}`} onClick={() => setHistFilter(f)}>{f}</button>
              ))}
            </div>
          </div>
        </div>

        {histFiltered.length === 0 ? (
          <div className="sv-leave-empty"><Inbox size={26} /><span>No matching leave records.</span></div>
        ) : (
          <div className="sv-leave-hist-list">
            {histFiltered.map((l) => (
              <div key={l.id} className={`sv-leave-hrow sv-leave-hrow--${l.status.toLowerCase()}`}>
                <Person l={l} size={34} />
                <div className="sv-leave-hrow-mid">
                  <DateRange l={l} />
                  {l.leaveType && <span style={{ fontSize: 11, fontWeight: 700, color: "#7C3AED", background: "#F3E8FF", padding: "2px 7px", borderRadius: 10 }}>{l.leaveType}</span>}
                  <span className="sv-leave-reason">{l.reason}</span>
                  {l.remark && <span className="sv-leave-note">Note: {l.remark}</span>}
                </div>
                <span className={`sv-badge sv-badge--${l.status.toLowerCase()}`}>{l.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Self-Marked Attendance (from DSR) — every department ── */}
      {(() => {
        const attPrefix = attPeriod === "Month" ? nowIso.slice(0, 7) : attPeriod === "Year" ? nowIso.slice(0, 4) : "";
        const attRecords = (submissions || [])
          .filter((s) => !terminatedIds.has(s.empId))   // hide removed/terminated employees
          .filter((s) => s.attendance === "Absent" || s.attendance === "Half Day")
          .filter((s) => attType === "All" || s.attendance === attType)
          .filter((s) => !attPrefix || String(s.date || "").startsWith(attPrefix))
          .filter((s) => { if (!attSearch) return true; const q = attSearch.toLowerCase(); const dep = (empById[s.empId]?.department || ""); return [s.empName, dep].some((v) => (v || "").toLowerCase().includes(q)); })
          .sort((a, b) => (a.date < b.date ? 1 : -1));
        return (
          <div className="sv-card" style={{ marginTop: 16 }}>
            <div className="sv-flex sv-items-center sv-gap-2" style={{ marginBottom: 4 }}>
              <span className="sv-mod-icon" style={{ background: "rgba(220,38,38,.12)", color: "#DC2626" }}><CalendarDays size={16} /></span>
              <div>
                <p className="sv-text-navy sv-font-800" style={{ margin: 0, fontSize: 15.5 }}>Self-Marked Attendance <span className="sv-text-muted" style={{ fontSize: 12, fontWeight: 600 }}>(from Daily Report — all employees)</span></p>
                <p className="sv-text-muted" style={{ margin: 0, fontSize: 12 }}>Everyone who marked themselves Absent or Half Day in their DSR. These are self-reported and need no approval.</p>
              </div>
            </div>
            <div className="sv-flex sv-items-center sv-gap-2" style={{ flexWrap: "wrap", margin: "10px 0 12px" }}>
              <div className="sv-mailids-search"><SearchIcon size={14} /><input placeholder="Search name / department…" value={attSearch} onChange={(e) => setAttSearch(e.target.value)} /></div>
              <div className="sv-seg">{["Month", "Year", "All"].map((p) => <button key={p} className={`sv-seg-btn${attPeriod === p ? " sv-seg-btn--on" : ""}`} onClick={() => setAttPeriod(p)}>{p}</button>)}</div>
              <div className="sv-seg">{["All", "Absent", "Half Day"].map((t) => <button key={t} className={`sv-seg-btn${attType === t ? " sv-seg-btn--on" : ""}`} onClick={() => setAttType(t)}>{t}</button>)}</div>
              <span className="sv-text-muted" style={{ fontSize: 12, marginLeft: "auto" }}>{attRecords.length} record{attRecords.length !== 1 ? "s" : ""}</span>
            </div>
            {attRecords.length === 0 ? (
              <div className="sv-leave-empty"><Inbox size={26} /><span>No self-marked absences for this filter.</span></div>
            ) : (
              <div className="sv-leave-hist-list">
                {attRecords.map((s) => {
                  const emp = empById[s.empId];
                  const isAbs = s.attendance === "Absent";
                  return (
                    <div key={s.id || `${s.empId}-${s.date}`} className="sv-leave-hrow">
                      <div className="sv-flex sv-items-center sv-gap-2" style={{ minWidth: 0 }}>
                        <Avatar emp={emp} name={s.empName} idx={0} size={34} />
                        <div style={{ minWidth: 0 }}>
                          <div className="sv-text-navy sv-font-700" style={{ fontSize: 13.5 }}>{s.empName}</div>
                          <div className="sv-text-muted" style={{ fontSize: 11 }}>{emp?.department || s.department || "—"}</div>
                        </div>
                      </div>
                      <div className="sv-leave-hrow-mid">
                        <span className="sv-leave-range"><CalendarDays size={13} /> {fmtDate(s.date)}</span>
                      </div>
                      <span className="sv-badge" style={{ background: isAbs ? "#FEE2E2" : "#FEF3C7", color: isAbs ? "#B91C1C" : "#B45309" }}>{isAbs ? "On Leave" : "Half Day"}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Admin attendance edit ── */}
      {attEdit && (() => {
        const emp = empById[attEdit.empId]; const existing = overrideMap[`${attEdit.empId}|${attEdit.date}`];
        return (
          <div className="sv-modal-overlay" onClick={() => setAttEdit(null)} style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10001, padding: 16 }}>
            <div className="sv-modal" style={{ maxWidth: 400, width: "100%", background: "#fff", borderRadius: 16, overflow: "hidden" }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 18px", borderBottom: "1px solid #F1F5F9" }}>
                <div><div style={{ fontWeight: 800, color: "#162B55", fontSize: 15 }}>Attendance — {emp?.name || "Employee"}</div><div style={{ fontSize: 12, color: "#94A3B8" }}>{fmtDate(attEdit.date)}</div></div>
                <button onClick={() => setAttEdit(null)} style={{ border: "none", background: "transparent", fontSize: 22, cursor: "pointer", color: "#64748B", lineHeight: 1 }}>×</button>
              </div>
              <div style={{ padding: "16px 18px", display: "grid", gap: 12 }}>
                <label style={lblS}>Status
                  <select className="sv-select" value={attEdit.status} onChange={(e) => setAttEdit({ ...attEdit, status: e.target.value })}>{ATT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
                </label>
                <label style={lblS}>Remark / Reason
                  <textarea className="sv-input" rows={2} value={attEdit.remark} onChange={(e) => setAttEdit({ ...attEdit, remark: e.target.value })} placeholder="e.g. Worked until 1:00 PM · manually corrected by Admin" style={{ resize: "vertical" }} />
                </label>
                <div style={{ fontSize: 11.5, color: "#94A3B8", background: "#F8FAFC", borderRadius: 8, padding: "8px 10px" }}>
                  Previous status: <b style={{ color: "#475569" }}>{attEdit.prevStatus}</b>
                  {existing && <><br />Last edited by {existing.updatedBy || "Admin"} · {existing.updatedAt ? new Date(existing.updatedAt).toLocaleString() : ""}</>}
                </div>
              </div>
              <div className="sv-flex sv-justify-between" style={{ padding: "12px 18px", borderTop: "1px solid #F1F5F9", alignItems: "center" }}>
                <span className="sv-text-muted" style={{ fontSize: 11 }}>Admin override · reflects everywhere</span>
                <div className="sv-flex sv-gap-sm">
                  <button className="sv-btn sv-btn--ghost" onClick={() => setAttEdit(null)}>Cancel</button>
                  <button className="sv-btn sv-btn--primary" onClick={doSaveAtt} disabled={attSaving}>{attSaving ? "Saving…" : "Save Changes"}</button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {confirm && (
        <div className="sv-modal-overlay" onClick={() => setConfirm(null)}>
          <div className="sv-modal sv-confirm" onClick={(e) => e.stopPropagation()}>
            <p className="sv-confirm-msg">{confirm.status === "Approved" ? "Approve" : "Reject"} {confirm.leave.empName}'s leave?</p>
            <p className="sv-confirm-sub">{fmtDate(confirm.leave.fromDate)}{confirm.leave.toDate !== confirm.leave.fromDate ? ` → ${fmtDate(confirm.leave.toDate)}` : ""} · Note: {confirm.remark}</p>
            <div className="sv-confirm-actions">
              <button className="sv-btn sv-btn--outline" onClick={() => setConfirm(null)}>No</button>
              <button className={`sv-btn ${confirm.status === "Approved" ? "sv-btn--success" : "sv-btn--danger-solid"}`} onClick={applyDecision}>Yes, {confirm.status === "Approved" ? "Approve" : "Reject"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────
 * SettingsTab — employee management (incl. email), two-step admin
 * password, messaging, targets, branding, website list.
 * ──────────────────────────────────────────────────────────────*/
export function SettingsTab({ employees, setEmployees, submissions = [], departments = [], freelancers = [], teamMeta = {}, onUpdateEmp, onDeleteEmp, onResetPwd, onTerminateEmp, onReactivateEmp, newEmp, setNewEmp, addEmployeeQuick, newEmpEmail, setNewEmpEmail, newEmpPwd, setNewEmpPwd, adminPwd, setAdminPwd, msgEmpId, setMsgEmpId, msgText, setMsgText, sendMessage, messages, deleteMessage, targets, setTargets, logo, onLogoChange, onLogoRemove, websites, newWebsite, setNewWebsite, addWebsite, removeWebsite, domains = [], addDomain, updateDomain, deleteDomain, pushNotification, showToast, editMode = false, setEditMode, settingsPwd = "Settings@123", setSettingsPwd, greetingMessage = "", saveGreetingMessage }) {
  // Live roster vs. former staff. The `employees` prop is the FULL list; the
  // active roster / KPI counts use only active staff, and terminated employees
  // move to the Former Employees section (their data is preserved).
  const activeEmps = employees.filter((e) => e.status !== "terminated");
  const formerEmps = employees.filter((e) => e.status === "terminated");
  const [addEmpOpen, setAddEmpOpen] = useState(false);
  const [viewingEmp, setViewingEmp] = useState(null);
  const [newDomain, setNewDomain] = useState("");
  const [editDomainId, setEditDomainId] = useState(null);
  const [editDomainVal, setEditDomainVal] = useState("");
  const [curPwd, setCurPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockPwd, setUnlockPwd] = useState("");
  const [tDraft, setTDraft] = useState(() => ({ ...(targets || {}) }));
  const [greetDraft, setGreetDraft] = useState(greetingMessage || "");
  const [activeSection, setActiveSection] = useState("team");

  const doInlineUnlock = () => {
    if (unlockPwd === settingsPwd) { setEditMode && setEditMode(true); setUnlockOpen(false); setUnlockPwd(""); showToast("Settings unlocked.", "success"); }
    else showToast("Incorrect Settings Password.", "error");
  };
  const lockHint = () => (editMode ? null : (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, padding: "7px 12px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8 }}>
      <ShieldCheck size={13} style={{ color: "#94A3B8", flexShrink: 0 }} />
      <span style={{ fontSize: 12, color: "#64748B", flex: 1 }}>Protected — unlock to edit this section</span>
      {unlockOpen ? (
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <input type="password" className="sv-input" autoFocus placeholder="Settings password"
            style={{ width: 180, height: 30, fontSize: 12 }} value={unlockPwd}
            onChange={(e) => setUnlockPwd(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") doInlineUnlock(); if (e.key === "Escape") { setUnlockOpen(false); setUnlockPwd(""); } }} />
          <button className="sv-btn sv-btn--primary sv-btn--sm" onClick={doInlineUnlock} disabled={!unlockPwd}>Unlock</button>
          <button className="sv-btn sv-btn--outline sv-btn--sm" onClick={() => { setUnlockOpen(false); setUnlockPwd(""); }} style={{ padding: "5px 8px" }}>✕</button>
        </div>
      ) : (
        <button className="sv-btn sv-btn--outline sv-btn--sm" onClick={() => setUnlockOpen(true)} style={{ fontSize: 11.5, whiteSpace: "nowrap" }}>Unlock</button>
      )}
    </div>
  ));

  const onLogoFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => onLogoChange(reader.result);
    reader.readAsDataURL(file);
  };

  const changeAdminPwd = async () => {
    let okCur = false;
    try { const { data } = await supabase.rpc("admin_login", { p_password: curPwd }); okCur = data === true; } catch (e) { /* ignore */ }
    if (!okCur) { showToast("Current password is incorrect.", "error"); return; }
    if (!newPwd || newPwd.length < 4) { showToast("New password must be at least 4 characters.", "error"); return; }
    if (newPwd !== confirmPwd) { showToast("New passwords do not match.", "error"); return; }
    setAdminPwd(newPwd);
    setCurPwd(""); setNewPwd(""); setConfirmPwd("");
    showToast("Admin password updated.", "success");
  };

  const deptCount = new Set(activeEmps.map((e) => (e.department || "").trim().toLowerCase()).filter(Boolean)).size || departments.length;
  const managerCount = new Set(activeEmps.map((e) => e.teamLead).filter(Boolean)).size;
  const designerCount = activeEmps.filter((e) => (e.department || "").toLowerCase() === "design").length;
  const stats = [
    { icon: <Users size={16} />, label: "Employees", value: activeEmps.length, color: "#3B82F6" },
    { icon: <Building2 size={16} />, label: "Departments", value: deptCount, color: "#8B5CF6" },
    { icon: <UserCog size={16} />, label: "Managers", value: managerCount, color: "#0EA5E9" },
    { icon: <Palette size={16} />, label: "Designers", value: designerCount, color: "#EC4899" },
    { icon: <BriefcaseIcon size={16} />, label: "Freelancers", value: (freelancers || []).length, color: "#F59E0B" },
    { icon: <Globe2 size={16} />, label: "Domains", value: (domains || []).length, color: "#22C55E" },
  ];
  const SETTINGS_NAV = [
    { id: "team", icon: <Users size={18} />, label: "Team", desc: "Manage employees and profiles", cls: "sv-nav-team" },
    { id: "former", icon: <UserX size={18} />, label: "Former Staff", desc: "Terminated employees archive", cls: "sv-nav-former" },
    { id: "security", icon: <ShieldCheck size={18} />, label: "Security", desc: "Admin password management", cls: "sv-nav-security" },
    { id: "branding", icon: <ImageIcon size={18} />, label: "Branding", desc: "Company logo and identity", cls: "sv-nav-branding" },
    { id: "greeting", icon: <Megaphone size={18} />, label: "Greeting", desc: "Employee welcome message", cls: "sv-nav-greeting" },
    { id: "targets", icon: <Target size={18} />, label: "Targets", desc: "Daily performance goals", cls: "sv-nav-targets" },
    { id: "messages", icon: <MessageSquare size={18} />, label: "Messages", desc: "Direct employee messaging", cls: "sv-nav-messages" },
    { id: "domains", icon: <Globe2 size={18} />, label: "Domains", desc: "Pipeline domain management", cls: "sv-nav-domains" },
  ];
  const SecHead = ({ icon, color = "#2563EB", bg, title, desc }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14, paddingBottom: 12, borderBottom: "1px solid #F1F5F9" }}>
      <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 34, height: 34, borderRadius: 9, background: bg || `${color}18`, color, flexShrink: 0 }}>{icon}</span>
      <div>
        <p style={{ margin: 0, fontSize: 13.5, fontWeight: 700, color: "#0F172A", lineHeight: 1.25 }}>{title}</p>
        <p style={{ margin: "2px 0 0", fontSize: 11.5, color: "#64748B", lineHeight: 1.4 }}>{desc}</p>
      </div>
    </div>
  );

  return (
    <>
    <div className="sv-tab sv-settings-saas">
      {/* ── Top bar ── */}
      <div className="sv-settings-topbar">
        <div>
          <h2 className="sv-tab-title" style={{ margin: 0 }}>Settings</h2>
          <p style={{ margin: "3px 0 0", fontSize: 13, color: "#64748B" }}>Workspace configuration and team management</p>
        </div>
        <SettingsLockBar editMode={editMode} setEditMode={setEditMode} settingsPwd={settingsPwd} setSettingsPwd={setSettingsPwd} showToast={showToast} />
      </div>

      {/* ── Stats strip ── */}
      <div className="sv-settings-stats-strip">
        {stats.map((s) => (
          <div key={s.label} className="sv-settings-stat-chip">
            <span className="sv-settings-stat-dot" style={{ background: s.color }}></span>
            <span className="sv-settings-stat-value">{s.value}</span>
            <span className="sv-settings-stat-label">{s.label}</span>
          </div>
        ))}
      </div>

      {/* ── Sidebar + Content ── */}
      <div className="sv-settings-layout">
        <aside className="sv-settings-sidebar">
          <div className="sv-settings-sidebar-title">Configuration</div>
          {SETTINGS_NAV.map((item) => (
            <button key={item.id} className={`sv-settings-nav-btn ${item.cls}${activeSection === item.id ? " active" : ""}`} onClick={() => setActiveSection(item.id)}>
              <span className="sv-settings-nav-icon">{item.icon}</span>
              <span className="sv-settings-nav-text">
                <span className="sv-settings-nav-label">{item.label}</span>
                <span className="sv-settings-nav-desc">{item.desc}</span>
              </span>
            </button>
          ))}
        </aside>

        <div className="sv-settings-panel">
          {/* ── Team ── */}
          {activeSection === "team" && (
            <div className="sv-settings-section">
              <SecHead icon={<Users size={16} />} title="Employee Management" desc="Add employees and manage their profiles" />
              <div style={{ marginBottom: 14 }}>
                <button className="sv-btn sv-btn--primary" onClick={() => setAddEmpOpen(true)} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, padding: "9px 18px" }}>
                  <UserPlus size={15} /> Add Employee
                </button>
              </div>
              <EmployeeListCompact employees={activeEmps} onUpdateEmp={onUpdateEmp} onTerminate={onTerminateEmp} onResetPwd={onResetPwd} departments={departments} onViewProfile={setViewingEmp} />
            </div>
          )}

          {/* ── Former Staff ── */}
          {activeSection === "former" && (
            <div className="sv-settings-section">
              <FormerEmployeesCard formerEmps={formerEmps} submissions={submissions} onReactivate={onReactivateEmp} onDeleteEmp={onDeleteEmp} showToast={showToast} />
            </div>
          )}

          {/* ── Security ── */}
          {activeSection === "security" && (
            <div className="sv-settings-section">
              <SecHead icon={<ShieldCheck size={16} />} color="#16A34A" bg="#16A34A18" title="Admin Security" desc="Change the admin account password" />
              {lockHint()}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10, maxWidth: 420 }}>
                {[
                  { label: "Current Password", val: curPwd, set: setCurPwd },
                  { label: "New Password", val: newPwd, set: setNewPwd },
                  { label: "Confirm New Password", val: confirmPwd, set: setConfirmPwd },
                ].map(({ label, val, set }) => (
                  <label key={label} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: "#475569" }}>{label}</span>
                    <input className="sv-input" type="password" value={val} onChange={(e) => set(e.target.value)} disabled={!editMode} />
                  </label>
                ))}
              </div>
              <button className="sv-btn sv-btn--primary" style={{ marginTop: 14 }} onClick={changeAdminPwd} disabled={!editMode}>Update Password</button>
            </div>
          )}

          {/* ── Branding ── */}
          {activeSection === "branding" && (
            <div className="sv-settings-section">
              <SecHead icon={<ImageIcon size={16} />} color="#EA580C" bg="#EA580C18" title="Company Branding" desc="Logo displayed across the dashboard" />
              {lockHint()}
              <div style={{ display: "flex", gap: 20, alignItems: "center", marginTop: 12 }}>
                <div style={{ width: 96, height: 96, borderRadius: 14, border: "1.5px dashed #CBD5E1", display: "flex", alignItems: "center", justifyContent: "center", background: "#F8FAFC", overflow: "hidden", flexShrink: 0 }}>
                  {logo
                    ? <img src={logo} alt="Logo" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
                    : <span style={{ fontSize: 24, fontWeight: 800, color: "#CBD5E1", letterSpacing: -1 }}>SV</span>}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <label style={{ cursor: editMode ? "pointer" : "not-allowed", opacity: editMode ? 1 : 0.55, display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: 8, background: "#EFF6FF", color: "#2563EB", fontSize: 12.5, fontWeight: 600, border: "1px solid #BFDBFE" }}>
                    <ImageIcon size={13} /> Upload Logo
                    <input type="file" accept="image/*" disabled={!editMode} style={{ display: "none" }} onChange={(e) => e.target.files[0] && onLogoFile(e.target.files[0])} />
                  </label>
                  {logo && <button className="sv-btn sv-btn--sm sv-btn--outline" style={{ color: "#DC2626", borderColor: "#FCA5A5", fontSize: 12 }} onClick={onLogoRemove} disabled={!editMode}>Remove</button>}
                  <p style={{ margin: 0, fontSize: 11, color: "#94A3B8", lineHeight: 1.5 }}>PNG, JPG or SVG<br />Recommended 200×60 px</p>
                </div>
              </div>
            </div>
          )}

          {/* ── Greeting ── */}
          {activeSection === "greeting" && (
            <div className="sv-settings-section">
              <SecHead icon={<Megaphone size={16} />} color="#7C3AED" bg="#7C3AED18" title="Employee Greeting Message" desc="Custom message shown on the employee welcome card" />
              {lockHint()}
              <div style={{ marginTop: 10, maxWidth: 540 }}>
                <textarea value={greetDraft} onChange={(e) => setGreetDraft(e.target.value)} disabled={!editMode}
                  placeholder="Let's keep up the great work. Please submit your daily report."
                  rows={3}
                  style={{ width: "100%", padding: "10px 12px", borderRadius: 8, border: "1.5px solid #E2E8F0", fontSize: 13.5, fontFamily: "inherit", resize: "vertical", background: editMode ? "#fff" : "#F8FAFC", color: "#1E293B", lineHeight: 1.5 }}
                />
                <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="sv-btn sv-btn--sm sv-btn--primary" disabled={!editMode || greetDraft === greetingMessage} onClick={() => { saveGreetingMessage(greetDraft); showToast("Greeting message updated!", "success"); }}>Save</button>
                  {greetDraft && <button className="sv-btn sv-btn--sm sv-btn--outline" disabled={!editMode} onClick={() => { setGreetDraft(""); saveGreetingMessage(""); showToast("Greeting reset to default.", "info"); }} style={{ fontSize: 12 }}>Reset to default</button>}
                  <span style={{ fontSize: 11, color: "#94A3B8", marginLeft: "auto" }}>Leave blank for default</span>
                </div>
              </div>
            </div>
          )}

          {/* ── Targets ── */}
          {activeSection === "targets" && (
            <div className="sv-settings-section">
              <SecHead icon={<Target size={16} />} color="#0EA5E9" bg="#0EA5E918" title="Daily Performance Targets" desc="Daily goals employees are measured against" />
              {lockHint()}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px 16px", marginTop: 10, maxWidth: 480 }}>
                {[
                  { key: "emailsSent", label: "Emails Sent" },
                  { key: "newLeads", label: "New Leads" },
                  { key: "callsMade", label: "Calls Made" },
                  { key: "salesGenerated", label: "Sales (₹)" },
                  { key: "followUps", label: "Follow-Ups" },
                  { key: "meetings", label: "Meetings" },
                ].map(({ key, label }) => (
                  <label key={key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B", letterSpacing: ".03em" }}>{label}</span>
                    <input className="sv-input" type="number" min="0" disabled={!editMode}
                      value={tDraft[key] ?? targets?.[key] ?? ""}
                      onChange={(e) => setTDraft((d) => ({ ...d, [key]: Number(e.target.value) || 0 }))} />
                  </label>
                ))}
              </div>
              <button className="sv-btn sv-btn--primary" style={{ marginTop: 14 }} disabled={!editMode}
                onClick={() => { if (setTargets) { setTargets(tDraft); showToast("Targets saved.", "success"); } }}>Save Targets</button>
            </div>
          )}

          {/* ── Messages ── */}
          {activeSection === "messages" && (
            <div className="sv-settings-section">
              <SecHead icon={<MessageSquare size={16} />} color="#7C3AED" bg="#7C3AED18" title="Message an Employee" desc="Send a direct message to any team member" />
              <div style={{ maxWidth: 480 }}>
                <select className="sv-select" value={msgEmpId} onChange={(e) => setMsgEmpId(e.target.value)}>
                  <option value="">Select employee…</option>
                  {activeEmps.map((e) => <option key={e.id} value={e.id}>{empLabel(e)}</option>)}
                </select>
                <textarea className="sv-textarea" placeholder="Type your message…" value={msgText} onChange={(e) => setMsgText(e.target.value)} style={{ marginTop: 8, minHeight: 80 }} />
                <button className="sv-btn sv-btn--primary" style={{ marginTop: 8 }} onClick={sendMessage}>Send Message</button>
              </div>
              {messages.length > 0 && (
                <div style={{ marginTop: 14 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 6 }}>Sent ({messages.length})</div>
                  <div style={{ maxHeight: 220, overflowY: "auto", display: "flex", flexDirection: "column", gap: 5 }}>
                    {messages.map((m) => {
                      const nm = employees.find((e) => e.id === m.empId)?.name || "Employee";
                      const raw = m.text || "";
                      const sv = /\[SVPAY\]([\s\S]*?)\[\/SVPAY\]/.exec(raw);
                      let label = raw.trim();
                      if (sv) { let extra = ""; try { const d = JSON.parse(sv[1]); extra = ` — ${d.month} ${d.year} · Net ₹${Number(d.total || 0).toLocaleString("en-IN")}`; } catch (e) { /* ignore */ } label = `Payslip sent${extra}`; }
                      return (
                        <div key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", background: "#F8FAFC", border: "1px solid #EEF2F7", borderRadius: 8 }}>
                          <span style={{ minWidth: 0, flex: 1, fontSize: 12, color: "#334155", overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}><b style={{ color: "#0F172A", fontWeight: 600 }}>{nm}:</b> {label}</span>
                          <button className="sv-btn sv-btn--sm sv-btn--danger" style={{ flexShrink: 0, fontSize: 11 }} onClick={() => deleteMessage(m.id)}>Delete</button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
              {messages.length === 0 && (
                <div style={{ marginTop: 14, padding: "16px 0", textAlign: "center", color: "#CBD5E1", fontSize: 12.5 }}>No messages sent yet.</div>
              )}
            </div>
          )}

          {/* ── Domains ── */}
          {activeSection === "domains" && (
            <div className="sv-settings-section">
              <SecHead icon={<Globe2 size={16} />} color="#2563EB" bg="#2563EB18" title="Domains / Pipeline" desc="Shared domains used in Sales Pipeline and DSR" />
              {lockHint()}
              <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <input className="sv-input" placeholder="e.g. AWL, CIO Visionaries" disabled={!editMode} value={newDomain} onChange={(e) => setNewDomain(e.target.value)} onKeyDown={async (e) => { if (e.key === "Enter" && editMode && newDomain.trim()) { const ok = await addDomain(newDomain); if (ok) setNewDomain(""); } }} style={{ flex: 1 }} />
                <button className="sv-btn sv-btn--primary" disabled={!editMode || !newDomain.trim()} onClick={async () => { const ok = await addDomain(newDomain); if (ok) setNewDomain(""); }} style={{ flexShrink: 0 }}><Plus size={14} /> Add</button>
              </div>
              <div style={{ marginTop: 10 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#94A3B8", textTransform: "uppercase", letterSpacing: ".06em" }}>{domains.length} domain{domains.length !== 1 ? "s" : ""} across Pipeline &amp; DSR</span>
                {domains.length === 0 ? (
                  <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "#CBD5E1" }}>None yet — add your first domain above.</p>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                    {domains.map((d) => (
                      editDomainId === d.id ? (
                        <span key={d.id} className="sv-chip" style={{ gap: 4, display: "inline-flex", alignItems: "center" }}>
                          <input className="sv-input" style={{ height: 26, padding: "2px 6px", fontSize: 12, width: 140 }} value={editDomainVal} autoFocus onChange={(e) => setEditDomainVal(e.target.value)} onKeyDown={async (e) => { if (e.key === "Enter" && editDomainVal.trim()) { await updateDomain(d.id, editDomainVal); setEditDomainId(null); } if (e.key === "Escape") setEditDomainId(null); }} />
                          <button onClick={async () => { if (editDomainVal.trim()) { await updateDomain(d.id, editDomainVal); setEditDomainId(null); } }} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#16A34A", fontWeight: 700 }}>✓</button>
                          <button onClick={() => setEditDomainId(null)} style={{ border: "none", background: "transparent", cursor: "pointer", color: "#94A3B8" }}>×</button>
                        </span>
                      ) : (
                        <span key={d.id} className="sv-chip" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          {d.name}
                          <button disabled={!editMode} title="Edit" onClick={() => { setEditDomainId(d.id); setEditDomainVal(d.name); }} style={{ border: "none", background: "transparent", cursor: editMode ? "pointer" : "not-allowed", color: "#2563EB", padding: 0 }}><Pencil size={11} /></button>
                          <button disabled={!editMode} title="Delete" onClick={() => { if (window.confirm(`Delete domain "${d.name}"?`)) deleteDomain(d.id); }} style={{ border: "none", background: "transparent", cursor: editMode ? "pointer" : "not-allowed", color: "#94A3B8", padding: 0, fontSize: 14, lineHeight: 1 }}>×</button>
                        </span>
                      )
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>

    {addEmpOpen && (
      <AddEmployeeModal onClose={() => setAddEmpOpen(false)} onAdded={() => setAddEmpOpen(false)} />
    )}
    {viewingEmp && (
      <EmployeeProfileModal emp={viewingEmp} onClose={() => setViewingEmp(null)}
        onSave={async (updated) => { await onUpdateEmp(updated); setViewingEmp(updated); showToast("Profile saved.", "success"); }} />
    )}
    </>
  );
}


/* Single employee row in admin Settings. Holds a local draft and persists
   text edits on blur (avoids per-keystroke writes & save races). */
function EmployeeRow({ emp, onUpdateEmp, onTerminate, onResetPwd, departments = [], onViewProfile }) {
  const [draft, setDraft] = useState(emp);
  const [open, setOpen] = useState(false);
  const [terming, setTerming] = useState(false);   // reason panel open?
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(emp); }, [emp.id]);
  const set = (field, val) => setDraft((d) => ({ ...d, [field]: val }));
  const doTerminate = async () => {
    setBusy(true);
    const ok = await onTerminate?.(emp.id, reason.trim());
    setBusy(false);
    if (ok !== false) { setTerming(false); setReason(""); }
  };
  const isComplete = !!(emp.mobile && emp.dob && emp.personalEmail && emp.address &&
    emp.bankAccount && emp.bankName && emp.bankIfsc && emp.bankBranch && emp.bankHolder);
  return (
    <li className="sv-emp-row" style={{ cursor: "default" }}>
      <div className="sv-emp-head" style={{ cursor: "default" }}>
        <span className="sv-flex sv-items-center sv-gap-2">
          <Avatar name={draft.name} photo={draft.photo} size={30} />
          <span className="sv-emp-name">{draft.name}</span>
          <span className="sv-emp-dept">{draft.department}</span>
          {!isComplete && <span style={{ fontSize: 10, background: "#FFF7ED", color: "#EA580C", border: "1px solid #FED7AA", borderRadius: 20, padding: "1px 7px", fontWeight: 600 }}>Incomplete</span>}
        </span>
        <span className="sv-flex sv-items-center sv-gap-2">
          <button className="sv-btn sv-btn--sm sv-btn--outline" style={{ color: "#2563EB", borderColor: "#BFDBFE" }} title="View & edit full profile" onClick={() => onViewProfile?.(emp)}><Eye size={13} /> Profile</button>
          <button className="sv-btn sv-btn--sm sv-btn--outline" style={{ color: "#B45309", borderColor: "#FDE68A" }} title="End employment" onClick={(ev) => { ev.stopPropagation(); setTerming((v) => !v); }}><UserX size={13} /> Terminate</button>
        </span>
      </div>
      <div style={{ padding: "0 12px 10px" }}>
        <ResetPasswordInline empId={emp.id} empName={emp.name} onResetPwd={onResetPwd} />
      </div>
      {terming && (
        <div style={{ margin: "0 12px 10px", padding: "10px 12px", background: "#FEF3C7", border: "1px solid #FDE68A", borderRadius: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#92400E", marginBottom: 6 }}>End employment for {emp.name}?</div>
          <div style={{ fontSize: 11, color: "#B45309", marginBottom: 8 }}>Data, DSRs, salary and history are preserved. They move to Former Employees and can be reactivated.</div>
          <input className="sv-input" placeholder="Reason (optional) — e.g. Resigned, Contract ended" value={reason} onChange={(e) => setReason(e.target.value)} style={{ marginBottom: 8 }} />
          <div style={{ display: "flex", gap: 8 }}>
            <button className="sv-btn sv-btn--sm" style={{ background: "#D97706", color: "#fff" }} disabled={busy} onClick={doTerminate}>{busy ? "Terminating…" : "Confirm Terminate"}</button>
            <button className="sv-btn sv-btn--sm sv-btn--outline" disabled={busy} onClick={() => { setTerming(false); setReason(""); }}>Cancel</button>
          </div>
        </div>
      )}
    </li>
  );
}

function ResetPasswordInline({ empId, empName, onResetPwd }) {
  const [open, setOpen] = useState(false);
  const [newPwd, setNewPwd] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");

  const handleReset = async () => {
    if (!newPwd.trim()) { setMsg("Enter a new password."); return; }
    if (newPwd !== confirm) { setMsg("Passwords don't match."); return; }
    if (newPwd.length < 4) { setMsg("Password must be at least 4 characters."); return; }
    setSaving(true);
    const result = await onResetPwd(empId, newPwd);
    setSaving(false);
    if (result !== false) {
      setMsg(`✅ Password updated for ${empName}!`);
      setNewPwd(""); setConfirm("");
      setTimeout(() => { setOpen(false); setMsg(""); }, 2000);
    } else {
      setMsg("❌ Failed to update password.");
    }
  };

  return (
    <div style={{ marginTop: 4 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button
          className="sv-btn sv-btn--sm sv-btn--outline"
          onClick={() => { setOpen((o) => !o); setMsg(""); }}
        >
          {open ? <><X size={14} /> Cancel</> : <><KeyRound size={14} /> Reset Password</>}
        </button>
        <span className="sv-text-muted" style={{ fontSize: 11 }}>Passwords are encrypted and can't be viewed — reset to set a new one.</span>
      </div>
      {open && (
        <div style={{ marginTop: 8, padding: "10px 12px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8 }}>
          <div style={{ fontSize: 11, color: "#64748B", marginBottom: 6, fontWeight: 600 }}>
            Set new password for {empName}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            <input
              className="sv-input" type="password"
              placeholder="New password" value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
            />
            <input
              className="sv-input" type="password"
              placeholder="Confirm password" value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </div>
          {msg && <div style={{ fontSize: 11, marginTop: 6, color: msg.startsWith("✅") ? "#16A34A" : "#DC2626" }}>{msg}</div>}
          <button
            className="sv-btn sv-btn--sm sv-btn--primary"
            onClick={handleReset} disabled={saving}
            style={{ marginTop: 8 }}
          >
            {saving ? "Saving..." : "Update Password"}
          </button>
        </div>
      )}
    </div>
  );
}

// ── EmployeeListCompact ──────────────────────────────────────
// Shows 4 employees by default with a scrollable "View All" expansion
function EmployeeListCompact({ employees, onUpdateEmp, onTerminate, onResetPwd, departments = [], onViewProfile }) {
  return (
    <div style={{ marginTop: 12 }}>
      <div className="sv-emp-count">{employees.length} active employee{employees.length === 1 ? "" : "s"} — click a name to expand</div>
      <div className="sv-emp-list">
        <ul className="sv-list" style={{ margin: 0, padding: 0 }}>
          {employees.map((e) => (
            <EmployeeRow key={e.id} emp={e} onUpdateEmp={onUpdateEmp} onTerminate={onTerminate} onResetPwd={onResetPwd} departments={departments} onViewProfile={onViewProfile} />
          ))}
        </ul>
      </div>
    </div>
  );
}

// ── FormerEmployeesCard ──────────────────────────────────────
// History section for terminated staff. Their data is fully preserved — from
// here the admin can review each person's DSR history, Reactivate them, or (as a
// separate, guarded action) Delete Permanently after a typed confirmation.
function FormerEmployeesCard({ formerEmps = [], submissions = [], onReactivate, onDeleteEmp, showToast }) {
  const [q, setQ] = useState("");
  const list = formerEmps
    .filter((e) => { const s = q.trim().toLowerCase(); return !s || [e.name, e.id, e.department, e.email, e.terminatedReason].some((v) => (v || "").toLowerCase().includes(s)); })
    .sort((a, b) => String(b.terminatedAt || "").localeCompare(String(a.terminatedAt || "")));
  return (
    <div>
      <div className="sv-flex sv-items-center sv-gap-2" style={{ marginBottom: 12 }}>
        <span className="sv-mod-icon" style={{ background: "rgba(100,116,139,.12)", color: "#475569" }}><HistoryIcon size={16} /></span>
        <div>
          <p className="sv-text-navy sv-font-800" style={{ margin: 0, fontSize: 15.5 }}>Former Employees</p>
          <p className="sv-text-muted" style={{ margin: 0, fontSize: 12 }}>Terminated staff — data & history preserved. Reactivate or permanently delete.</p>
        </div>
        <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 700, color: "#475569", background: "#F1F5F9", borderRadius: 999, padding: "2px 10px" }}>{formerEmps.length}</span>
      </div>
      {formerEmps.length === 0 ? (
        <div style={{ padding: "18px 12px", textAlign: "center", color: "#94A3B8", fontSize: 13, border: "1px dashed #E2E8F0", borderRadius: 8 }}>
          No former employees. Terminated staff will appear here.
        </div>
      ) : (
        <>
          <div style={{ position: "relative", marginBottom: 8 }}>
            <SearchIcon size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} />
            <input className="sv-input" placeholder="Search former employees…" value={q} onChange={(e) => setQ(e.target.value)} style={{ paddingLeft: 30 }} />
          </div>
          <div className="sv-emp-list">
            <ul className="sv-list" style={{ margin: 0, padding: 0 }}>
              {list.map((e) => (
                <FormerEmployeeRow key={e.id} emp={e} submissions={submissions} onReactivate={onReactivate} onDeleteEmp={onDeleteEmp} showToast={showToast} />
              ))}
            </ul>
            {list.length === 0 && <div style={{ padding: 12, color: "#94A3B8", fontSize: 12.5 }}>No matches.</div>}
          </div>
        </>
      )}
    </div>
  );
}

function FormerEmployeeRow({ emp, submissions = [], onReactivate, onDeleteEmp, showToast }) {
  const [open, setOpen] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const mine = submissions.filter((s) => s.empId === emp.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const lastActive = mine[0]?.date || "—";
  const termDate = emp.terminatedAt ? new Date(emp.terminatedAt).toLocaleDateString() : "—";
  const doReactivate = async (ev) => { ev.stopPropagation(); setBusy(true); await onReactivate?.(emp.id); setBusy(false); };
  const doDelete = async () => {
    if (typed.trim() !== emp.name) { showToast?.("Type the exact name to confirm permanent deletion.", "error"); return; }
    setBusy(true);
    await onDeleteEmp?.(emp.id);
    setBusy(false);
  };
  return (
    <li className={`sv-emp-row${open ? " sv-emp-row--open" : ""}`}>
      <div className="sv-emp-head" onClick={() => setOpen((v) => !v)}>
        <span className="sv-flex sv-items-center sv-gap-2">
          <Avatar name={emp.name} photo={emp.photo} size={30} />
          <span className="sv-emp-name" style={{ textDecoration: "none" }}>{emp.name}</span>
          <span className="sv-emp-dept">{emp.department}</span>
          <span style={{ fontSize: 10.5, fontWeight: 700, color: "#B45309", background: "#FEF3C7", borderRadius: 999, padding: "1px 8px" }}>Former</span>
        </span>
        <span className="sv-flex sv-items-center sv-gap-2">
          <button className="sv-btn sv-btn--sm sv-btn--outline" style={{ color: "#16A34A", borderColor: "#86EFAC" }} disabled={busy} title="Restore to active roster" onClick={doReactivate}><RotateCcw size={13} /> Reactivate</button>
          <span className="sv-emp-chevron">{open ? "▲" : "▼"}</span>
        </span>
      </div>
      {open && (
        <div className="sv-emp-body">
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12, marginBottom: 10 }}>
            <div><span className="sv-text-muted">Employee ID:</span> <b>{emp.id}</b></div>
            <div><span className="sv-text-muted">Code:</span> <b>{emp.code || "—"}</b></div>
            <div><span className="sv-text-muted">Email:</span> <b>{emp.email || "—"}</b></div>
            <div><span className="sv-text-muted">Team Lead:</span> <b>{emp.teamLead || "—"}</b></div>
            <div><span className="sv-text-muted">Terminated:</span> <b>{termDate}</b></div>
            <div><span className="sv-text-muted">Last active DSR:</span> <b>{lastActive}</b></div>
            <div style={{ gridColumn: "1 / -1" }}><span className="sv-text-muted">Reason:</span> <b>{emp.terminatedReason || "—"}</b></div>
          </div>

          <div style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>DSR / Activity History ({mine.length})</div>
          {mine.length === 0 ? (
            <div style={{ fontSize: 12, color: "#94A3B8", marginBottom: 10 }}>No submissions on record.</div>
          ) : (
            <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid #E2E8F0", borderRadius: 8, marginBottom: 10 }}>
              <table style={{ width: "100%", fontSize: 11.5, borderCollapse: "collapse" }}>
                <thead><tr style={{ background: "#F8FAFC", color: "#64748B", textAlign: "left" }}><th style={{ padding: "5px 8px" }}>Date</th><th style={{ padding: "5px 8px" }}>Attendance</th><th style={{ padding: "5px 8px" }}>Status</th><th style={{ padding: "5px 8px" }}>Hours</th></tr></thead>
                <tbody>
                  {mine.map((s) => (
                    <tr key={s.id} style={{ borderTop: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "5px 8px" }}>{s.date}</td>
                      <td style={{ padding: "5px 8px" }}>{s.attendance || "—"}</td>
                      <td style={{ padding: "5px 8px" }}>{s.status || "—"}</td>
                      <td style={{ padding: "5px 8px" }}>{s.workingHours || 0}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!confirmDel ? (
            <button className="sv-btn sv-btn--sm sv-btn--outline" style={{ color: "#DC2626", borderColor: "#FCA5A5" }} onClick={() => setConfirmDel(true)}><Trash2 size={13} /> Delete Permanently</button>
          ) : (
            <div style={{ padding: "10px 12px", background: "#FEE2E2", border: "1px solid #FCA5A5", borderRadius: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#991B1B", marginBottom: 4 }}>⚠️ Permanently delete {emp.name}?</div>
              <div style={{ fontSize: 11, color: "#B91C1C", marginBottom: 8 }}>This erases the employee and cascades to their submissions and related records. This cannot be undone. Type <b>{emp.name}</b> to confirm.</div>
              <input className="sv-input" placeholder={`Type "${emp.name}"`} value={typed} onChange={(e) => setTyped(e.target.value)} style={{ marginBottom: 8 }} />
              <div style={{ display: "flex", gap: 8 }}>
                <button className="sv-btn sv-btn--sm" style={{ background: "#DC2626", color: "#fff" }} disabled={busy || typed.trim() !== emp.name} onClick={doDelete}>{busy ? "Deleting…" : "Delete Forever"}</button>
                <button className="sv-btn sv-btn--sm sv-btn--outline" disabled={busy} onClick={() => { setConfirmDel(false); setTyped(""); }}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

/* ───────────────────────────────────────────────────────────────
 * SettingsLockBar — gates editing of Settings config + the Salary
 * tab behind a SEPARATE "Settings Password" (distinct from the admin
 * login password). Supports resetting the Settings Password after
 * verifying either the current Settings Password or an OTP.
 *
 * NOTE: OTP delivery is a demo — there is no SMS/WhatsApp backend yet,
 * so the generated code is surfaced on screen. Wire `sendOtp` to a real
 * SMS/WhatsApp provider (to the registered mobile) when available.
 * ──────────────────────────────────────────────────────────────*/
function SettingsLockBar({ editMode, setEditMode, settingsPwd, setSettingsPwd, showToast }) {
  const [panel, setPanel] = useState(null);           // null | "unlock" | "reset"
  const [unlockPwd, setUnlockPwd] = useState("");
  const [rMethod, setRMethod] = useState("password"); // "password" | "otp"
  const [rVerified, setRVerified] = useState(false);
  const [rCurrent, setRCurrent] = useState("");
  const [rOtpSent, setROtpSent] = useState("");
  const [rOtpInput, setROtpInput] = useState("");
  const [rNew, setRNew] = useState("");
  const [rConfirm, setRConfirm] = useState("");

  const closeAll = () => {
    setPanel(null); setUnlockPwd(""); setRVerified(false); setRCurrent("");
    setROtpSent(""); setROtpInput(""); setRNew(""); setRConfirm(""); setRMethod("password");
  };

  const doUnlock = () => {
    if (unlockPwd === settingsPwd) { setEditMode(true); showToast("Settings & Salary unlocked.", "success"); closeAll(); }
    else showToast("Incorrect Settings Password.", "error");
  };

  const sendOtp = () => {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    setROtpSent(code);
    // DEMO: no SMS/WhatsApp backend — surface the code so it can be entered.
    // TODO: replace with a real send to the admin's registered mobile.
    showToast(`Demo OTP (wire SMS/WhatsApp later): ${code}`, "info");
  };

  const verifyReset = () => {
    if (rMethod === "password") {
      if (rCurrent === settingsPwd) setRVerified(true);
      else showToast("Current Settings Password is incorrect.", "error");
    } else {
      if (rOtpInput && rOtpInput === rOtpSent) setRVerified(true);
      else showToast("Incorrect OTP.", "error");
    }
  };

  const saveNew = () => {
    if (!rNew || rNew.length < 4) { showToast("New password must be at least 4 characters.", "error"); return; }
    if (rNew !== rConfirm) { showToast("New passwords do not match.", "error"); return; }
    setSettingsPwd && setSettingsPwd(rNew);
    showToast("Settings Password updated.", "success");
    closeAll();
  };

  return (
    <div style={{
      padding: "11px 16px", marginBottom: 16,
      background: editMode ? "#F0FDF4" : "var(--c-surface, #fff)",
      border: `1px solid ${editMode ? "#86EFAC" : "#E2E8F0"}`,
      borderRadius: 10,
    }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, borderRadius: 8, background: editMode ? "#DCFCE7" : "#F1F5F9", color: editMode ? "#16A34A" : "#64748B", flexShrink: 0 }}>
            {editMode ? <ShieldCheck size={16} /> : <ShieldCheck size={16} />}
          </span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: editMode ? "#15803D" : "#334155" }}>
              {editMode ? "Settings & Salary unlocked" : "Settings & Salary are protected"}
            </div>
            <div style={{ fontSize: 11.5, color: editMode ? "#16A34A" : "#94A3B8", marginTop: 1 }}>
              {editMode ? "Config fields and Salary tab are editable. Lock when done." : "Enter the Settings Password to edit config and salary."}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {editMode ? (
            <button onClick={() => { setEditMode(false); closeAll(); }} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 8, border: "1px solid #FCA5A5", cursor: "pointer", fontWeight: 600, fontSize: 12.5, background: "#FFF1F2", color: "#DC2626" }}>
              <ShieldCheck size={13} /> Lock Settings
            </button>
          ) : (
            <>
              <button onClick={() => setPanel(panel === "unlock" ? null : "unlock")} style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: 8, border: "none", cursor: "pointer", fontWeight: 600, fontSize: 12.5, background: "#1D4ED8", color: "#fff" }}>
                <Pencil size={13} /> Unlock to Edit
              </button>
              <button onClick={() => { setPanel(panel === "reset" ? null : "reset"); setRVerified(false); }} style={{ display: "inline-flex", alignItems: "center", padding: "7px 12px", borderRadius: 8, border: "1px solid #E2E8F0", cursor: "pointer", fontWeight: 600, fontSize: 12, background: "transparent", color: "#64748B" }}>
                Reset Password
              </button>
            </>
          )}
        </div>
      </div>

      {/* Unlock panel */}
      {!editMode && panel === "unlock" && (
        <div style={{ marginTop: 10, padding: "10px 12px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input className="sv-input" type="password" placeholder="Settings Password" value={unlockPwd} onChange={(e) => setUnlockPwd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") doUnlock(); }} style={{ maxWidth: 220 }} />
          <button className="sv-btn sv-btn--primary" onClick={doUnlock}>Unlock</button>
        </div>
      )}

      {/* Reset panel */}
      {!editMode && panel === "reset" && (
        <div style={{ marginTop: 10, padding: "12px 14px", background: "#fff", border: "1px solid #E2E8F0", borderRadius: 8 }}>
          <div style={{ fontSize: 12.5, fontWeight: 700, color: "#475569", marginBottom: 8 }}>Reset Settings Password</div>
          {!rVerified ? (
            <>
              <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
                <button onClick={() => setRMethod("password")} className={`sv-period-btn ${rMethod === "password" ? "sv-period-btn--active" : ""}`}>Current Password</button>
                <button onClick={() => setRMethod("otp")} className={`sv-period-btn ${rMethod === "otp" ? "sv-period-btn--active" : ""}`}>OTP</button>
              </div>
              {rMethod === "password" ? (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input className="sv-input" type="password" placeholder="Current Settings Password" value={rCurrent} onChange={(e) => setRCurrent(e.target.value)} style={{ maxWidth: 240 }} />
                  <button className="sv-btn sv-btn--primary" onClick={verifyReset}>Verify</button>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="sv-btn sv-btn--outline" onClick={sendOtp}>{rOtpSent ? "Resend OTP" : "Send OTP"}</button>
                  <input className="sv-input" placeholder="Enter OTP" value={rOtpInput} onChange={(e) => setROtpInput(e.target.value)} style={{ maxWidth: 160 }} disabled={!rOtpSent} />
                  <button className="sv-btn sv-btn--primary" onClick={verifyReset} disabled={!rOtpSent}>Verify</button>
                  <span style={{ fontSize: 11, color: "#94A3B8" }}>Sent to registered mobile (demo — wire SMS/WhatsApp later).</span>
                </div>
              )}
            </>
          ) : (
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <input className="sv-input" type="password" placeholder="New Settings Password" value={rNew} onChange={(e) => setRNew(e.target.value)} style={{ maxWidth: 220 }} />
              <input className="sv-input" type="password" placeholder="Confirm new password" value={rConfirm} onChange={(e) => setRConfirm(e.target.value)} style={{ maxWidth: 220 }} />
              <button className="sv-btn sv-btn--primary" onClick={saveNew}>Save New Password</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────────────────────────────────────────────
 * ExpenseTab — SaaS financial management (3 sections + dashboard).
 *   • Insertion Orders  — auto-captured when a Confirmation Order is downloaded
 *   • Salary Expenses   — auto-captured when a salary is marked Paid
 *   • SuccessViews Expenses — manual company operating expenses
 * Reuses existing .sv-* styles. Attachments deferred to a follow-up.
 * ──────────────────────────────────────────────────────────────*/
const EXP_CURRENCIES = ["INR", "USD", "AED", "AUD", "EUR", "GBP", "CAD", "Other"];
const EXP_METHODS = ["PayPal", "Skydo", "Bank Transfer", "Wise", "Stripe", "Cash", "Other"];
const CO_CATEGORIES = ["Office Rent", "Internet", "Electricity", "Software Subscriptions", "Marketing", "Travel", "Food", "Office Equipment", "Miscellaneous"];
const CO_BLANK = { type: "company", title: "", category: "Miscellaneous", clientName: "", amount: "", currency: "INR", paymentDate: "", paymentMethod: "", paymentStatus: "Paid", notes: "", details: { vendor: "", files: [] } };
const EXP_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function expMoney(v, code) {
  if (v === null || v === undefined || v === "") return "—";
  const n = Number(v);
  if (Number.isNaN(n)) return "—";
  return n.toLocaleString(code === "INR" ? "en-IN" : "en-US") + (code ? " " + code : "");
}
function expMonthKey(rec) { return (rec.paymentDate || rec.createdAt || "").slice(0, 7); }
function expMonthLabel(key) {
  if (!key) return "Undated";
  const [y, m] = key.split("-");
  return `${EXP_MONTHS[(+m) - 1] || m} ${y}`;
}
function expBag(list) {
  const bag = {};
  list.forEach((r) => { const n = Number(r.amount); if (!Number.isNaN(n) && r.amount !== null && r.amount !== "") bag[r.currency || "INR"] = (bag[r.currency || "INR"] || 0) + n; });
  return bag;
}
function expFmtBag(bag) {
  const k = Object.keys(bag);
  if (!k.length) return "—";
  return k.map((c) => expMoney(bag[c], c)).join(" · ");
}
// INR (reporting currency) value for a record: the snapshot if present, else the amount when it's
// already INR, else null (conversion pending — shown in original currency until it syncs).
function inrOf(e) {
  const d = e.details || {};
  // Manual final bank credit wins over the live auto-conversion when present.
  if (d.finalInr != null && d.finalInr !== "") return Number(d.finalInr) || 0;
  if (d.inrAmount != null && d.inrAmount !== "") return Number(d.inrAmount) || 0;
  if (String(e.currency || "INR").toUpperCase() === "INR") return Number(e.amount) || 0;
  return null;
}
function inrTotal(list) { return (list || []).reduce((a, e) => a + (inrOf(e) || 0), 0); }
function expEsc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

// Select with a built-in "Other…" option that reveals a manual-entry input. Used for Payment
// Method and Currency so users can record values outside the preset list without leaving the form.
function OtherSelect({ value, onChange, options, placeholder = "Select…", className = "sv-select", inputPlaceholder = "Enter value" }) {
  const base = options.filter((o) => o !== "Other");
  const isKnown = base.includes(value);
  const [picked, setPicked] = useState(!isKnown && !!value);
  const other = picked || (!isKnown && !!value);
  return (
    <>
      <select className={className} value={other ? "Other" : (value || "")}
        onChange={(e) => { const v = e.target.value; if (v === "Other") { setPicked(true); onChange(""); } else { setPicked(false); onChange(v); } }}>
        <option value="">{placeholder}</option>
        {base.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value="Other">Other…</option>
      </select>
      {other && <input className="sv-input" style={{ marginTop: 6 }} value={value} placeholder={inputPlaceholder} onChange={(e) => onChange(e.target.value)} autoFocus />}
    </>
  );
}

export function ExpenseTab({ expenses = [], addExpense, updateExpense, deleteExpense, logo = "", domains = [] }) {
  const domainOptions = (domains || []).filter((d) => d && d.status !== false).map((d) => d.name);
  const todayStr = (() => { const d = new Date(); const p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })();
  const [section, setSection] = useState("dashboard");
  const [search, setSearch] = useState("");
  const [fMonth, setFMonth] = useState("");
  const [fYear, setFYear] = useState("");
  const [fCur, setFCur] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fCat, setFCat] = useState("");
  const [detail, setDetail] = useState(null);
  const [detailEdit, setDetailEdit] = useState(null); // { paymentStatus, notes } while editing a captured record
  const [editing, setEditing] = useState(false);      // pencil gate: saved records open read-only until the user clicks Edit
  const [form, setForm] = useState(null);             // company add/edit form
  const [isNew, setIsNew] = useState(false);
  const [confirmDel, setConfirmDel] = useState(null);
  const [saving, setSaving] = useState(false);
  const [catMode, setCatMode] = useState("list"); // "list" | "custom" — company expense category
  const [ioForm, setIoForm] = useState(null);     // Payment Received form (income)
  const [ioSaving, setIoSaving] = useState(false);
  const [ioUploading, setIoUploading] = useState(false);
  const [insForm, setInsForm] = useState(null);   // Insertion Order form (Name + mandatory file)
  const [insSaving, setInsSaving] = useState(false);
  const [insUploading, setInsUploading] = useState(false);
  const [addFilesBusy, setAddFilesBusy] = useState(false); // adding files to an already-saved order
  const [coUploading, setCoUploading] = useState(false);   // uploading files in the company add/edit form

  const io = expenses.filter((e) => e.type === "insertion_order");
  const pay = expenses.filter((e) => e.type === "payment_received");
  const sal = expenses.filter((e) => e.type === "salary");
  const co = expenses.filter((e) => e.type === "company");

  const years = Array.from(new Set(expenses.map((e) => expMonthKey(e).slice(0, 4)).filter(Boolean))).sort().reverse();

  const applyFilters = (list) => list.filter((e) => {
    const q = search.trim().toLowerCase();
    if (q) {
      const hay = `${e.clientName || ""} ${e.title || ""} ${e.contractOrder || ""} ${e.category || ""} ${(e.details && e.details.employeeName) || ""} ${(e.details && e.details.employeeId) || ""} ${(e.details && e.details.confirmationNo) || ""} ${(e.details && e.details.vendor) || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    const mk = expMonthKey(e);
    if (fMonth && mk.slice(5, 7) !== fMonth) return false;
    if (fYear && mk.slice(0, 4) !== fYear) return false;
    if (fCur && e.currency !== fCur) return false;
    if (fStatus && (e.paymentStatus || "") !== fStatus) return false;
    if (fCat && (e.category || "") !== fCat) return false;
    return true;
  });

  // Monthly summaries (all months, newest first)
  const monthMap = {};
  expenses.forEach((e) => { const k = expMonthKey(e); if (!k) return; (monthMap[k] = monthMap[k] || []).push(e); });
  const monthKeys = Object.keys(monthMap).sort().reverse();

  const openAddCompany = () => { setForm({ ...CO_BLANK, paymentDate: todayStr, details: { vendor: "" } }); setIsNew(true); setCatMode("list"); };
  const openEditCompany = (e) => { setForm({ ...e, details: { ...(e.details || {}) } }); setIsNew(false); setDetail(null); setCatMode(!e.category || CO_CATEGORIES.includes(e.category) ? "list" : "custom"); };
  const updF = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const updFDetail = (k, v) => setForm((f) => ({ ...f, details: { ...(f.details || {}), [k]: v } }));
  const saveCompany = async () => {
    if (!form.title.trim() && !form.clientName.trim()) return;
    const expToSave = !form.clientName ? { ...form, clientName: form.title } : form;
    setSaving(true);
    try {
      const ok = isNew ? await addExpense(expToSave) : await updateExpense(expToSave);
      if (ok !== false) setForm(null);
    } finally {
      setSaving(false);
    }
  };
  const uploadCompanyFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setCoUploading(true);
    try {
      for (const file of files) {
        const r = await uploadFile(file);
        if (r) setForm((f) => ({ ...f, details: { ...(f.details || {}), files: [...((f.details || {}).files || []), { url: r.url, name: r.name }] } }));
      }
    } catch (e) { alert("Could not upload a file: " + (e.message || "unknown error")); }
    finally { setCoUploading(false); }
  };
  const removeCompanyFile = (idx) => setForm((f) => ({ ...f, details: { ...(f.details || {}), files: ((f.details || {}).files || []).filter((_, i) => i !== idx) } }));

  // Shared file uploader → returns { url, name } or null
  const uploadFile = async (file) => {
    if (!file) return null;
    if (file.size > 10 * 1024 * 1024) { alert("File is larger than 10 MB — please choose a smaller file."); return null; }
    const safe = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
    const path = `invoices/${Date.now()}_${safe}`;
    const { error } = await supabase.storage.from("design-files").upload(path, file, { upsert: false });
    if (error) throw error;
    const { data: pub } = supabase.storage.from("design-files").getPublicUrl(path);
    return { url: pub.publicUrl, name: file.name };
  };

  // ── Payment Received (income) ──
  const openAddIO = () => setIoForm({
    id: "", clientName: "", invoice: "", invoiceUrl: "", invoiceName: "",
    amount: "", currency: "USD", paymentMethod: "", conversionFee: "", finalInr: "",
    paymentDate: todayStr, paymentStatus: "Received", notes: "",
  });
  const updIO = (k, v) => setIoForm((f) => ({ ...f, [k]: v }));
  const uploadInvoiceFile = async (file) => {
    if (!file) return;
    setIoUploading(true);
    try { const r = await uploadFile(file); if (r) setIoForm((f) => ({ ...f, invoiceUrl: r.url, invoiceName: r.name })); }
    catch (e) { alert("Could not upload the file: " + (e.message || "unknown error")); }
    finally { setIoUploading(false); }
  };
  const saveIO = async () => {
    if (!ioForm.clientName.trim() || !ioForm.id.trim() || !(+ioForm.amount > 0)) return;
    setIoSaving(true);
    const rec = {
      type: "payment_received",
      title: `Payment — ${ioForm.clientName.trim()}`,
      clientName: ioForm.clientName.trim(),
      contractOrder: ioForm.id.trim(),
      amount: +ioForm.amount,
      currency: ioForm.currency,
      paymentMethod: ioForm.paymentMethod || "",
      paymentDate: ioForm.paymentDate || new Date().toISOString().slice(0, 10),
      paymentStatus: ioForm.paymentStatus,
      notes: ioForm.notes || "",
      details: {
        confirmationNo: ioForm.id.trim(),
        invoice: ioForm.invoice.trim(),
        invoiceUrl: ioForm.invoiceUrl || "",
        invoiceName: ioForm.invoiceName || "",
        // Third-party/processor conversion fee, and the ACTUAL INR credited to the bank. When a
        // final received INR is entered, it becomes the authoritative INR figure everywhere
        // (dashboard, charts, history) — overriding the live auto-conversion.
        conversionFee: ioForm.conversionFee === "" ? null : +ioForm.conversionFee,
        finalInr: ioForm.finalInr === "" ? null : +ioForm.finalInr,
        manual: true,
      },
    };
    const ok = await addExpense(rec);
    setIoSaving(false);
    if (ok !== false) { setIoForm(null); setSection("payment"); }
  };

  // ── Insertion Order (name + one or more attached files) ──
  const openAddInsertion = () => setInsForm({ clientName: "", paymentDate: todayStr, files: [], notes: "" });
  const updIns = (k, v) => setInsForm((f) => ({ ...f, [k]: v }));
  // Upload one or many selected files and append them to the order's file list.
  const uploadInsertionFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setInsUploading(true);
    try {
      for (const file of files) {
        const r = await uploadFile(file);
        if (r) setInsForm((f) => ({ ...f, files: [...(f.files || []), { url: r.url, name: r.name }] }));
      }
    } catch (e) { alert("Could not upload a file: " + (e.message || "unknown error")); }
    finally { setInsUploading(false); }
  };
  const removeInsertionFile = (idx) => setInsForm((f) => ({ ...f, files: (f.files || []).filter((_, i) => i !== idx) }));
  const saveInsertion = async () => {
    const files = (insForm.files || []).filter((x) => x && x.url);
    if (!insForm.clientName.trim() || !files.length) return; // at least one file is mandatory
    setInsSaving(true);
    const rec = {
      type: "insertion_order",
      title: insForm.clientName.trim(),
      clientName: insForm.clientName.trim(),
      paymentDate: insForm.paymentDate || new Date().toISOString().slice(0, 10),
      notes: insForm.notes || "",
      // Keep the first file in the legacy invoiceUrl/Name fields for backward-compatibility with
      // existing views, and store the full list in details.files.
      details: { files, invoiceUrl: files[0].url, invoiceName: files[0].name, manual: true },
    };
    const ok = await addExpense(rec);
    setInsSaving(false);
    if (ok !== false) { setInsForm(null); setSection("insertion"); }
  };

  const openDetail = (rec) => {
    const d = rec.details || {};
    setDetail(rec);
    setDetailEdit({
      paymentStatus: rec.paymentStatus || "", notes: rec.notes || "", paymentDate: rec.paymentDate || "",
      amount: rec.amount ?? "", currency: rec.currency || "USD", paymentMethod: rec.paymentMethod || "",
      conversionFee: d.conversionFee ?? "", finalInr: d.finalInr ?? "", fxRate: d.fxRate ?? "",
      clientName: rec.clientName || "", contractOrder: d.confirmationNo || rec.contractOrder || "",
    });
    setEditing(false);
  };

  // Normalise a record's attached files to an array (handles legacy single-file records).
  const recFiles = (rec) => { const d = (rec && rec.details) || {}; return (d.files && d.files.length) ? d.files : (d.invoiceUrl ? [{ url: d.invoiceUrl, name: d.invoiceName }] : []); };
  // Add more files to an ALREADY-SAVED insertion order (or any record), persisting immediately.
  const addFilesToRecord = async (rec, fileList) => {
    const files = Array.from(fileList || []); if (!files.length) return;
    setAddFilesBusy(true);
    try {
      const uploaded = [];
      for (const f of files) { const r = await uploadFile(f); if (r) uploaded.push({ url: r.url, name: r.name }); }
      const merged = [...recFiles(rec), ...uploaded];
      const updated = { ...rec, details: { ...(rec.details || {}), files: merged, invoiceUrl: merged[0]?.url || "", invoiceName: merged[0]?.name || "" } };
      const ok = await updateExpense(updated);
      if (ok !== false) setDetail(updated);
    } catch (e) { alert("Could not add files: " + (e.message || "unknown error")); }
    finally { setAddFilesBusy(false); }
  };
  const removeFileFromRecord = async (rec, idx) => {
    const merged = recFiles(rec).filter((_, i) => i !== idx);
    const updated = { ...rec, details: { ...(rec.details || {}), files: merged, invoiceUrl: merged[0]?.url || "", invoiceName: merged[0]?.name || "" } };
    const ok = await updateExpense(updated);
    if (ok !== false) setDetail(updated);
  };
  const saveDetailEdit = async () => {
    setSaving(true);
    const base = { ...detail, paymentStatus: detailEdit.paymentStatus, notes: detailEdit.notes, paymentDate: detailEdit.paymentDate || detail.paymentDate };
    if (detail.type === "payment_received") {
      base.amount = detailEdit.amount === "" ? detail.amount : +detailEdit.amount;
      base.currency = detailEdit.currency || detail.currency;
      base.paymentMethod = detailEdit.paymentMethod || detail.paymentMethod;
      base.clientName = detailEdit.clientName || detail.clientName;
      base.contractOrder = detailEdit.contractOrder || detail.contractOrder;
      base.details = {
        ...(detail.details || {}),
        confirmationNo: detailEdit.contractOrder || (detail.details || {}).confirmationNo,
        conversionFee: detailEdit.conversionFee === "" ? null : +detailEdit.conversionFee,
        finalInr: detailEdit.finalInr === "" ? null : +detailEdit.finalInr,
        fxRate: detailEdit.fxRate === "" ? null : +detailEdit.fxRate,
      };
      if (base.clientName !== detail.clientName) base.title = `Payment — ${base.clientName}`;
    }
    base.details = { ...(base.details || {}), editedAt: new Date().toISOString() };
    await updateExpense(base);
    setSaving(false);
    setDetail(null);
  };
  const doDelete = async () => { const id = confirmDel.id; setConfirmDel(null); setDetail(null); await deleteExpense(id); };

  const currentList = (section === "insertion" ? applyFilters(io) : section === "payment" ? applyFilters(pay) : section === "salary" ? applyFilters(sal) : section === "company" ? applyFilters(co) : [])
    .slice()
    .sort((a, b) => { const av = a.paymentDate || a.createdAt || "", bv = b.paymentDate || b.createdAt || ""; return av < bv ? 1 : av > bv ? -1 : 0; });

  const exportRows = () => {
    if (section === "insertion") {
      const rows = [["Name", "Date", "File"]];
      applyFilters(io).forEach((e) => { const d = e.details || {}; rows.push([e.clientName || e.title, e.paymentDate, d.invoiceUrl || ""]); });
      return rows;
    }
    if (section === "payment") {
      const rows = [["Client", "ID / Conf. No", "Amount", "Currency", "Exchange Rate", "Conversion Fee", "Final INR", "Date", "Status", "Invoice", "Notes"]];
      applyFilters(pay).forEach((e) => { const d = e.details || {}; rows.push([e.clientName, d.confirmationNo || e.contractOrder, e.amount ?? "", e.currency, d.fxRate ?? "", d.conversionFee ?? "", inrOf(e) ?? "", e.paymentDate, e.paymentStatus, d.invoiceUrl || d.invoice || "", e.notes]); });
      return rows;
    }
    if (section === "salary") {
      const rows = [["Name", "Type", "Employee ID", "Department", "Month", "Year", "Fixed", "Incentives", "Deductions", "Final Salary", "Payment Date", "Status"]];
      applyFilters(sal).forEach((e) => { const d = e.details || {}; rows.push([d.employeeName || d.freelancerName || e.clientName, e.category === "Freelancer" ? "Freelancer" : "Employee", d.employeeId, d.department || d.company, d.month, d.year, d.fixed ?? "", d.incentiveTotal ?? "", d.deductionTotal ?? "", e.amount ?? "", e.paymentDate, e.paymentStatus]); });
      return rows;
    }
    const rows = [["Title", "Category", "Vendor", "Amount", "Currency", "Payment Date", "Method", "Status", "Notes"]];
    applyFilters(co).forEach((e) => rows.push([e.title || e.clientName, e.category, (e.details || {}).vendor, e.amount ?? "", e.currency, e.paymentDate, e.paymentMethod, e.paymentStatus, e.notes]));
    return rows;
  };
  const doExportCSV = () => downloadCSV(`successviews-${section}-${new Date().toISOString().slice(0, 10)}.csv`, exportRows());
  const doExportExcel = () => {
    const rows = exportRows();
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table border="1">${rows.map((r, i) => `<tr>${r.map((c) => `<${i === 0 ? "th" : "td"}>${expEsc(c)}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`).join("")}</table></body></html>`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "application/vnd.ms-excel" }));
    a.download = `successviews-${section}-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
  };

  // Unified accountant-friendly ledger — every record, one sheet, one row each.
  const ledgerKind = (e) =>
    e.type === "payment_received" ? "Payment Received (Income)"
      : e.type === "insertion_order" ? "Insertion Order (Doc)"
        : e.type === "salary" && e.category === "Freelancer" ? "Freelancer Payment"
          : e.type === "salary" ? "Employee Salary"
            : "Company Expense";
  const ledgerFlow = (e) => (e.type === "payment_received" ? "IN" : e.type === "insertion_order" ? "" : "OUT");
  const fullLedgerRows = (list) => {
    const rows = [["Date", "Month", "Flow", "Type", "Category", "Name / Title", "Reference", "Amount", "Currency", "Method", "Status", "Notes"]];
    [...list]
      .sort((a, b) => (expMonthKey(b) + (b.paymentDate || "")).localeCompare(expMonthKey(a) + (a.paymentDate || "")))
      .forEach((e) => {
        const d = e.details || {};
        rows.push([
          e.paymentDate || "", expMonthLabel(expMonthKey(e)), ledgerFlow(e), ledgerKind(e),
          e.category || "", d.employeeName || d.freelancerName || d.companyName || e.title || e.clientName || "",
          d.confirmationNo || e.contractOrder || d.employeeId || "", e.amount ?? "", e.currency || "INR",
          e.paymentMethod || "", e.paymentStatus || "", (e.notes || "").replace(/\n/g, " "),
        ]);
      });
    return rows;
  };
  const doExportLedger = (fmt) => {
    const rows = fullLedgerRows(applyFilters(expenses));
    const stamp = new Date().toISOString().slice(0, 10);
    if (fmt === "csv") { downloadCSV(`successviews-full-ledger-${stamp}.csv`, rows); return; }
    const html = `<html xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"></head><body><table border="1">${rows.map((r, i) => `<tr>${r.map((c) => `<${i === 0 ? "th" : "td"}>${expEsc(c)}</${i === 0 ? "th" : "td"}>`).join("")}</tr>`).join("")}</table></body></html>`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "application/vnd.ms-excel" }));
    a.download = `successviews-full-ledger-${stamp}.xls`;
    a.click();
  };

  const downloadSlip = (rec) => {
    const d = rec.details || {};
    const inr = (v) => (v === null || v === undefined || v === "" ? "0" : Number(v).toLocaleString("en-IN"));
    const rows = [];
    rows.push(`<tr><td>Fixed Salary</td><td class="r">₹ ${inr(d.fixed)}/-</td></tr>`);
    (d.incentives || []).forEach((i) => rows.push(`<tr><td>Incentive — ${expEsc(i.reason || "")}</td><td class="r pos">+ ₹ ${inr(i.amount)}/-</td></tr>`));
    (d.deductions || []).forEach((i) => rows.push(`<tr><td>Deduction — ${expEsc(i.reason || "")}</td><td class="r neg">- ₹ ${inr(i.amount)}/-</td></tr>`));
    const logoHtml = logo ? `<img src="${logo}" style="max-height:54px;max-width:220px;object-fit:contain;" />` : `<h2 style="margin:0;color:#162B55;">SuccessViews</h2>`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Salary Slip — ${expEsc(d.employeeName || "")}</title>
<style>*{box-sizing:border-box;font-family:Arial,Helvetica,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
body{margin:0;padding:32px;color:#1f2937;}.wrap{max-width:640px;margin:0 auto;border:1px solid #e5e7eb;border-radius:12px;padding:28px;}
.head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #eef2f7;padding-bottom:14px;margin-bottom:16px;}
.title{font-size:18px;font-weight:800;color:#162B55;}h3{margin:2px 0 0;font-size:13px;color:#64748b;font-weight:600;}
table{width:100%;border-collapse:collapse;margin-top:8px;font-size:14px;}td{padding:9px 4px;border-bottom:1px solid #f1f5f9;}
.r{text-align:right;}.pos{color:#15803d;}.neg{color:#b91c1c;}.net{font-size:17px;font-weight:800;color:#162B55;border-top:2px solid #e5e7eb;}
.meta{display:flex;gap:24px;flex-wrap:wrap;font-size:13px;color:#475569;margin-bottom:6px;}.meta b{color:#0f172a;}</style></head>
<body><div class="wrap">
<div class="head"><div>${logoHtml}</div><div style="text-align:right;"><div class="title">Salary Slip</div><h3>${expEsc(d.month || "")} ${expEsc(String(d.year || ""))}</h3></div></div>
<div class="meta"><div><b>${expEsc(d.employeeName || rec.clientName || "")}</b></div><div>ID: ${expEsc(d.employeeId || "")}</div><div>Dept: ${expEsc(d.department || "")}</div></div>
<div class="meta"><div>Payment Date: <b>${expEsc(rec.paymentDate || "")}</b></div><div>Status: <b>${expEsc(rec.paymentStatus || "Paid")}</b></div></div>
<table>${rows.join("")}<tr class="net"><td>Net Salary Paid</td><td class="r net">₹ ${inr(d.finalSalary != null ? d.finalSalary : rec.amount)}/-</td></tr></table>
<p style="margin-top:18px;font-size:11px;color:#94a3b8;text-align:center;">Computer-generated salary slip · SuccessViews</p>
</div><script>window.onload=function(){setTimeout(function(){window.focus();window.print();},350);};</script></body></html>`;
    const w = window.open("", "_blank");
    if (!w) return;
    w.document.open(); w.document.write(html); w.document.close();
  };

  const sectionBtn = (key, label) => (
    <button className={`sv-period-btn ${section === key ? "sv-period-btn--active" : ""}`} onClick={() => setSection(key)}>{label}</button>
  );
  const metaCell = (l, v) => (<div className="sv-meta-cell"><div className="sv-meta-label">{l}</div><div className="sv-meta-value">{v}</div></div>);

  return (
    <div className="sv-tab">
      <h2 className="sv-tab-title">Expense</h2>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", background: "#F1F5F9", border: "1px solid #E9EEF4", borderRadius: 12, padding: 5, marginBottom: 4 }}>
        {[
          { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard size={16} />, count: null, color: "#2563EB" },
          { key: "insertion", label: "Insertion Orders", icon: <Receipt size={16} />, count: io.length, color: "#0EA5E9" },
          { key: "payment", label: "Payment Received", icon: <CheckCircle2 size={16} />, count: pay.length, color: "#16A34A" },
          { key: "salary", label: "Salary & Freelancer", icon: <UsersIcon size={16} />, count: sal.length, color: "#F59E0B" },
          { key: "company", label: "Company Expenses", icon: <Building2 size={16} />, count: co.length, color: "#8B5CF6" },
        ].map((t) => {
          const active = section === t.key;
          return (
            <button key={t.key} onClick={() => setSection(t.key)}
              style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "9px 16px", borderRadius: 9, border: "none", cursor: "pointer",
                background: active ? "#fff" : "transparent", color: active ? "#162B55" : "#64748B", fontWeight: active ? 800 : 600, fontSize: 13.5,
                boxShadow: active ? `0 1px 3px rgba(15,23,42,0.10)` : "none", borderBottom: active ? `2px solid ${t.color}` : "2px solid transparent", transition: "all .15s" }}>
              <span style={{ color: t.color, display: "inline-flex" }}>{t.icon}</span>{t.label}
              {t.count != null && <span style={{ fontSize: 11, fontWeight: 800, minWidth: 20, textAlign: "center", padding: "1px 7px", borderRadius: 999,
                background: active ? `${t.color}1A` : "#E2E8F0", color: active ? t.color : "#64748B" }}>{t.count}</span>}
            </button>
          );
        })}
      </div>

      {/* ── Monthly dashboard (CA review) ── */}
      {section === "dashboard" && (() => {
        const dashKeys = monthKeys
          .filter((k) => (!fYear || k.slice(0, 4) === fYear) && (!fMonth || k.slice(5, 7) === fMonth));
        // The dashboard reports in INR (the standard reporting currency). Every record is converted
        // to INR — the final bank credit if entered, else the live conversion — and currencies are
        // never mixed on the INR charts. Original amounts drive the separate currency-wise chart.
        const scope = dashKeys.flatMap((k) => monthMap[k] || []);
        const isFree = (e) => e.type === "salary" && e.category === "Freelancer";
        const fPay = (e) => e.type === "payment_received", fEmp = (e) => e.type === "salary" && !isFree(e), fCo = (e) => e.type === "company";
        const inrSum = (f) => scope.filter(f).reduce((s, e) => s + (inrOf(e) || 0), 0);
        const incomeInr = inrSum(fPay), empSalInr = inrSum(fEmp), freeInr = inrSum(isFree), coInr = inrSum(fCo);
        const outInr = empSalInr + freeInr + coInr;
        const ordersBag = expBag(scope.filter(fPay)); // original per-currency amounts (for subtext + chart)
        const barData = dashKeys.slice().reverse().map((k) => {
          const list = monthMap[k];
          const s = (f) => Math.round(list.filter(f).reduce((a, e) => a + (inrOf(e) || 0), 0));
          return {
            label: (EXP_MONTHS[(+k.slice(5, 7)) - 1] || "").slice(0, 3) + " " + k.slice(2, 4),
            Orders: s(fPay), Salary: s(fEmp), Freelancer: s(isFree), Company: s(fCo),
          };
        });
        // Currency-wise payments — auto-detected from whatever original currencies were used.
        const currencyData = Object.entries(ordersBag).map(([currency, amount]) => ({ currency, amount: Math.round(amount) })).sort((a, b) => b.amount - a.amount);
        const donutData = [
          { name: "Employee Salary", value: Math.round(empSalInr), color: "#16A34A" },
          { name: "Freelancer", value: Math.round(freeInr), color: "#F59E0B" },
          { name: "Company", value: Math.round(coInr), color: "#8B5CF6" },
        ].filter((d) => d.value > 0);
        const card = (label, valueInr, color, sub) => (
          <div style={{ background: "#fff", border: "1px solid #E9EEF4", borderTop: `3px solid ${color}`, borderRadius: 12, padding: "14px 16px", minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: 0.3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>{formatINR(valueInr)}</div>
            {sub && <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{sub}</div>}
          </div>
        );
        return (
        <div className="sv-card">
          {/* ── Dashboard header: title + filters in one aligned row ── */}
          <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", paddingBottom: 14, borderBottom: "1px solid #F1F5F9" }}>

            {/* Left: title + active-filter chip */}
            <div style={{ flex: "1 1 180px", minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: "#162B55", whiteSpace: "nowrap" }}>
                Financial Summary
                {(fYear || fMonth) && (
                  <span style={{ marginLeft: 8, fontSize: 12.5, fontWeight: 700, color: "#2563EB", background: "#EFF6FF", border: "1px solid #BFDBFE", borderRadius: 6, padding: "2px 8px", verticalAlign: "middle" }}>
                    {fMonth ? EXP_MONTHS[(+fMonth) - 1] : ""}{fMonth && fYear ? " " : ""}{fYear || ""}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 11.5, color: "#94A3B8", marginTop: 2, fontWeight: 500 }}>All amounts reported in INR</div>
            </div>

            {/* Centre: month + year selects */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#F8FAFC", border: "1px solid #E9EEF4", borderRadius: 10, padding: "6px 10px" }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: "#94A3B8", whiteSpace: "nowrap" }}>Filter by</span>
              <select value={fMonth} onChange={(e) => setFMonth(e.target.value)}
                style={{ fontSize: 12.5, fontWeight: 600, color: "#334155", background: "transparent", border: "none", outline: "none", cursor: "pointer", padding: "2px 4px" }}>
                <option value="">All months</option>
                {EXP_MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}
              </select>
              <span style={{ color: "#D1D5DB", fontSize: 14 }}>|</span>
              <select value={fYear} onChange={(e) => setFYear(e.target.value)}
                style={{ fontSize: 12.5, fontWeight: 600, color: "#334155", background: "transparent", border: "none", outline: "none", cursor: "pointer", padding: "2px 4px" }}>
                <option value="">All years</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
              {(fYear || fMonth) && (
                <button onClick={() => { setFYear(""); setFMonth(""); }}
                  style={{ background: "none", border: "none", cursor: "pointer", color: "#94A3B8", fontSize: 14, lineHeight: 1, padding: "0 2px" }} title="Clear filters">✕</button>
              )}
            </div>

            {/* Right: export buttons */}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" }}>
              <button onClick={() => doExportLedger("csv")} disabled={expenses.length === 0}
                style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 600, color: "#475569", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 12px", cursor: "pointer", opacity: expenses.length === 0 ? 0.4 : 1 }}>
                <Download size={13} /> CSV
              </button>
              <button onClick={() => doExportLedger("excel")} disabled={expenses.length === 0}
                style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 600, color: "#475569", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 12px", cursor: "pointer", opacity: expenses.length === 0 ? 0.4 : 1 }}>
                <Download size={13} /> Excel
              </button>
            </div>
          </div>

          {monthKeys.length === 0 ? (
            <p className="sv-text-muted" style={{ padding: "24px 0", textAlign: "center" }}>No financial records yet. Records are created automatically when a Confirmation Order is downloaded, a salary is released, or a freelancer is paid — and you can add company expenses manually. If this stays empty after those actions, run <b>supabase/expenses-fix.sql</b> once in Supabase.</p>
          ) : dashKeys.length === 0 ? (
            <div style={{ textAlign: "center", padding: "32px 16px", color: "#64748B" }}>
              <div style={{ fontSize: 32 }}>📅</div>
              <p style={{ fontWeight: 700, color: "#334155", margin: "8px 0 2px" }}>No records for {fMonth ? EXP_MONTHS[(+fMonth) - 1] : ""}{fYear ? " " + fYear : ""}</p>
              <button className="sv-btn sv-btn--ghost" style={{ marginTop: 8 }} onClick={() => { setFYear(""); setFMonth(""); }}>Clear filters</button>
            </div>
          ) : (<>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, margin: "14px 0 4px" }}>
              {card("Payments Received (Income)", incomeInr, "#3B82F6", ordersBag && Object.keys(ordersBag).length ? `By currency: ${expFmtBag(ordersBag)}` : "Client payments")}
              {card("Employee Salary", empSalInr, "#16A34A", "Released payroll")}
              {card("Freelancer Payments", freeInr, "#F59E0B", "Contractors")}
              {card("Company Expenses", coInr, "#8B5CF6", "Operating costs")}
              {card("Total Outflow", outInr, "#DC2626", "Salary + Freelancer + Company")}
            </div>

            {/* Charts — all 3 in one row */}
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,5fr) minmax(0,3fr) minmax(0,2fr)", gap: 16, marginTop: 18, alignItems: "stretch" }}>

              {/* Col 1: Income vs Outflow */}
              <div style={{ background: "#fff", border: "1px solid #E9EEF4", borderRadius: 12, padding: "14px 16px", display: "flex", flexDirection: "column", minHeight: 300 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#162B55", marginBottom: 8 }}>Income vs Outflow by Month <span style={{ fontWeight: 600, color: "#64748B" }}>(INR)</span></div>
                <ResponsiveContainer width="100%" height={240}>
                  <BarChart data={barData} barGap={2} barCategoryGap="22%">
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={TICK} /><YAxis tick={TICK} width={64} tickFormatter={(v) => v >= 1000 ? "₹" + (v / 1000) + "k" : "₹" + v} />
                    <Tooltip {...TT} formatter={(v, n) => [formatINR(v), n]} />
                    <Legend {...LEG} />
                    <Bar dataKey="Orders" name="Payments Received" stackId="in" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="Salary" stackId="out" fill="#16A34A" />
                    <Bar dataKey="Freelancer" stackId="out" fill="#F59E0B" />
                    <Bar dataKey="Company" stackId="out" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Col 2: Outflow Composition donut */}
              <div style={{ background: "#fff", border: "1px solid #E9EEF4", borderRadius: 12, padding: "14px 16px", display: "flex", flexDirection: "column", minHeight: 300 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#162B55", marginBottom: 8 }}>Outflow Composition <span style={{ fontWeight: 600, color: "#64748B" }}>(INR)</span></div>
                {donutData.length === 0 ? (
                  <p className="sv-text-muted" style={{ fontSize: 12, textAlign: "center", margin: "auto" }}>No outflow yet.</p>
                ) : (
                  <ResponsiveContainer width="100%" height={240}>
                    <PieChart>
                      <Pie data={donutData} dataKey="value" nameKey="name" innerRadius={52} outerRadius={84} paddingAngle={2}>
                        {donutData.map((d, i) => <Cell key={i} fill={d.color} />)}
                      </Pie>
                      <Tooltip {...TT} formatter={(v, n) => [formatINR(v), n]} />
                      <Legend {...LEG} />
                    </PieChart>
                  </ResponsiveContainer>
                )}
              </div>

              {/* Col 3: Payments by Currency — compact premium list */}
              <div style={{ background: "#fff", border: "1px solid #E9EEF4", borderRadius: 12, padding: "16px 18px", display: "flex", flexDirection: "column", minHeight: 300 }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: "#162B55", marginBottom: 4 }}>By Currency</div>
                <div style={{ fontSize: 11, color: "#94A3B8", marginBottom: 14 }}>original amounts received</div>
                {currencyData.length === 0 ? (
                  <p className="sv-text-muted" style={{ fontSize: 12, textAlign: "center", margin: "auto" }}>No payments yet.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 14, flex: 1, justifyContent: "center" }}>
                    {currencyData.map((d, i) => {
                      const max = currencyData[0].amount;
                      const pct = max > 0 ? Math.round((d.amount / max) * 100) : 0;
                      const color = CHART_COLORS[i % CHART_COLORS.length];
                      return (
                        <div key={d.currency}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 5 }}>
                            <span style={{ fontSize: 12.5, fontWeight: 800, color: "#162B55", letterSpacing: 0.3 }}>{d.currency}</span>
                            <span style={{ fontSize: 12, fontWeight: 600, color: "#475569" }}>{Number(d.amount).toLocaleString("en-US")}</span>
                          </div>
                          <div style={{ height: 7, background: "#F1F5F9", borderRadius: 999, overflow: "hidden" }}>
                            <div style={{ height: 7, width: pct + "%", background: `linear-gradient(90deg, ${color}CC, ${color})`, borderRadius: 999, transition: "width .5s ease" }} />
                          </div>
                          <div style={{ fontSize: 10.5, color: "#94A3B8", marginTop: 3, textAlign: "right" }}>{pct}% of top</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div style={{ overflowX: "auto", marginTop: 12 }}>
              <table className="sv-table">
                <thead>
                  <tr><th>Month</th><th>Payments Received</th><th>Employee Salary</th><th>Freelancer</th><th>Company Exp.</th><th>Total Outflow</th><th>Txns</th></tr>
                </thead>
                <tbody>
                  {dashKeys.map((k) => {
                    const list = monthMap[k];
                    const s = (f) => list.filter(f).reduce((a, e) => a + (inrOf(e) || 0), 0);
                    const rev = s(fPay), emp = s(fEmp), fre = s(isFree), co = s(fCo);
                    return (
                      <tr key={k}>
                        <td style={{ fontWeight: 700 }}>{expMonthLabel(k)}</td>
                        <td style={{ color: "#2563EB", fontWeight: 600 }}>{formatINR(rev)}</td>
                        <td style={{ color: "#16A34A", fontWeight: 600 }}>{formatINR(emp)}</td>
                        <td style={{ color: "#B45309", fontWeight: 600 }}>{formatINR(fre)}</td>
                        <td style={{ color: "#7C3AED", fontWeight: 600 }}>{formatINR(co)}</td>
                        <td style={{ fontWeight: 700, color: "#DC2626" }}>{formatINR(emp + fre + co)}</td>
                        <td>{list.length}</td>
                      </tr>
                    );
                  })}
                  <tr style={{ borderTop: "2px solid #E2E8F0", background: "#F8FAFC" }}>
                    <td style={{ fontWeight: 800 }}>Grand Total</td>
                    <td style={{ fontWeight: 800 }}>{formatINR(incomeInr)}</td>
                    <td style={{ fontWeight: 800 }}>{formatINR(empSalInr)}</td>
                    <td style={{ fontWeight: 800 }}>{formatINR(freeInr)}</td>
                    <td style={{ fontWeight: 800 }}>{formatINR(coInr)}</td>
                    <td style={{ fontWeight: 800, color: "#DC2626" }}>{formatINR(outInr)}</td>
                    <td style={{ fontWeight: 800 }}>{scope.length}</td>
                  </tr>
                </tbody>
              </table>
              <p className="sv-text-muted" style={{ fontSize: 11, marginTop: 8 }}>All amounts are shown in INR (converted using the final bank credit when entered, otherwise the live exchange rate). Original currencies are preserved on each record and in the Payments-by-Currency chart. "Total Outflow" = Employee Salary + Freelancer + Company Expenses.</p>
            </div>
          </>)}
        </div>
        );
      })()}

      {/* ── List sections ── */}
      {section !== "dashboard" && (() => {
        const SEC = {
          insertion: { label: "Insertion Orders",          sub: "Order documents with attachments",              color: "#0EA5E9", icon: <Receipt size={15} /> },
          payment:   { label: "Payments Received",         sub: "Client income — reflected in dashboard",        color: "#16A34A", icon: <CheckCircle2 size={15} /> },
          salary:    { label: "Salary & Freelancer",       sub: "Auto-created when a salary or freelancer pay is released", color: "#F59E0B", icon: <UsersIcon size={15} /> },
          company:   { label: "Company Expenses",          sub: "Operating costs, manually logged",              color: "#8B5CF6", icon: <Building2 size={15} /> },
        };
        const sec = SEC[section] || SEC.company;
        const hasActiveFilter = search || fMonth || fYear || fCur || fStatus || fCat;
        const clearFilters = () => { setSearch(""); setFMonth(""); setFYear(""); setFCur(""); setFStatus(""); setFCat(""); };
        const selStyle = { fontSize: 12.5, fontWeight: 600, color: "#334155", background: "transparent", border: "none", outline: "none", cursor: "pointer", padding: "2px 4px" };
        return (
        <div className="sv-card">

          {/* ── Section header ── */}
          <div style={{ display: "flex", alignItems: "center", gap: 14, paddingBottom: 14, borderBottom: "1px solid #F1F5F9", flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flex: "1 1 200px", minWidth: 0 }}>
              <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 34, height: 34, borderRadius: 9, background: sec.color + "15", color: sec.color, flexShrink: 0 }}>{sec.icon}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#162B55" }}>{sec.label}
                  <span style={{ marginLeft: 8, fontSize: 12, fontWeight: 700, color: "#64748B", background: "#F1F5F9", borderRadius: 6, padding: "2px 8px" }}>{currentList.length}</span>
                </div>
                <div style={{ fontSize: 11.5, color: "#94A3B8", marginTop: 1 }}>{sec.sub}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto", flexWrap: "wrap" }}>
              <button onClick={doExportCSV} disabled={currentList.length === 0}
                style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 600, color: "#475569", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 12px", cursor: "pointer", opacity: currentList.length === 0 ? 0.4 : 1 }}>
                <Download size={13} /> CSV
              </button>
              <button onClick={doExportExcel} disabled={currentList.length === 0}
                style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 600, color: "#475569", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 12px", cursor: "pointer", opacity: currentList.length === 0 ? 0.4 : 1 }}>
                <Download size={13} /> Excel
              </button>
              {section === "insertion" && (
                <button onClick={openAddInsertion}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: "#fff", background: sec.color, border: "none", borderRadius: 8, padding: "7px 14px", cursor: "pointer" }}>
                  <Plus size={14} /> Add Order
                </button>
              )}
              {section === "payment" && (
                <button onClick={() => openAddIO("Received")}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: "#fff", background: sec.color, border: "none", borderRadius: 8, padding: "7px 14px", cursor: "pointer" }}>
                  <Plus size={14} /> Add Payment
                </button>
              )}
              {section === "company" && (
                <button onClick={openAddCompany}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: "#fff", background: sec.color, border: "none", borderRadius: 8, padding: "7px 14px", cursor: "pointer" }}>
                  <Plus size={14} /> Add Expense
                </button>
              )}
            </div>
          </div>

          {/* ── Filter bar ── */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0", flexWrap: "wrap" }}>
            {/* Search */}
            <div style={{ flex: "1 1 180px", minWidth: 160, position: "relative", display: "flex", alignItems: "center" }}>
              <SearchIcon size={13} style={{ position: "absolute", left: 10, color: "#94A3B8", pointerEvents: "none" }} />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search…"
                style={{ width: "100%", paddingLeft: 30, paddingRight: 10, height: 34, fontSize: 12.5, color: "#334155", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, outline: "none", boxSizing: "border-box" }} />
            </div>
            {/* Month / Year pill */}
            <div style={{ display: "flex", alignItems: "center", gap: 6, background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "0 10px", height: 34 }}>
              <select value={fMonth} onChange={(e) => setFMonth(e.target.value)} style={selStyle}>
                <option value="">All months</option>
                {EXP_MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}
              </select>
              <span style={{ color: "#D1D5DB" }}>|</span>
              <select value={fYear} onChange={(e) => setFYear(e.target.value)} style={selStyle}>
                <option value="">All years</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            {/* Currency */}
            <div style={{ display: "flex", alignItems: "center", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "0 10px", height: 34 }}>
              <select value={fCur} onChange={(e) => setFCur(e.target.value)} style={selStyle}>
                <option value="">Currency</option>
                {EXP_CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            {/* Status */}
            <div style={{ display: "flex", alignItems: "center", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "0 10px", height: 34 }}>
              <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} style={selStyle}>
                <option value="">Status</option>
                {["Paid", "Received", "Pending", "Partial", "Overdue"].map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            {/* Category — company only */}
            {section === "company" && (
              <div style={{ display: "flex", alignItems: "center", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "0 10px", height: 34 }}>
                <select value={fCat} onChange={(e) => setFCat(e.target.value)} style={selStyle}>
                  <option value="">Category</option>
                  {CO_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            )}
            {/* Clear */}
            {hasActiveFilter && (
              <button onClick={clearFilters}
                style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: "#64748B", background: "none", border: "1px solid #E2E8F0", borderRadius: 8, padding: "0 10px", height: 34, cursor: "pointer" }}>
                ✕ Clear
              </button>
            )}
          </div>

          {/* Payments Received — summary strip */}
          {section === "payment" && currentList.length > 0 && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 14 }}>
              <div style={{ borderRadius: 10, padding: "12px 16px", background: "#F0FDF4", border: "1px solid #BBF7D0" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#15803D", textTransform: "uppercase", letterSpacing: 0.4, display: "flex", alignItems: "center", gap: 5 }}><Wallet size={13} /> Total Received (INR)</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: "#14532D", marginTop: 4 }}>{formatINR(inrTotal(currentList))}</div>
                <div style={{ fontSize: 11, color: "#16A34A", marginTop: 2 }}>By currency: {expFmtBag(expBag(currentList))}</div>
              </div>
              <div style={{ borderRadius: 10, padding: "12px 16px", background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", textTransform: "uppercase", letterSpacing: 0.4 }}>Transactions</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: "#0f172a", marginTop: 4 }}>{currentList.length}</div>
              </div>
            </div>
          )}

          {currentList.length === 0 ? (
            <div style={{ textAlign: "center", padding: "38px 16px", color: "#64748B" }}>
              <div style={{ fontSize: 38 }}>{section === "insertion" ? "🧾" : section === "payment" ? "💰" : section === "salary" ? "👥" : "🏢"}</div>
              <p style={{ fontWeight: 700, color: "#334155", margin: "8px 0 2px" }}>No records</p>
              <p style={{ fontSize: 13, margin: 0 }}>{section === "insertion" ? "Add an insertion order (name + file)." : section === "payment" ? "Record your first payment received." : section === "company" ? "Add your first company expense." : "Records appear here automatically."}</p>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table className="sv-table sv-exp-table">
                {section === "insertion" && <thead><tr><th>Name</th><th>Date</th><th>File</th><th></th></tr></thead>}
                {section === "payment" && <thead><tr><th>Client</th><th>ID</th><th>Amount</th><th>Date</th><th>Invoice</th><th>Status</th><th></th></tr></thead>}
                {section === "salary" && <thead><tr><th>Name</th><th>Type</th><th>Dept</th><th>Month</th><th>Final Salary</th><th>Paid On</th><th>Status</th></tr></thead>}
                {section === "company" && <thead><tr><th>Title</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Date</th><th>Files</th><th>Status</th></tr></thead>}
                <tbody>
                  {currentList.map((e) => {
                    const d = e.details || {};
                    return (
                      <tr key={e.id} style={{ cursor: "pointer" }} onClick={() => openDetail(e)}>
                        {section === "insertion" && <>
                          <td style={{ fontWeight: 600 }}>{e.clientName || e.title || "—"}</td>
                          <td>{e.paymentDate ? fmtDate(e.paymentDate) : "—"}</td>
                          <td>{(() => { const files = (d.files && d.files.length) ? d.files : (d.invoiceUrl ? [{ url: d.invoiceUrl, name: d.invoiceName }] : []); if (!files.length) return "—"; return <a href={files[0].url} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} style={{ color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 4 }}><FileText size={13} /> {files.length > 1 ? `Show (${files.length})` : "Show"}</a>; })()}</td>
                          <td><button className="sv-del-icon" title="Delete" onClick={(ev) => { ev.stopPropagation(); setConfirmDel(e); }}><Trash2 size={15} /></button></td>
                        </>}
                        {section === "payment" && <>
                          <td style={{ fontWeight: 600 }}>{e.clientName || "—"}</td>
                          <td>{d.confirmationNo || e.contractOrder || "—"}</td>
                          <td style={{ fontWeight: 600, color: "#15803D" }}>
                            {inrOf(e) != null ? formatINR(inrOf(e)) : expMoney(e.amount, e.currency)}
                            {String(e.currency || "INR").toUpperCase() !== "INR" && (
                              <div style={{ fontSize: 10.5, color: "#94A3B8", fontWeight: 500 }} title={d.fxRate ? `Rate: 1 ${e.currency} = ₹${d.fxRate}` : ""}>
                                Original: {expMoney(e.amount, e.currency)}{d.fxDate ? ` · Converted ${fmtDate(d.fxDate)}` : (inrOf(e) == null ? " · conversion pending" : "")}
                              </div>
                            )}
                          </td>
                          <td>{e.paymentDate ? fmtDate(e.paymentDate) : "—"}</td>
                          <td>{d.invoiceUrl ? <a href={d.invoiceUrl} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} style={{ color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 4 }}><FileText size={13} /> Show</a> : (d.invoice || "—")}</td>
                          <td><span className={`sv-badge sv-badge--${(e.paymentStatus === "Received" ? "paid" : (e.paymentStatus || "pending")).toLowerCase()}`}>{e.paymentStatus || "Received"}</span></td>
                          <td><button className="sv-del-icon" title="Delete" onClick={(ev) => { ev.stopPropagation(); setConfirmDel(e); }}><Trash2 size={15} /></button></td>
                        </>}
                        {section === "salary" && (() => { const isFree = e.category === "Freelancer"; return <>
                          <td style={{ fontWeight: 600 }}>{d.employeeName || d.freelancerName || e.clientName || "—"}</td>
                          <td><span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, color: isFree ? "#B45309" : "#15803D", background: isFree ? "#FEF3C7" : "#DCFCE7" }}>{isFree ? "Freelancer" : "Employee"}</span></td>
                          <td>{d.department || (isFree ? d.company : "") || "—"}</td><td>{d.month || "—"} {d.year || ""}</td>
                          <td>{expMoney(e.amount, e.currency)}</td>
                          <td>{e.paymentDate ? fmtDate(e.paymentDate) : "—"}</td>
                          <td><span className="sv-badge sv-badge--completed">{e.paymentStatus || "Paid"}</span></td>
                        </>; })()}
                        {section === "company" && <>
                          <td style={{ fontWeight: 600 }}>{e.title || e.clientName || "—"}</td>
                          <td>{e.category || "—"}</td><td>{d.vendor || "—"}</td>
                          <td>{expMoney(e.amount, e.currency)}</td>
                          <td>{e.paymentDate ? fmtDate(e.paymentDate) : "—"}</td>
                          <td>{(() => { const files = (d.files && d.files.length) ? d.files : []; if (!files.length) return "—"; return <a href={files[0].url} target="_blank" rel="noreferrer" onClick={(ev) => ev.stopPropagation()} style={{ color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 4 }}><FileText size={13} /> {files.length > 1 ? `Show (${files.length})` : "Show"}</a>; })()}</td>
                          <td><span className={`sv-badge sv-badge--${(e.paymentStatus || "paid").toLowerCase()}`}>{e.paymentStatus || "Paid"}</span></td>
                        </>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        );
      })()}

      {/* ── Detail modal ── */}
      {detail && (
        <div className="sv-modal-overlay" onClick={() => setDetail(null)}>
          <div className="sv-modal" style={{ maxWidth: 600, maxHeight: "88vh", display: "flex", flexDirection: "column" }} onClick={(ev) => ev.stopPropagation()}>
            <div className="sv-modal-header" style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 10 }}>
              <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>{detail.title || detail.clientName || "Record"}</span>
              <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
                {detail.type !== "salary" && !editing && (
                  <button className="sv-edit-pencil" onClick={() => setEditing(true)} title="Edit this record"><Pencil size={13} /> Edit</button>
                )}
                <button className="sv-modal-close" onClick={() => setDetail(null)}>×</button>
              </div>
            </div>
            <div style={{ overflowY: "auto", padding: "16px 20px" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                {detail.type === "insertion_order" && (() => { const d = detail.details || {}; const files = (d.files && d.files.length) ? d.files : (d.invoiceUrl ? [{ url: d.invoiceUrl, name: d.invoiceName }] : []); return [
                  ["Name", detail.clientName || detail.title || "—"], ["Date", detail.paymentDate ? fmtDate(detail.paymentDate) : "—"],
                  [`Files (${files.length})`, files.length ? <span style={{ display: "grid", gap: 4 }}>{files.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noreferrer" style={{ color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 4 }}><FileText size={13} /> {f.name || "File " + (i + 1)}</a>)}</span> : "—"],
                  ["Notes", detail.notes || "—"],
                ].map(([l, v]) => metaCell(l, v)); })()}
                {detail.type === "payment_received" && (() => { const d = detail.details || {}; return [
                  ["Client", detail.clientName || "—"], ["ID / Confirmation No", d.confirmationNo || detail.contractOrder || "—"],
                  ["Original Amount", expMoney(detail.amount, detail.currency)], ["Original Currency", detail.currency || "—"],
                  ["Exchange Rate", d.fxRate ? `1 ${detail.currency} = ₹${d.fxRate}` : (String(detail.currency || "INR").toUpperCase() === "INR" ? "1.00" : "—")],
                  ["Auto-Converted (INR)", d.inrAmount != null ? formatINR(d.inrAmount) : (String(detail.currency || "INR").toUpperCase() === "INR" ? formatINR(detail.amount) : "pending")],
                  ["Third-Party / Conversion Fee", d.conversionFee != null && d.conversionFee !== "" ? expMoney(d.conversionFee, detail.currency) : "—"],
                  ["Final Received (INR)", formatINR(inrOf(detail))],
                  ["Conversion Date", d.fxDate ? fmtDate(d.fxDate) : "—"],
                  ["Payment Method", detail.paymentMethod || "—"],
                  ["Payment Date", detail.paymentDate ? fmtDate(detail.paymentDate) : "—"], ["Status", detail.paymentStatus || "—"],
                  ["Invoice", d.invoiceUrl ? <a href={d.invoiceUrl} target="_blank" rel="noreferrer" style={{ color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 4 }}><FileText size={13} /> {d.invoiceName || "View file"}</a> : (d.invoice || "—")],
                ].map(([l, v]) => metaCell(l, v)); })()}
                {detail.type === "salary" && (() => { const d = detail.details || {}; return [
                  ["Employee", d.employeeName || detail.clientName], ["Employee ID", d.employeeId || "—"],
                  ["Department", d.department || "—"], ["Period", `${d.month || ""} ${d.year || ""}`],
                  ["Fixed", expMoney(d.fixed, "INR")], ["Incentives", expMoney(d.incentiveTotal, "INR")],
                  ["Deductions", expMoney(d.deductionTotal, "INR")], ["Final Salary", expMoney(detail.amount, "INR")],
                  ["Payment Date", detail.paymentDate ? fmtDate(detail.paymentDate) : "—"], ["Status", detail.paymentStatus || "Paid"],
                ].map(([l, v]) => metaCell(l, v)); })()}
                {detail.type === "company" && (() => { const d = detail.details || {}; const files = (d.files && d.files.length) ? d.files : []; return [
                  ["Title", detail.title || detail.clientName], ["Category", detail.category || "—"],
                  ["Vendor", d.vendor || "—"], ["Amount", expMoney(detail.amount, detail.currency)],
                  ["Payment Date", detail.paymentDate ? fmtDate(detail.paymentDate) : "—"], ["Method", detail.paymentMethod || "—"],
                  ["Status", detail.paymentStatus || "—"], ["Currency", detail.currency || "—"],
                  ...(files.length ? [["Files", <span style={{ display: "grid", gap: 4 }}>{files.map((f, i) => <a key={i} href={f.url} target="_blank" rel="noreferrer" style={{ color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 4 }}><FileText size={13} /> {f.name || "File " + (i + 1)}</a>)}</span>]] : []),
                ].map(([l, v]) => metaCell(l, v)); })()}
              </div>

              {(detail.details || {}).editedAt && (
                <div style={{ marginTop: 10, display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: "#94A3B8", fontStyle: "italic" }}>
                  <Pencil size={11} /> Edited on {fmtDate((detail.details || {}).editedAt)}
                </div>
              )}

              {/* Editable fields — revealed only after clicking the pencil (Edit). */}
              {detailEdit && editing && (
                <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  {detail.type === "payment_received" && <>
                    <label style={lblS}>Client Name
                      <input className="sv-input" value={detailEdit.clientName} onChange={(e) => setDetailEdit((s) => ({ ...s, clientName: e.target.value }))} />
                    </label>
                    <label style={lblS}>ID / Confirmation No
                      <input className="sv-input" value={detailEdit.contractOrder} onChange={(e) => setDetailEdit((s) => ({ ...s, contractOrder: e.target.value }))} />
                    </label>
                    <label style={lblS}>Original Amount
                      <input className="sv-input" type="number" inputMode="decimal" value={detailEdit.amount} onChange={(e) => setDetailEdit((s) => ({ ...s, amount: e.target.value }))} />
                    </label>
                    <label style={lblS}>Currency
                      <input className="sv-input" list="exp-cur-list" value={detailEdit.currency} onChange={(e) => setDetailEdit((s) => ({ ...s, currency: e.target.value.toUpperCase() }))} />
                    </label>
                    <label style={lblS}>Exchange Rate (1 {detailEdit.currency || "USD"} = ₹?)
                      <input className="sv-input" type="number" inputMode="decimal" value={detailEdit.fxRate} onChange={(e) => setDetailEdit((s) => ({ ...s, fxRate: e.target.value }))} placeholder="e.g. 83.5" />
                    </label>
                    <label style={lblS}>Conversion Fee
                      <input className="sv-input" type="number" inputMode="decimal" value={detailEdit.conversionFee} onChange={(e) => setDetailEdit((s) => ({ ...s, conversionFee: e.target.value }))} placeholder="Third-party fee" />
                    </label>
                    <label style={lblS}>Final Received (INR)
                      <input className="sv-input" type="number" inputMode="decimal" value={detailEdit.finalInr} onChange={(e) => setDetailEdit((s) => ({ ...s, finalInr: e.target.value }))} placeholder="Actual bank credit in ₹" />
                    </label>
                    <label style={lblS}>Payment Method
                      <input className="sv-input" value={detailEdit.paymentMethod} onChange={(e) => setDetailEdit((s) => ({ ...s, paymentMethod: e.target.value }))} placeholder="e.g. Bank Transfer" />
                    </label>
                  </>}
                  <label style={lblS}>Month / Date
                    <input className="sv-input" type="date" value={detailEdit.paymentDate || ""} onChange={(e) => setDetailEdit((s) => ({ ...s, paymentDate: e.target.value }))} />
                  </label>
                  <label style={lblS}>Status
                    <select className="sv-select" value={detailEdit.paymentStatus} onChange={(e) => setDetailEdit((s) => ({ ...s, paymentStatus: e.target.value }))}>
                      {["", "Received", "Paid", "Pending", "Partial", "Overdue"].map((s) => <option key={s} value={s}>{s || "—"}</option>)}
                    </select>
                  </label>
                  <div style={{ gridColumn: "1 / -1" }}>
                    <label style={lblS}>Notes / Remarks
                      <textarea className="sv-input" rows={3} value={detailEdit.notes} onChange={(e) => setDetailEdit((s) => ({ ...s, notes: e.target.value }))} style={{ resize: "vertical" }} />
                    </label>
                  </div>
                  <p className="sv-text-muted" style={{ fontSize: 11, gridColumn: "1 / -1", margin: 0 }}>
                    {detail.type === "payment_received" ? "Edit the INR fields to correct the final bank credit. Changes reflect across all dashboard sections and charts." : "Changing the date moves this record to that month across the dashboard and charts."}
                  </p>
                </div>
              )}

              {/* Manage files on a saved Company Expense — add more or remove, saved instantly. */}
              {editing && detail.type === "company" && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#475569", marginBottom: 8 }}>Attachments</div>
                  <div style={{ display: "grid", gap: 6 }}>
                    {recFiles(detail).map((f, i) => (
                      <div key={i} className="sv-flex" style={{ alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 10px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8 }}>
                        <a href={f.url} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}><FileText size={13} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name || "File " + (i + 1)}</span></a>
                        <button type="button" className="sv-chip-btn sv-chip-btn--red" disabled={addFilesBusy} onClick={() => removeFileFromRecord(detail, i)}><X size={12} /> Remove</button>
                      </div>
                    ))}
                  </div>
                  <label className="sv-btn sv-btn--ghost" style={{ cursor: "pointer", margin: "8px 0 0" }}>
                    <Plus size={14} /> {addFilesBusy ? "Uploading…" : "Add files"}
                    <input type="file" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx" style={{ display: "none" }} disabled={addFilesBusy} onChange={(e) => addFilesToRecord(detail, e.target.files)} />
                  </label>
                </div>
              )}

              {/* Manage files on a saved Insertion Order — add more or remove, saved instantly. */}
              {editing && detail.type === "insertion_order" && (
                <div style={{ marginTop: 16 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#475569", marginBottom: 8 }}>Files</div>
                  <div style={{ display: "grid", gap: 6 }}>
                    {recFiles(detail).map((f, i) => (
                      <div key={i} className="sv-flex" style={{ alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 10px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8 }}>
                        <a href={f.url} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}><FileText size={13} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name || "File " + (i + 1)}</span></a>
                        <button type="button" className="sv-chip-btn sv-chip-btn--red" disabled={addFilesBusy} onClick={() => removeFileFromRecord(detail, i)}><X size={12} /> Remove</button>
                      </div>
                    ))}
                  </div>
                  <label className="sv-btn sv-btn--ghost" style={{ cursor: "pointer", margin: "8px 0 0" }}>
                    <Plus size={14} /> {addFilesBusy ? "Uploading…" : "Add more files"}
                    <input type="file" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx" style={{ display: "none" }} disabled={addFilesBusy} onChange={(e) => addFilesToRecord(detail, e.target.files)} />
                  </label>
                </div>
              )}
            </div>
            <div className="sv-flex sv-justify-between" style={{ padding: "12px 20px", borderTop: "1px solid #F1F5F9", flexShrink: 0, alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <button className="sv-btn sv-btn--danger" onClick={() => setConfirmDel(detail)}><Trash2 size={14} /> Delete</button>
              <div className="sv-flex sv-gap-sm" style={{ flexWrap: "wrap" }}>
                {detail.type === "salary" && <button className="sv-btn sv-btn--ghost" onClick={() => downloadSlip(detail)}><FileText size={15} /> Download Slip</button>}
                {detail.type === "company" && <button className="sv-btn sv-btn--ghost" onClick={() => openEditCompany(detail)}><Pencil size={14} /> Edit full record</button>}
                {editing
                  ? <button className="sv-btn sv-btn--primary" onClick={async () => { await saveDetailEdit(); setEditing(false); }} disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
                  : detail.type !== "salary" && <button className="sv-btn sv-btn--ghost" onClick={() => setEditing(true)}><Pencil size={14} /> Edit</button>}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Company add/edit modal ── */}
      {form && (
        <div className="sv-modal-overlay" onClick={() => setForm(null)}>
          <div className="sv-modal" style={{ maxWidth: 620, maxHeight: "88vh", display: "flex", flexDirection: "column" }} onClick={(ev) => ev.stopPropagation()}>
            <div className="sv-modal-header" style={{ flexShrink: 0 }}>
              <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>{isNew ? "Add Company Expense" : "Edit Expense"}</span>
              <button className="sv-modal-close" onClick={() => setForm(null)}>×</button>
            </div>
            <div style={{ overflowY: "auto", padding: "16px 20px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <label style={lblS}>Expense Title *<input className="sv-input" value={form.title} onChange={(e) => updF("title", e.target.value)} placeholder="e.g. Office Rent — July" /></label>
              <label style={lblS}>Category
                <select className="sv-select" value={catMode === "custom" ? "__custom__" : form.category}
                  onChange={(e) => { if (e.target.value === "__custom__") { setCatMode("custom"); updF("category", ""); } else { setCatMode("list"); updF("category", e.target.value); } }}>
                  {CO_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  <option value="__custom__">➕ Custom / type your own…</option>
                </select>
                {catMode === "custom" && <input className="sv-input" style={{ marginTop: 8 }} autoFocus value={form.category} onChange={(e) => updF("category", e.target.value)} placeholder="Type a custom category" />}
              </label>
              <label style={lblS}>Amount<input className="sv-input" type="number" value={form.amount} onChange={(e) => updF("amount", e.target.value)} placeholder="0.00" /></label>
              <label style={lblS}>Currency
                <OtherSelect value={form.currency} onChange={(v) => updF("currency", v)} options={EXP_CURRENCIES} placeholder="Select currency…" inputPlaceholder="Currency code (e.g. SGD)" />
              </label>
              <label style={lblS}>Payment Date<input className="sv-input" type="date" value={form.paymentDate || ""} onChange={(e) => updF("paymentDate", e.target.value)} /></label>
              <label style={lblS}>Payment Method
                <OtherSelect value={form.paymentMethod} onChange={(v) => updF("paymentMethod", v)} options={EXP_METHODS} placeholder="Select method…" inputPlaceholder="Enter payment method" />
              </label>
              <label style={lblS}>Vendor<input className="sv-input" value={(form.details || {}).vendor || ""} onChange={(e) => updFDetail("vendor", e.target.value)} placeholder="Vendor / payee" /></label>
              <label style={lblS}>Payment Status
                <select className="sv-select" value={form.paymentStatus} onChange={(e) => updF("paymentStatus", e.target.value)}>{["Paid", "Pending", "Partial", "Overdue"].map((s) => <option key={s} value={s}>{s}</option>)}</select>
              </label>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={lblS}>Notes / Remarks<textarea className="sv-input" rows={3} value={form.notes} onChange={(e) => updF("notes", e.target.value)} style={{ resize: "vertical" }} /></label>
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#475569", marginBottom: 6 }}>Attachments <span style={{ color: "#94A3B8", fontWeight: 500 }}>(optional — receipts, invoices, screenshots)</span></div>
                <label className="sv-btn sv-btn--ghost" style={{ cursor: "pointer", margin: 0 }}>
                  <Plus size={14} /> {coUploading ? "Uploading…" : ((form.details || {}).files || []).length ? "Add more files" : "Attach files"}
                  <input type="file" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx" style={{ display: "none" }} disabled={coUploading} onChange={(e) => uploadCompanyFiles(e.target.files)} />
                </label>
                {((form.details || {}).files || []).length > 0 && (
                  <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                    {((form.details || {}).files || []).map((f, i) => (
                      <div key={i} className="sv-flex" style={{ alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 10px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8 }}>
                        <a href={f.url} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}><FileText size={13} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name || "File " + (i + 1)}</span></a>
                        <button type="button" className="sv-chip-btn sv-chip-btn--red" onClick={() => removeCompanyFile(i)}><X size={12} /> Remove</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="sv-flex sv-justify-between" style={{ padding: "12px 20px", borderTop: "1px solid #F1F5F9", flexShrink: 0, alignItems: "center" }}>
              <span className="sv-text-muted" style={{ fontSize: 12 }}>* Title is required</span>
              <div className="sv-flex sv-gap-sm">
                <button className="sv-btn sv-btn--ghost" onClick={() => setForm(null)}>Cancel</button>
                <button className="sv-btn sv-btn--primary" onClick={saveCompany} disabled={saving || !form.title.trim()}>{saving ? "Saving…" : isNew ? "Add" : "Save"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Insertion Order (name + mandatory file) modal ── */}
      {insForm && (
        <div className="sv-modal-overlay" onClick={() => setInsForm(null)}>
          <div className="sv-modal" style={{ maxWidth: 520 }} onClick={(ev) => ev.stopPropagation()}>
            <div className="sv-modal-header">
              <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>Add Insertion Order</span>
              <button className="sv-modal-close" onClick={() => setInsForm(null)}>×</button>
            </div>
            <div style={{ padding: "16px 20px", display: "grid", gap: 14 }}>
              <label style={lblS}>Name *<input className="sv-input" value={insForm.clientName} onChange={(e) => updIns("clientName", e.target.value)} placeholder="Client / order name" /></label>
              <label style={lblS}>Date<input className="sv-input" type="date" value={insForm.paymentDate} onChange={(e) => updIns("paymentDate", e.target.value)} /></label>
              <label style={lblS}>Attach Files * <span style={{ color: "#94A3B8", fontWeight: 500 }}>(you can add multiple)</span>
                <div className="sv-flex sv-gap-sm" style={{ alignItems: "center", flexWrap: "wrap" }}>
                  <label className="sv-btn sv-btn--ghost" style={{ cursor: "pointer", margin: 0 }}>
                    <Plus size={14} /> {insUploading ? "Uploading…" : (insForm.files || []).length ? "Add more files" : "Choose files"}
                    <input type="file" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx" style={{ display: "none" }} disabled={insUploading} onChange={(e) => uploadInsertionFiles(e.target.files)} />
                  </label>
                </div>
                {(insForm.files || []).length > 0 && (
                  <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                    {(insForm.files || []).map((f, i) => (
                      <div key={i} className="sv-flex" style={{ alignItems: "center", justifyContent: "space-between", gap: 8, padding: "6px 10px", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8 }}>
                        <a href={f.url} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}><FileText size={13} /> <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.name || "File " + (i + 1)}</span></a>
                        <button type="button" className="sv-chip-btn sv-chip-btn--red" onClick={() => removeInsertionFile(i)}><X size={12} /> Remove</button>
                      </div>
                    ))}
                  </div>
                )}
              </label>
              <label style={lblS}>Notes / Remarks<textarea className="sv-input" rows={2} value={insForm.notes} onChange={(e) => updIns("notes", e.target.value)} style={{ resize: "vertical" }} /></label>
            </div>
            <div className="sv-flex sv-justify-between" style={{ padding: "12px 20px", borderTop: "1px solid #F1F5F9", alignItems: "center" }}>
              <span className="sv-text-muted" style={{ fontSize: 12 }}>* Name and at least one file are required</span>
              <div className="sv-flex sv-gap-sm">
                <button className="sv-btn sv-btn--ghost" onClick={() => setInsForm(null)}>Cancel</button>
                <button className="sv-btn sv-btn--primary" onClick={saveInsertion} disabled={insSaving || insUploading || !insForm.clientName.trim() || !(insForm.files || []).length}>{insSaving ? "Saving…" : "Save"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Payment Received (income) modal ── */}
      {ioForm && (
        <div className="sv-modal-overlay" onClick={() => setIoForm(null)}>
          <div className="sv-modal" style={{ maxWidth: 640, maxHeight: "88vh", display: "flex", flexDirection: "column" }} onClick={(ev) => ev.stopPropagation()}>
            <div className="sv-modal-header" style={{ flexShrink: 0 }}>
              <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>Record Payment Received</span>
              <button className="sv-modal-close" onClick={() => setIoForm(null)}>×</button>
            </div>
            <div style={{ overflowY: "auto", padding: "16px 20px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              <label style={lblS}>Client Name *<input className="sv-input" value={ioForm.clientName} onChange={(e) => updIO("clientName", e.target.value)} placeholder="Client / company" /></label>
              <label style={lblS}>ID *<input className="sv-input" value={ioForm.id} onChange={(e) => updIO("id", e.target.value)} placeholder="ID / confirmation no" /></label>
              <label style={lblS}>Price *<input className="sv-input" type="number" value={ioForm.amount} onChange={(e) => updIO("amount", e.target.value)} placeholder="0.00" /></label>
              <label style={lblS}>Currency
                <OtherSelect value={ioForm.currency} onChange={(v) => updIO("currency", v)} options={EXP_CURRENCIES} placeholder="Select currency…" inputPlaceholder="Currency code (e.g. SGD)" />
              </label>
              <label style={lblS}>Month / Date<input className="sv-input" type="date" value={ioForm.paymentDate} onChange={(e) => updIO("paymentDate", e.target.value)} /></label>
              <label style={lblS}>Status
                <select className="sv-select" value={ioForm.paymentStatus} onChange={(e) => updIO("paymentStatus", e.target.value)}>{["Received", "Pending", "Partial", "Overdue"].map((s) => <option key={s} value={s}>{s}</option>)}</select>
              </label>
              <label style={lblS}>Payment Method
                <OtherSelect value={ioForm.paymentMethod || ""} onChange={(v) => updIO("paymentMethod", v)} options={EXP_METHODS} placeholder="Select method…" inputPlaceholder="Enter payment method" />
              </label>
              <label style={lblS}>Invoice No. / Link (optional)<input className="sv-input" value={ioForm.invoice} onChange={(e) => updIO("invoice", e.target.value)} placeholder="Invoice number or URL" /></label>
              <label style={lblS}>Third-Party / Conversion Fee <span style={{ color: "#94A3B8", fontWeight: 500 }}>(optional)</span>
                <input className="sv-input" type="number" value={ioForm.conversionFee} onChange={(e) => updIO("conversionFee", e.target.value)} placeholder="Fee charged by the payment app" />
              </label>
              <label style={lblS}>Final Received (INR) <span style={{ color: "#94A3B8", fontWeight: 500 }}>(actual bank credit)</span>
                <input className="sv-input" type="number" value={ioForm.finalInr} onChange={(e) => updIO("finalInr", e.target.value)} placeholder="Exact INR credited to bank" />
                <span className="sv-text-muted" style={{ fontSize: 11 }}>If set, this is used as the final INR everywhere (overrides auto-conversion).</span>
              </label>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={lblS}>Attach Invoice / File (optional)
                  <div className="sv-flex sv-gap-sm" style={{ alignItems: "center", flexWrap: "wrap" }}>
                    <label className="sv-btn sv-btn--ghost" style={{ cursor: "pointer", margin: 0 }}>
                      <Plus size={14} /> {ioUploading ? "Uploading…" : "Choose file"}
                      <input type="file" accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx" style={{ display: "none" }} disabled={ioUploading} onChange={(e) => uploadInvoiceFile(e.target.files && e.target.files[0])} />
                    </label>
                    {ioForm.invoiceUrl && <a href={ioForm.invoiceUrl} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: "#2563EB", display: "inline-flex", alignItems: "center", gap: 4 }}><FileText size={13} /> {ioForm.invoiceName || "View file"}</a>}
                    {ioForm.invoiceUrl && <button type="button" className="sv-chip-btn sv-chip-btn--red" onClick={() => setIoForm((f) => ({ ...f, invoiceUrl: "", invoiceName: "" }))}><X size={12} /> Remove</button>}
                  </div>
                </label>
              </div>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={lblS}>Notes / Remarks<textarea className="sv-input" rows={2} value={ioForm.notes} onChange={(e) => updIO("notes", e.target.value)} style={{ resize: "vertical" }} /></label>
              </div>
            </div>
            <div className="sv-flex sv-justify-between" style={{ padding: "12px 20px", borderTop: "1px solid #F1F5F9", flexShrink: 0, alignItems: "center" }}>
              <span className="sv-text-muted" style={{ fontSize: 12 }}>* Client name, ID and price required · any currency</span>
              <div className="sv-flex sv-gap-sm">
                <button className="sv-btn sv-btn--ghost" onClick={() => setIoForm(null)}>Cancel</button>
                <button className="sv-btn" style={{ background: "#16A34A", color: "#fff", border: "none" }} onClick={saveIO} disabled={ioSaving || ioUploading || !ioForm.clientName.trim() || !ioForm.id.trim() || !(+ioForm.amount > 0)}>{ioSaving ? "Saving…" : "Save"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Delete confirm ── */}
      {confirmDel && (
        <div className="sv-modal-overlay" onClick={() => setConfirmDel(null)}>
          <div className="sv-modal" style={{ maxWidth: 380 }} onClick={(ev) => ev.stopPropagation()}>
            <div className="sv-modal-header">
              <span className="sv-text-navy sv-font-800" style={{ fontSize: 15 }}>Delete record?</span>
              <button className="sv-modal-close" onClick={() => setConfirmDel(null)}>×</button>
            </div>
            <div style={{ padding: "16px 20px", fontSize: 13.5, color: "#475569" }}>
              This permanently removes <strong>{confirmDel.title || confirmDel.clientName || "this record"}</strong>. This cannot be undone.
            </div>
            <div className="sv-flex sv-justify-between" style={{ padding: "12px 20px", borderTop: "1px solid #F1F5F9" }}>
              <button className="sv-btn sv-btn--ghost" onClick={() => setConfirmDel(null)}>Cancel</button>
              <button className="sv-btn sv-btn--danger" onClick={doDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const lblS = { display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, fontWeight: 600, color: "#475569" };

/* ───────────────────────────────────────────────────────────────
 * DesignsTab — Admin Design Management (Phase 1: project tracking).
 * Create/list/search magazine design projects, assign a designer,
 * drive the status workflow, and see live stats. File uploads,
 * the Designer dashboard, versioning, revisions, notifications and
 * the timeline come in later phases. Reuses existing .sv-* styles.
 * ──────────────────────────────────────────────────────────────*/
const STEPS = [
  { key: "Draft", label: "Draft", color: "#64748B" },
  { key: "Sample Design", label: "Sample Design", color: "#7C3AED" },
  { key: "Client Review", label: "Client Review", color: "#0EA5E9" },
  { key: "Final CP/CS", label: "Final CP/CS", color: "#8B5CF6" },
  { key: "Index Page", label: "Index Page", color: "#0891B2" },
  { key: "Magazine", label: "Magazine", color: "#4F46E5" },
  { key: "Final Review", label: "Final Review", color: "#D97706" },
  { key: "Completed", label: "Completed", color: "#16A34A" },
];
const STEP_KEYS = STEPS.map((x) => x.key);
const STEP_ALIAS = {
  "Pending": "Draft", "Draft Started": "Draft", "Draft": "Draft", "Draft Sent": "Draft",
  "Cover Design": "Sample Design", "Cover Ready": "Sample Design", "Sample": "Sample Design", "Sample Ready": "Sample Design", "Sample Design": "Sample Design",
  "Admin Review": "Client Review", "Sent to Client": "Client Review", "Client Review": "Client Review",
  "Final CP/CS": "Final CP/CS", "CP/CS Review": "Final CP/CS",
  "Index Page": "Index Page", "Index Approval": "Index Page",
  "Content Designing": "Magazine", "Final Magazine": "Magazine", "Final Design Ready": "Magazine", "Final Uploaded": "Magazine", "Magazine": "Magazine",
  "Admin Final Review": "Final Review", "Final Review": "Final Review",
  "Revision Required": "Sample Design",
  "Approved": "Completed", "Completed": "Completed",
};
const stepOf = (st) => STEP_ALIAS[st] || (STEP_KEYS.includes(st) ? st : "Draft");
const stepIndex = (st) => STEP_KEYS.indexOf(stepOf(st));
const DESIGN_STATUSES = STEP_KEYS;
const canonicalStage = (st) => stepOf(st);
const designProgress = (st) => { const i = stepIndex(st); return i < 0 ? 0 : Math.round((i / (STEP_KEYS.length - 1)) * 100); };
const designStatusStyle = (s) => { const st = STEPS.find((x) => x.key === stepOf(s)) || STEPS[0]; return { bg: st.color + "1A", fg: st.color }; };
const DESIGN_PRIORITIES = ["High", "Medium", "Low"];
const DESIGN_BLANK = { clientName: "", companyName: "", magazineName: "", edition: "", dueDate: "", priority: "Medium", assignedDesigner: "", assignedDesignerName: "", status: "Draft", instructions: "", internalNotes: "" };
const designPriorityStyle = (p) => ({
  "High": { bg: "#FEE2E2", fg: "#B91C1C" },
  "Medium": { bg: "#FEF3C7", fg: "#B45309" },
  "Low": { bg: "#DCFCE7", fg: "#15803D" },
}[p] || { bg: "#F1F5F9", fg: "#475569" });

const STEP_OWNER = { "Draft": "Admin", "Sample Design": "Designer", "Client Review": "Admin", "Final CP/CS": "Designer", "Index Page": "Admin", "Magazine": "Designer", "Final Review": "Admin", "Completed": "" };

// Message screenshots: stored in activity.meta as a JSON array of URLs (or a bare URL for old rows).
const parseMsgImgs = (meta) => { const mm = meta || ""; if (!mm) return []; if (mm[0] === "[") { try { return (JSON.parse(mm) || []).filter(Boolean); } catch (e) { return []; } } return /^https?:\/\//.test(mm) ? [mm] : []; };

export function DesignsTab({ setProjectHold, setProjectPriority, designProjects = [], addDesignProject, updateDesignProject, deleteDesignProject, employees = [], designFiles = [], uploadDesignFile, deleteDesignFile, designActivity = [], changeProjectStatus, requestRevision, designWork = [], saveDesignWork, pushNotification, captureExpense, designArchive = [], saveDesignArchive, addProjectComment, uploadMessageImage, brandDomains = [], saveBrandDomains, designExtra = { drafts: [], folders: {}, links: {}, fileFolders: {}, acks: {}, seen: {} }, releaseDesign, acknowledgeDesign, markDesignSeen, addDesignFolder, deleteDesignFolder, addDesignLink, deleteDesignLink }) {
  const [search, setSearch] = useState("");
  const [fStatus, setFStatus] = useState("");
  const [fPriority, setFPriority] = useState("");
  const [fDesigner, setFDesigner] = useState("");
  const [sort, setSort] = useState("updated");
  const [view, setView] = useState("projects");
  const [payDesigner, setPayDesigner] = useState("");
  const [paySearch, setPaySearch] = useState("");
  const [payOpen, setPayOpen] = useState(null); // project id whose cost sheet is open
  const [payComment, setPayComment] = useState("");
  const [flowAsk, setFlowAsk] = useState(null); // { message, onYes, onNo }
  const [showArchived, setShowArchived] = useState(false);
  const [menuOpen, setMenuOpen] = useState(null);
  const [priPopup, setPriPopup] = useState(null); // { name, priority, kind } — popup-style notification
  const priPopupTimer = useRef(null);
  const [archiveAsk, setArchiveAsk] = useState(null); // { project, mode }
  const [archiveReason, setArchiveReason] = useState("");
  const [openKeys, setOpenKeys] = useState(() => new Set());
  const [fmSearch, setFmSearch] = useState("");
  const [convoText, setConvoText] = useState("");
  const [convoImgs, setConvoImgs] = useState([]);   // pending screenshots (multiple)
  const [convoSending, setConvoSending] = useState(false);
  const addConvoFiles = (files) => { const imgs = [...(files || [])].filter((f) => f && f.type && f.type.startsWith("image/")); if (imgs.length) setConvoImgs((p) => [...p, ...imgs]); };
  const onConvoPaste = (e) => { const items = (e.clipboardData && e.clipboardData.items) || []; const files = []; for (const it of items) { if (it.kind === "file") { const f = it.getAsFile(); if (f && f.type.startsWith("image/")) files.push(f); } } if (files.length) { e.preventDefault(); addConvoFiles(files); } };
  const removeConvoImg = (i) => setConvoImgs((p) => p.filter((_, idx) => idx !== i));
  const ask = (message, onYes, onNo) => setFlowAsk({ message, onYes, onNo });
  const [form, setForm] = useState(null);
  const [isNew, setIsNew] = useState(false);
  const [detail, setDetail] = useState(null);
  const [confirmDel, setConfirmDel] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadKind, setUploadKind] = useState("draft");
  const [uploading, setUploading] = useState(false);
  const [revComment, setRevComment] = useState("");
  const fileRef = useRef(null);
  const KIND_LABELS = { draft: "Draft", reference: "Client Draft", images: "Images", sample: "Sample", cp: "Cover Page", cs: "Cover Story", index: "Index Page", magazine: "Magazine", revised: "Revised", final: "Final" };
  const fmtSize = (b) => (!b ? "" : b < 1024 ? b + " B" : b < 1048576 ? (b / 1024).toFixed(0) + " KB" : (b / 1048576).toFixed(1) + " MB");
  const [dragOver, setDragOver] = useState(false);
  const [uploadFolder, setUploadFolder] = useState(""); // target custom folder id
  const [newFolder, setNewFolder] = useState("");
  const [openFolders, setOpenFolders] = useState({}); // collapsed by default
  const toggleFolder = (id) => setOpenFolders((o) => ({ ...o, [id]: !o[id] }));
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const isDraftFile = (id) => (designExtra.drafts || []).includes(id);
  // ── Designer file updates: anything the designer has submitted (released) that is newer than the
  //    admin's last acknowledgement for that project stays flagged NEW until the admin acknowledges. ──
  const isDesignerFile = (f) => !!f.uploadedByName && f.uploadedByName !== "Admin";
  const ackTsFor = (pid) => { const a = designExtra.acks || {}; return a[`admin:${pid}`] || a[pid] || ""; };
  const newFilesFor = (pid) => {
    const ack = ackTsFor(pid);
    return (designFiles || []).filter((f) => f.projectId === pid && isDesignerFile(f) && !isDraftFile(f.id) && String(f.createdAt || "") > String(ack));
  };
  const isNewFile = (f) => isDesignerFile(f) && !isDraftFile(f.id) && String(f.createdAt || "") > String(ackTsFor(f.projectId));
  // ── Domains / Brands: admin-configured colour + logo, applied to projects by companyName ──
  const brandFor = (name) => { const n = String(name || "").trim().toLowerCase(); return (brandDomains || []).find((b) => String(b.name || "").trim().toLowerCase() === n) || null; };
  const hexToRgba = (hex, a) => { const h = String(hex || "").replace("#", ""); if (h.length !== 6) return `rgba(100,116,139,${a})`; const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16); return `rgba(${r},${g},${b},${a})`; };
  const brandStyle = (name) => { const b = brandFor(name); if (b && b.color) return { solid: b.color, bg: hexToRgba(b.color, 0.12), fg: b.color }; return domainColor(name); };
  const brandZoom = (name) => { const b = brandFor(name); return (b && b.logoZoom) || 120; };
  const brandLogoStyle = (name) => ({ width: "100%", height: "100%", objectFit: "contain", transform: `scale(${brandZoom(name) / 100})` });
  const [brandMgr, setBrandMgr] = useState(false);
  const [brandRows, setBrandRows] = useState([]);
  const [brandSaving, setBrandSaving] = useState(false);
  const [designNotifOpen, setDesignNotifOpen] = useState(false);
  const notifAgo = (ts) => { const s = Math.floor((Date.now() - new Date(ts).getTime()) / 1000); if (s < 60) return "just now"; const m = Math.floor(s / 60); if (m < 60) return m + "m ago"; const h = Math.floor(m / 60); if (h < 24) return h + "h ago"; return new Date(ts).toLocaleDateString(); };
  const openBrandMgr = () => { setBrandRows((brandDomains || []).map((b) => ({ ...b }))); setBrandMgr(true); };
  const addBrandRow = () => setBrandRows((r) => [...r, { id: `br${Date.now()}`, name: "", website: "", color: "#2563EB", logo: "", logoZoom: 120 }]);
  const updBrandRow = (i, patch) => setBrandRows((r) => r.map((b, idx) => (idx === i ? { ...b, ...patch } : b)));
  const delBrandRow = (i) => setBrandRows((r) => r.filter((_, idx) => idx !== i));
  const onBrandLogo = (i, e) => { const file = e.target.files && e.target.files[0]; if (!file) return; const rd = new FileReader(); rd.onload = () => updBrandRow(i, { logo: rd.result }); rd.readAsDataURL(file); e.target.value = ""; };
  const saveBrands = async () => { setBrandSaving(true); const clean = brandRows.filter((b) => (b.name || "").trim()).map((b) => ({ ...b, name: b.name.trim() })); if (saveBrandDomains) await saveBrandDomains(clean); setBrandSaving(false); setBrandMgr(false); };
  // uploadKind holds a stage kind (e.g. "reference") OR a custom folder token "cf:<folderId>".
  const uploadOne = async (file) => {
    if (!file || !detail) return;
    setUploading(true);
    let kind = uploadKind, folderId = "";
    if (String(uploadKind).startsWith("cf:")) { folderId = uploadKind.slice(3); kind = "other"; }
    await uploadDesignFile(detail.id, kind, file, "Admin", folderId);
    setUploading(false);
  };
  // "➕ New folder…" in the Upload-into dropdown → prompt, create it, then select it.
  const handleUploadDest = async (e) => {
    const v = e.target.value;
    if (v === "__new__") {
      const name = (window.prompt("New folder name:") || "").trim();
      if (name && detail && addDesignFolder) { const id = await addDesignFolder(detail.id, name, "admin"); if (id) setUploadKind("cf:" + id); }
      return;
    }
    setUploadKind(v);
  };
  // Auto-expand any folder that holds an unacknowledged NEW designer file, so updated files are
  // never hidden inside a collapsed folder when the admin opens the project.
  useEffect(() => {
    if (!detail) return;
    const ff = designExtra.fileFolders || {};
    const openIds = {};
    newFilesFor(detail.id).forEach((f) => { const fid = ff[f.id]; if (fid) openIds[fid] = true; });
    if (Object.keys(openIds).length) setOpenFolders((o) => ({ ...o, ...openIds }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail && detail.id, designExtra.acks, designFiles.length]);
  const onUploadFile = async (e) => { const files = [...(e.target.files || [])]; for (const fl of files) await uploadOne(fl); if (fileRef.current) fileRef.current.value = ""; setUploadFolder(""); };
  const onDropFiles = async (e) => { e.preventDefault(); setDragOver(false); const files = [...((e.dataTransfer && e.dataTransfer.files) || [])]; for (const fl of files) await uploadOne(fl); setUploadFolder(""); };

  const todayISO = new Date().toISOString().slice(0, 10);
  const isOverdue = (p) => p.dueDate && p.dueDate < todayISO && p.status !== "Completed";

  const archivedIds = new Set((designArchive || []).map((a) => a.id));
  const archivedProjects = designProjects.filter((p) => archivedIds.has(p.id));
  // Design-section notification feed (admin) — from shared data (designer messages, status changes,
  // released designer files). Reliable across devices; unread = anything newer than "last seen".
  const designFeed = (() => {
    const nameOf = {}; (designProjects || []).forEach((p) => { nameOf[p.id] = p.clientName; });
    const live = new Set((designProjects || []).filter((p) => !archivedIds.has(p.id)).map((p) => p.id));
    const ev = [];
    (designActivity || []).forEach((a) => {
      if (!live.has(a.projectId) || a.actorRole === "admin") return;
      if (!["message", "status", "revision"].includes(a.type)) return;
      const kind = a.type === "message" ? "💬 Message" : a.type === "status" ? `→ ${a.meta || "Status"}` : "🔄 Revision";
      ev.push({ id: a.id, ts: a.createdAt, projectId: a.projectId, client: nameOf[a.projectId] || "", actor: a.actorName || "", kind, text: (a.comment || a.meta || "").replace(/^🔄\s*Changes requested:\s*/i, "").slice(0, 90) });
    });
    (designFiles || []).forEach((f) => {
      if (!live.has(f.projectId) || f.uploadedByName === "Admin" || isDraftFile(f.id)) return;
      ev.push({ id: "f" + f.id, ts: f.createdAt, projectId: f.projectId, client: nameOf[f.projectId] || "", actor: f.uploadedByName || "", kind: "📎 New file", text: f.fileName });
    });
    ev.sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")));
    return ev.slice(0, 40);
  })();
  const designSeenTs = (designExtra.seen || {}).admin || "";
  const designUnread = designFeed.filter((e) => String(e.ts || "") > String(designSeenTs)).length;
  const openDesignNotif = () => { const willOpen = !designNotifOpen; setDesignNotifOpen(willOpen); if (willOpen && markDesignSeen) markDesignSeen("admin"); };
  // Deep-link: a push notification opened /admin?dproject=<id> → open that project's workspace.
  useEffect(() => {
    try {
      const pid = new URLSearchParams(window.location.search).get("dproject");
      if (pid) { const p = (designProjects || []).find((x) => x.id === pid); if (p) setDetail(p); const u = new URL(window.location.href); u.searchParams.delete("dproject"); window.history.replaceState({}, "", u.pathname + u.search + u.hash); }
    } catch (e) { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designProjects.length]);
  // KPI counts reflect only active projects — archived ones are excluded so the
  // stat cards always agree with the project list below them.
  const activeProjects = designProjects.filter((p) => !archivedIds.has(p.id));
  const bucketCount = (name) => activeProjects.filter((p) => canonicalStage(p.status) === name).length;
  const stats = {
    total: activeProjects.length,
    draft: bucketCount("Draft"),
    sample: bucketCount("Sample Design"),
    review: bucketCount("Admin Review") + bucketCount("Client Review"),
    index: bucketCount("Index Approval"),
    final: bucketCount("Final Magazine") + bucketCount("Admin Final Review"),
    completed: bucketCount("Completed"),
    overdue: activeProjects.filter(isOverdue).length,
  };
  const filtered = designProjects.filter((p) => {
    if (archivedIds.has(p.id)) return false;
    const q = search.trim().toLowerCase();
    if (q && !`${p.clientName} ${p.companyName} ${p.magazineName} ${p.edition} ${p.assignedDesignerName}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const PRI_ORDER = { High: 0, Medium: 1, Low: 2 };
  // Completed projects always sink to the bottom, ordered by completion date (newest first).
  const sorted = sortWithCompletedLast(filtered, designActivity, (a, b) => {
    if (sort === "due") return (a.dueDate || "9999-99-99").localeCompare(b.dueDate || "9999-99-99");
    if (sort === "client") return (a.clientName || "").localeCompare(b.clientName || "");
    if (sort === "priority") return (PRI_ORDER[a.priority] ?? 9) - (PRI_ORDER[b.priority] ?? 9);
    return String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""));
  });
  const holdIds = new Set((designProjects || []).filter((p) => isOnHold(designActivity, p.id)).map((p) => p.id));
  const onHold = (p) => holdIds.has(p.id);
  const projName = (p) => `${p.clientName}${p.magazineName ? " — " + p.magazineName : ""}`;
  const showPriPopup = (p, priority, kind = "priority") => {
    setPriPopup({ name: projName(p), priority, kind });
    clearTimeout(priPopupTimer.current);
    priPopupTimer.current = setTimeout(() => setPriPopup(null), 4500);
  };

  const upd = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const openAdd = () => { setForm({ ...DESIGN_BLANK }); setIsNew(true); };
  const openEdit = (p) => { setForm({ ...p }); setIsNew(false); setDetail(null); };
  const setDesigner = (id) => {
    const e = employees.find((x) => x.id === id);
    setForm((f) => ({ ...f, assignedDesigner: id, assignedDesignerName: e ? e.name : "" }));
  };
  const save = async () => {
    if (!form.clientName.trim()) return;
    setSaving(true);
    const ok = isNew ? await addDesignProject(form) : await updateDesignProject(form);
    setSaving(false);
    if (ok !== false) setForm(null);
  };
  const completeProject = (p) => ask(`Mark "${projName(p)}" as Completed?`, async () => {
    releaseDesign && await releaseDesign(p.id, "admin");
    await changeProjectStatus(p, "Completed", "admin", "Admin");
    pushNotification && pushNotification(`${p.clientName}: project marked Completed`);
    setDetail((d) => (d && d.id === p.id ? { ...d, status: "Completed" } : d));
    showPriPopup(p, "Completed", "completed");
  });
  const toggleHold = (p) => { const hold = !onHold(p); ask(hold ? `Put "${projName(p)}" On Hold? The designer will see it is paused.` : `Resume "${projName(p)}"?`, async () => { await setProjectHold(p, hold, "Admin"); showPriPopup(p, hold ? "On Hold" : "Resumed", hold ? "hold" : "resume"); }); };
  const changePriority = async (p, priority) => { if (!priority || priority === p.priority) return; const ok = await setProjectPriority(p, priority, "Admin"); if (ok) { setDetail((d) => (d && d.id === p.id ? { ...d, priority } : d)); showPriPopup(p, priority); } };
  const changeStatus = async (p, status) => { await changeProjectStatus(p, status, "admin", "Admin"); setDetail((d) => (d && d.id === p.id ? { ...d, status } : d)); };
  const stepMeta = (pid) => { const m = {}; (designActivity || []).filter((a) => a.projectId === pid).slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).forEach((a) => { const k = a.type === "created" ? "Draft" : (a.type === "status" ? stepOf(a.meta) : null); if (k) m[k] = { actor: a.actorName, time: a.createdAt ? new Date(a.createdAt).toLocaleString() : "" }; }); return m; };
  const advance = async (p, stage) => { releaseDesign && await releaseDesign(p.id, "admin"); await changeProjectStatus(p, stage, "admin", "Admin"); pushNotification && pushNotification(`${p.clientName}: workflow → ${stage}`); setDetail((d) => (d ? { ...d, status: stage } : d)); };
  const sendBack = async (p, stage) => { const note = revComment.trim(); if (!note) return; await addProjectComment(p.id, "admin", "Admin", "🔄 Changes requested: " + note); await changeProjectStatus(p, stage, "admin", "Admin"); pushNotification && pushNotification(`Changes requested on ${p.clientName} — sent to the designer.`, "rejected"); setRevComment(""); setDetail((d) => (d ? { ...d, status: stage } : d)); };
  const sendConvo = async () => {
    if ((!convoText.trim() && convoImgs.length === 0) || !detail) return;
    setConvoSending(true);
    const urls = [];
    for (const f of convoImgs) { if (uploadMessageImage) { const u = await uploadMessageImage(detail.id, f); if (u) urls.push(u); } }
    const ok = await addProjectComment(detail.id, "admin", "Admin", convoText, urls);
    setConvoSending(false);
    if (ok !== false) { setConvoText(""); setConvoImgs([]); }
  };
  const doDelete = async () => { const id = confirmDel.id; setConfirmDel(null); setDetail(null); await deleteDesignProject(id); };
  const doArchive = () => {
    if (!archiveAsk) return;
    const p = archiveAsk.project;
    saveDesignArchive && saveDesignArchive([...(designArchive || []).filter((a) => a.id !== p.id), { id: p.id, reason: archiveReason.trim(), by: "Admin", at: new Date().toISOString() }]);
    pushNotification && pushNotification(`Project archived: ${p.clientName}${archiveReason.trim() ? ` — ${archiveReason.trim()}` : ""}`);
    setArchiveAsk(null); setArchiveReason(""); setDetail(null);
  };
  const restoreProject = (id) => saveDesignArchive && saveDesignArchive((designArchive || []).filter((a) => a.id !== id));
  const permDelete = async (id) => { saveDesignArchive && saveDesignArchive((designArchive || []).filter((a) => a.id !== id)); await deleteDesignProject(id); };

  const dMoney = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
  /* ── Accounting model (admin-controlled) ── */
  const WSTATUSES = ["Pending", "In Progress", "Under Review", "Completed", "Hold", "Approved"];
  const normPay = (ps) => (ps === "Approved" ? "Ready for Payment" : (!ps || ps === "Unpaid") ? "Pending" : ps);
  const payWorkStyle = (s) => (s === "Paid" ? { bg: "#DCFCE7", fg: "#15803D" } : s === "Ready for Payment" ? { bg: "#DBEAFE", fg: "#1D4ED8" } : s === "Rejected" ? { bg: "#FEE2E2", fg: "#B91C1C" } : { bg: "#FEF3C7", fg: "#B45309" });
  const wStatusStyle = (s) => ({ "Completed": { bg: "#DCFCE7", fg: "#15803D" }, "Approved": { bg: "#D1FAE5", fg: "#047857" }, "In Progress": { bg: "#DBEAFE", fg: "#1D4ED8" }, "Under Review": { bg: "#EDE9FE", fg: "#6D28D9" }, "Hold": { bg: "#FEE2E2", fg: "#B91C1C" } }[s] || { bg: "#F1F5F9", fg: "#64748B" });
  const withHist = (x, entry) => ({ ...x, history: [...(x.history || []), entry], updatedAt: new Date().toISOString() });
  const captureWorkPaid = (w) => {
    if (!captureExpense) return;
    const today = new Date().toISOString().slice(0, 10);
    captureExpense({
      type: "salary", sourceKey: `designwork:${w.id}`,
      title: `Designer — ${w.designerName} · ${w.name}`, category: "Designer Payment", clientName: w.clientName || w.designerName,
      paymentStatus: "Paid", paymentDate: today, amount: w.amount || 0, currency: "INR", paymentMethod: "Designer Payment",
      details: { designerId: w.designerId, designerName: w.designerName, client: w.clientName, magazine: w.magazine, work: w.name, pages: w.pages || 0, notes: w.notes, finalSalary: w.amount || 0 },
    });
  };
  // Admin sets the WORK status (Pending → … → Approved). Yes/No confirmed.
  const setWorkStatus = (w, status) => ask(`Set work status of “${w.name}” to “${status}”?`, () => {
    const now = new Date().toISOString();
    saveDesignWork && saveDesignWork((designWork || []).map((x) => (x.id === w.id ? withHist({ ...x, workStatus: status }, { at: now, by: "Admin", action: `Work status → ${status}`, reason: payComment.trim() }) : x)));
    pushNotification && pushNotification(`${w.designerName}: “${w.name}” work status → ${status}`);
    setPayComment("");
  });
  // Payment lifecycle: Pending → Ready for Payment → Paid (or Rejected). Yes/No confirmed.
  const payTransition = (w, to, verb) => ask(`${verb} the payment for “${w.name}” (${dMoney(w.amount)})?`, () => {
    const now = new Date().toISOString();
    saveDesignWork && saveDesignWork((designWork || []).map((x) => (x.id === w.id ? withHist({ ...x, payStatus: to, paidDate: to === "Paid" ? now.slice(0, 10) : x.paidDate }, { at: now, by: "Admin", action: `Payment → ${to}`, reason: payComment.trim() }) : x)));
    pushNotification && pushNotification(`Payment ${to.toLowerCase()} — ${w.designerName}: ${w.name} (${dMoney(w.amount)})`);
    if (to === "Paid") captureWorkPaid(w);
    setPayComment("");
  });
  const sumWork = (arr, f = () => true) => arr.filter(f).reduce((a, w) => a + (w.amount || 0), 0);
  const isDue = (w) => normPay(w.payStatus) !== "Paid" && normPay(w.payStatus) !== "Rejected";
  // Only count costing for projects that still exist and aren't archived/deleted —
  // orphaned work from a removed project must not linger in the KPIs, badge or filters.
  const liveProjectIds = new Set((designProjects || []).filter((p) => !archivedIds.has(p.id)).map((p) => p.id));
  const liveWork = (designWork || []).filter((w) => liveProjectIds.has(w.projectId));
  const payKpi = { total: sumWork(liveWork), pending: sumWork(liveWork, (w) => normPay(w.payStatus) === "Pending"), ready: sumWork(liveWork, (w) => normPay(w.payStatus) === "Ready for Payment"), paid: sumWork(liveWork, (w) => normPay(w.payStatus) === "Paid") };
  const payDue = liveWork.filter((w) => normPay(w.payStatus) === "Pending").length;

  const statCard = (label, value, accent) => (
    <div className="sv-kpi-card" style={{ "--kpi-accent": accent || "#64748B" }}>
      <span className="sv-kpi-bar" />
      <div className="sv-kpi-num">{value}</div>
      <div className="sv-kpi-lbl">{label}</div>
    </div>
  );
  const badge = (text, st) => <span style={{ display: "inline-block", fontSize: 11.5, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: st.bg, color: st.fg }}>{text}</span>;
  const metaCell = (l, v) => (<div className="sv-meta-cell"><div className="sv-meta-label">{l}</div><div className="sv-meta-value">{v || "—"}</div></div>);
  const field = (label, node) => (<label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5, fontWeight: 600, color: "#475569" }}>{label}{node}</label>);

  return (
    <div className="sv-tab">
      {!detail && (<>
      <h2 className="sv-tab-title">Designs</h2>

      <div className="sv-dsn-tabs">
        {[["projects", "Projects", <FolderOpen size={16} />], ["payments", "Designer Payments", <Wallet size={16} />], ["final", "Final Magazines", <BookOpen size={16} />]].map(([k, l, ic]) => (
          <button key={k} className={`sv-dsn-tab${view === k ? " is-active" : ""}`} onClick={() => setView(k)}>
            <span className="sv-dsn-tab-ic">{ic}</span>{l}{k === "payments" && payDue > 0 && <span className="sv-dsn-tab-badge">{payDue}</span>}
          </button>
        ))}
      </div>

      {view === "payments" && (() => {
        const q = paySearch.trim().toLowerCase();
        const live = (designProjects || []).filter((p) => !archivedIds.has(p.id));
        const itemsFor = (pid) => (designWork || []).filter((w) => w.projectId === pid && (!payDesigner || w.designerId === payDesigner));
        const totalFor = (pid) => itemsFor(pid).reduce((a, w) => a + (Number(w.amount) || 0), 0);
        const pagesFor = (pid) => itemsFor(pid).reduce((a, w) => a + (Number(w.pages) || 0), 0);
        const rows = live.filter((p) => (!payDesigner || p.assignedDesigner === payDesigner) && (itemsFor(p.id).length > 0) && (!q || `${p.clientName} ${p.magazineName} ${p.companyName} ${p.edition} ${p.assignedDesignerName}`.toLowerCase().includes(q)));
        const payAgg = (pid) => {
          const its = itemsFor(pid); if (!its.length) return { label: "No costs", bg: "#F1F5F9", fg: "#94A3B8" };
          const ps = its.map((w) => normPay(w.payStatus));
          if (ps.every((x) => x === "Paid")) return { label: "Paid", ...payWorkStyle("Paid") };
          if (ps.some((x) => x === "Pending")) return { label: `${ps.filter((x) => x === "Pending").length} pending`, ...payWorkStyle("Pending") };
          if (ps.some((x) => x === "Ready for Payment")) return { label: "Ready to pay", ...payWorkStyle("Ready for Payment") };
          if (ps.some((x) => x === "Rejected")) return { label: "Has rejected", ...payWorkStyle("Rejected") };
          return { label: "—", bg: "#F1F5F9", fg: "#94A3B8" };
        };
        const openP = live.find((p) => p.id === payOpen) || null;
        const openItems = openP ? itemsFor(openP.id).slice().sort((a, b) => String(b.createdAt || b.date).localeCompare(String(a.createdAt || a.date))) : [];
        const designers = [...new Set(liveWork.map((w) => w.designerId))];
        return (
          <>
            <div className="sv-sal-kpis" style={{ gridTemplateColumns: "repeat(4,1fr)" }}>
              <div className="sv-sal-kpi"><span className="sv-sal-kpi-ic" style={{ background: "rgba(139,92,246,.12)", color: "#7C3AED" }}><Palette size={18} /></span><div><div className="sv-sal-kpi-v">{dMoney(payKpi.total)}</div><div className="sv-sal-kpi-l">Total work value</div></div></div>
              <div className="sv-sal-kpi"><span className="sv-sal-kpi-ic" style={{ background: "rgba(245,158,11,.12)", color: "#D97706" }}><FileText size={18} /></span><div><div className="sv-sal-kpi-v">{dMoney(payKpi.pending)}</div><div className="sv-sal-kpi-l">Pending approval</div></div></div>
              <div className="sv-sal-kpi"><span className="sv-sal-kpi-ic" style={{ background: "rgba(37,99,235,.1)", color: "#2563EB" }}><Wallet size={18} /></span><div><div className="sv-sal-kpi-v">{dMoney(payKpi.ready)}</div><div className="sv-sal-kpi-l">Ready for payment</div></div></div>
              <div className="sv-sal-kpi"><span className="sv-sal-kpi-ic" style={{ background: "rgba(34,197,94,.1)", color: "#16A34A" }}><CheckCircle2 size={18} /></span><div><div className="sv-sal-kpi-v">{dMoney(payKpi.paid)}</div><div className="sv-sal-kpi-l">Paid to designers</div></div></div>
            </div>
            <div className="sv-card">
              <div className="sv-flex sv-justify-between sv-items-center" style={{ flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                <div><h3 style={{ margin: 0 }}>Designer Costing &amp; Payments</h3><p className="sv-text-muted" style={{ fontSize: 12.5, margin: "2px 0 0" }}>Review submitted costs, control work status, and run each payment: Pending → Ready for Payment → Paid.</p></div>
                <div className="sv-flex sv-gap-2" style={{ flexWrap: "wrap" }}>
                  <div className="sv-mailids-search"><SearchIcon size={14} /><input placeholder="Search client / edition / designer…" value={paySearch} onChange={(e) => setPaySearch(e.target.value)} /></div>
                  <select className="sv-select" value={payDesigner} onChange={(e) => setPayDesigner(e.target.value)} style={{ maxWidth: 180 }}>
                    <option value="">All designers</option>{designers.map((id) => { const nm = (designWork || []).find((w) => w.designerId === id)?.designerName || id; return <option key={id} value={id}>{nm}</option>; })}
                  </select>
                </div>
              </div>
              {rows.length === 0 ? (
                <div className="sv-leave-empty"><FileText size={26} /><span>No costs logged yet{q ? " for this search" : ""}. Designers add costs from their “Client Work” tab.</span></div>
              ) : (
                <div className="sv-erp-scroll">
                  <table className="sv-erp-table">
                    <thead><tr>{["Client", "Edition", "Designer", "Project Status", "Total Value", "Payment", "Manage"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
                    <tbody>
                      {rows.map((p) => { const st = designStatusStyle(p.status); const agg = payAgg(p.id); const n = itemsFor(p.id).length; const pg = pagesFor(p.id); return (
                        <tr key={p.id}>
                          <td><div className="sv-text-navy sv-font-700" style={{ fontSize: 13 }}>{p.clientName}</div><div className="sv-text-muted" style={{ fontSize: 11 }}>{p.magazineName || p.companyName || "—"}</div></td>
                          <td className="sv-text-muted" style={{ fontSize: 12.5 }}>{p.edition || "—"}</td>
                          <td className="sv-text-muted" style={{ fontSize: 12.5 }}>{p.assignedDesignerName || "—"}</td>
                          <td>{badge(stepOf(p.status), st)}</td>
                          <td><span className="sv-text-navy sv-font-700">{dMoney(totalFor(p.id))}</span> <span className="sv-text-muted" style={{ fontSize: 11 }}>· {n} item{n !== 1 ? "s" : ""}{pg > 0 ? ` · ${pg} page${pg !== 1 ? "s" : ""}` : ""}</span></td>
                          <td><span className="sv-erp-chip" style={{ background: agg.bg, color: agg.fg }}>{agg.label}</span></td>
                          <td><button className="sv-btn sv-btn--sm sv-btn--primary" onClick={() => { setPayOpen(p.id); setPayComment(""); }}>Review / Manage</button></td>
                        </tr>
                      ); })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {openP && (
              <div className="sv-modal-overlay" onClick={() => setPayOpen(null)}>
                <div className="sv-modal" style={{ maxWidth: 760, maxHeight: "90vh", display: "flex", flexDirection: "column" }} onClick={(e) => e.stopPropagation()}>
                  <div className="sv-modal-header" style={{ flexShrink: 0 }}>
                    <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>{openP.clientName} · Costing</span>
                    <button className="sv-modal-close" onClick={() => setPayOpen(null)}>×</button>
                  </div>
                  <div style={{ overflowY: "auto", padding: "16px 20px" }}>
                    <p className="sv-text-muted" style={{ fontSize: 12, marginTop: 0 }}>{openP.magazineName || "—"}{openP.edition ? ` · ${openP.edition}` : ""} · {openP.assignedDesignerName || "—"} · Total {dMoney(totalFor(openP.id))}</p>
                    <label className="sv-team-ctl" style={{ marginBottom: 12 }}><span>Comment / reason (attached to your next action)</span><input className="sv-input" value={payComment} onChange={(e) => setPayComment(e.target.value)} placeholder="Optional note for the audit trail…" /></label>
                    {openItems.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 12.5 }}>No cost items yet.</p> : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {openItems.map((w) => { const ps = normPay(w.payStatus); return (
                          <div key={w.id} className="sv-erp-item" style={{ alignItems: "stretch", flexDirection: "column", gap: 8 }}>
                            <div className="sv-flex sv-justify-between sv-items-center" style={{ gap: 8, flexWrap: "wrap" }}>
                              <div style={{ minWidth: 0 }}>
                                <div className="sv-erp-item-top"><span className="sv-erp-item-name">{w.name}</span><span className="sv-erp-item-amt">{dMoney(w.amount)}</span></div>
                                <div className="sv-erp-item-sub">{badge(ps, payWorkStyle(ps))} {w.pages ? <span className="sv-erp-chip" style={{ background: "#EEF2FF", color: "#4338CA" }}>{w.pages} {Number(w.pages) === 1 ? "page" : "pages"}</span> : null} {w.notes ? <span className="sv-text-muted">· {w.notes}</span> : null}</div>
                              </div>
                              {w.proofUrl ? <a className="sv-btn sv-btn--sm sv-btn--ghost" href={w.proofUrl} target="_blank" rel="noreferrer">Proof</a> : null}
                            </div>
                            <div className="sv-flex sv-gap-2" style={{ flexWrap: "wrap", alignItems: "center" }}>
                              <span className="sv-text-muted" style={{ fontSize: 11.5 }}>Work status</span>
                              <select className="sv-select" value={w.workStatus || "Under Review"} onChange={(e) => setWorkStatus(w, e.target.value)} style={{ maxWidth: 160, padding: "5px 8px", fontSize: 12.5 }}>
                                {WSTATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                              </select>
                              <span style={{ flex: 1 }} />
                              {ps === "Pending" && <button className="sv-pay-btn sv-pay-btn--approve" onClick={() => payTransition(w, "Ready for Payment", "Approve")}>✓ Approve → Ready</button>}
                              {ps === "Ready for Payment" && <button className="sv-pay-btn sv-pay-btn--paid" onClick={() => payTransition(w, "Paid", "Mark paid")}>₹ Mark Paid</button>}
                              {ps === "Rejected" && <button className="sv-pay-btn sv-pay-btn--approve" onClick={() => payTransition(w, "Pending", "Re-open")}>↺ Re-open</button>}
                              {ps !== "Paid" && ps !== "Rejected" && <button className="sv-pay-btn sv-pay-btn--reject" onClick={() => payTransition(w, "Rejected", "Reject")}>✕ Reject</button>}
                              {ps === "Paid" && <span className="sv-erp-chip" style={{ ...payWorkStyle("Paid") }}>Paid {w.paidDate || ""}</span>}
                            </div>
                            {(w.history || []).length > 0 && (
                              <details className="sv-erp-audit">
                                <summary>Audit trail ({(w.history || []).length})</summary>
                                <div className="sv-erp-audit-list">
                                  {(w.history || []).slice().reverse().map((h, i) => (
                                    <div key={i} className="sv-erp-audit-row"><span className="sv-erp-audit-dot" /><div><b>{h.action}</b> · {h.by}{h.reason ? ` — ${h.reason}` : ""}<div className="sv-text-muted" style={{ fontSize: 10.5 }}>{h.at ? new Date(h.at).toLocaleString() : ""}{h.from != null ? ` · ${dMoney(h.from)} → ${dMoney(h.to)}` : ""}</div></div></div>
                                  ))}
                                </div>
                              </details>
                            )}
                          </div>
                        ); })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        );
      })()}

      {view === "final" && (() => {
        // Only the three deliverable groups the admin cares about here.
        const FINAL_GROUPS = [["Draft", ["draft"]], ["Final CP/CS", ["cp", "cs"]], ["Final Magazine", ["magazine"]]];
        const FINAL_KINDS = FINAL_GROUPS.flatMap(([, ks]) => ks);
        const toggle = (k) => setOpenKeys((prev) => { const n = new Set(prev); n.has(k) ? n.delete(k) : n.add(k); return n; });
        const q = fmSearch.trim().toLowerCase();
        const live = designProjects.filter((p) => !archivedIds.has(p.id));
        const clients = [...new Set(live.map((p) => p.clientName))].filter((c) => !q || c.toLowerCase().includes(q) || live.some((p) => p.clientName === c && `${p.magazineName} ${p.companyName}`.toLowerCase().includes(q)));
        const dl = (fr) => { const isImg = /\.(png|jpe?g|svg|gif|webp)$/i.test(fr.fileName); return (
          <div key={fr.id} className="sv-fm-file">
            {isImg ? <img src={fr.fileUrl} alt="" /> : <span className="sv-fm-file-ic"><FileText size={15} /></span>}
            <div style={{ minWidth: 0, flex: 1 }}><div className="sv-fm-file-name">{fr.fileName}</div><div className="sv-fm-file-sub">v{fr.version} · {fr.uploadedByName} · {fr.createdAt ? fmtDate(fr.createdAt) : ""}</div></div>
            <a className="sv-btn sv-btn--sm sv-btn--ghost" href={fr.fileUrl} target="_blank" rel="noreferrer">Open</a>
            <a className="sv-btn sv-btn--sm sv-btn--ghost" href={fr.fileUrl} download={fr.fileName}><Download size={13} /></a>
          </div>
        ); };
        return (
          <div className="sv-card">
            <div className="sv-flex sv-justify-between" style={{ alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
              <div><h3 style={{ margin: 0 }}>Final Magazines</h3><p className="sv-text-muted" style={{ fontSize: 12.5, margin: "2px 0 0" }}>All project files organised by client → project. Everything downloadable.</p></div>
              <div className="sv-mailids-search"><SearchIcon size={14} /><input placeholder="Search client / project…" value={fmSearch} onChange={(e) => setFmSearch(e.target.value)} /></div>
            </div>
            {clients.length === 0 ? <div className="sv-leave-empty"><FileText size={26} /><span>No files yet.</span></div> : clients.map((c) => {
              const cProjects = live.filter((p) => p.clientName === c && (!q || c.toLowerCase().includes(q) || `${p.magazineName} ${p.companyName}`.toLowerCase().includes(q)));
              const ck = `c:${c}`; const cOpen = openKeys.has(ck);
              const cFiles = designFiles.filter((fx) => cProjects.some((p) => p.id === fx.projectId) && FINAL_KINDS.includes(fx.kind)).length;
              return (
                <div key={c} className="sv-fm-client">
                  <button className="sv-fm-folder" onClick={() => toggle(ck)}><span className={`sv-fm-caret${cOpen ? " open" : ""}`}>▸</span>📁 <b>{c}</b><span className="sv-fm-count">{cProjects.length} project{cProjects.length !== 1 ? "s" : ""} · {cFiles} file{cFiles !== 1 ? "s" : ""}</span></button>
                  {cOpen && cProjects.map((p) => {
                    const pk = `p:${p.id}`; const pOpen = openKeys.has(pk);
                    const pFiles = designFiles.filter((fx) => fx.projectId === p.id && FINAL_KINDS.includes(fx.kind));
                    return (
                      <div key={p.id} className="sv-fm-project">
                        <button className="sv-fm-folder sv-fm-folder--sub" onClick={() => toggle(pk)}><span className={`sv-fm-caret${pOpen ? " open" : ""}`}>▸</span>📂 {p.magazineName || "Untitled"}{p.companyName ? ` · ${p.companyName}` : ""}<span className="sv-fm-count">{pFiles.length} file{pFiles.length !== 1 ? "s" : ""}</span></button>
                        {pOpen && (pFiles.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 12, margin: "4px 0 8px 26px" }}>No Draft, Final CP/CS or Final Magazine files yet.</p> : FINAL_GROUPS.map(([label, kinds]) => {
                          const fs = pFiles.filter((fx) => kinds.includes(fx.kind)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
                          if (!fs.length) return null;
                          return <div key={label} className="sv-fm-kind"><div className="sv-fm-kind-label">{label} ({fs.length})</div>{fs.map(dl)}</div>;
                        }))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        );
      })()}

      {view === "projects" && (<>
      {/* Stats — stage-based, auto-updating */}
      <div className="sv-designs-kpis">
        {statCard("Total Projects", stats.total, "#244A86")}
        {statCard("Draft", stats.draft, "#F59E0B")}
        {statCard("Sample Design", stats.sample, "#8B5CF6")}
        {statCard("In Review", stats.review, "#0EA5E9")}
        {statCard("Index Approval", stats.index, "#F97316")}
        {statCard("Final Magazine", stats.final, "#10B981")}
        {statCard("Completed", stats.completed, "#22C55E")}
        {statCard("Overdue", stats.overdue, "#EF4444")}
      </div>

      <div className="sv-card">
        <div className="sv-flex sv-justify-between" style={{ alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0 }}>Client Projects</h3>
            <p className="sv-text-muted" style={{ fontSize: 12.5, margin: "2px 0 0" }}>Track every magazine design project in one place.</p>
          </div>
          <div className="sv-flex sv-gap-sm">
            {archivedProjects.length > 0 && <button className={`sv-btn sv-btn--outline${showArchived ? " sv-btn--danger" : ""}`} onClick={() => setShowArchived((v) => !v)}>{showArchived ? "← Back to Projects" : `Archived (${archivedProjects.length})`}</button>}
            <DesignPushToggle userId="admin" role="admin" />
            <span style={{ position: "relative", display: "inline-flex" }}>
              <button className="sv-bell-btn" onClick={openDesignNotif} title="Design updates" aria-label="Design updates">
                <Bell size={18} />
                {designUnread > 0 ? <span className="sv-bell-dot">{designUnread}</span> : null}
              </button>
              {designNotifOpen && (
                <>
                  <div className="sv-notif-backdrop" onClick={() => setDesignNotifOpen(false)} />
                  <div className="sv-notif-panel">
                    <div className="sv-notif-panel-head"><strong>Design updates</strong><span className="sv-text-muted" style={{ fontSize: 11.5 }}>{designFeed.length} recent</span></div>
                    {designFeed.length === 0 ? <div className="sv-notif-empty">🔔 No design activity yet.</div> : (
                      <div className="sv-notif-list">
                        {designFeed.map((e) => { const unread = String(e.ts || "") > String(designSeenTs); return (
                          <div key={e.id} className={`sv-notif-card${unread ? "" : " is-read"}`} onClick={() => { setDesignNotifOpen(false); const p = designProjects.find((x) => x.id === e.projectId); if (p) setDetail(p); }} style={{ cursor: "pointer" }}>
                            <span className="sv-notif-dot" />
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div className="sv-notif-msg"><b>{e.client}</b> · {e.kind}{e.text ? ` — ${e.text}` : ""}</div>
                              <div className="sv-notif-time">{e.actor ? e.actor + " · " : ""}{e.ts ? notifAgo(e.ts) : ""}</div>
                            </div>
                            {unread && <span className="sv-notif-unread" title="New" />}
                          </div>
                        ); })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </span>
            <button className="sv-btn sv-btn--outline" onClick={openBrandMgr} title="Configure domains/brands (colour + logo)">🎨 Manage Brands</button>
            <button className="sv-btn sv-btn--primary" onClick={openAdd}><Plus size={15} /> New Project</button>
          </div>
        </div>

        {/* Filters */}
        <div className="sv-flex sv-gap-sm" style={{ flexWrap: "wrap", marginBottom: 14 }}>
          <input className="sv-input" placeholder="Search client / company / magazine / designer…" value={search} onChange={(e) => setSearch(e.target.value)} style={{ minWidth: 220, flex: 1 }} />
          <select className="sv-select" value={sort} onChange={(e) => setSort(e.target.value)} style={{ maxWidth: 180 }}>
            <option value="updated">Recently updated</option>
            <option value="due">Due date</option>
            <option value="client">Client name</option>
            <option value="priority">Priority</option>
          </select>
        </div>

        {!showArchived && (filtered.length === 0 ? (
          <div style={{ textAlign: "center", padding: "40px 16px", color: "#64748B" }}>
            <div style={{ fontSize: 38 }}><Palette size={40} /></div>
            <p style={{ fontWeight: 700, color: "#334155", margin: "8px 0 2px" }}>No design projects yet</p>
            <p style={{ fontSize: 13, margin: "0 0 14px" }}>Create your first client project to start tracking.</p>
            <button className="sv-btn sv-btn--primary" onClick={openAdd}><Plus size={15} /> New Project</button>
          </div>
        ) : (
          <div className="sv-dsn-grid">
            {sorted.map((p) => {
              const st = designStatusStyle(p.status);
              const pct = designProgress(p.status);
              const files = designFiles.filter((x) => x.projectId === p.id).length;
              const od = isOverdue(p);
              const newCount = newFilesFor(p.id).length;
              const done = isCompleted(p);
              const held = !done && onHold(p);
              const si = stepIndex(p.status);
              const owner = STEP_OWNER[stepOf(p.status)];
              const cardStyle = done
                ? { border: "3px solid #16A34A", background: "linear-gradient(180deg,#F0FDF4,#fff 60%)" }   // completed → full solid border
                : held
                  ? { borderLeft: `4px solid ${brandStyle(p.companyName).solid}`, border: "2px dashed #94A3B8", opacity: .92 }
                  : { borderLeft: `4px solid ${brandStyle(p.companyName).solid}`, ...(newCount ? { boxShadow: "0 0 0 2px #FDE68A inset" } : {}) };
              return (
                <div key={p.id} className="sv-dsn-card" onClick={() => setDetail(p)} style={cardStyle}>
                  <div className="sv-dsn-card-top">
                    <div style={{ minWidth: 0 }}>
                      <div className="sv-dsn-client">{p.clientName}</div>
                      {p.companyName ? <span className="sv-domain-chip" style={{ background: brandStyle(p.companyName).bg, color: brandStyle(p.companyName).fg }}><span className="sv-domain-dot" style={{ background: brandStyle(p.companyName).solid }} />{p.companyName}</span> : <div className="sv-dsn-sub">—</div>}
                    </div>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {newCount > 0 && <span title={`${newCount} new file(s) from the designer`} style={{ fontSize: 10.5, fontWeight: 800, color: "#B45309", background: "#FEF3C7", padding: "2px 8px", borderRadius: 999 }}>🆕 {newCount} new</span>}
                      {badge(p.priority, designPriorityStyle(p.priority))}
                    </span>
                  </div>
                  <div className="sv-dsn-mag">{p.magazineName || "Untitled magazine"}{p.edition ? ` · ${p.edition}` : ""}</div>
                  <div className="sv-dsn-stage-row">
                    <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      {done ? <span style={{ display: "inline-block", fontSize: 11.5, fontWeight: 800, padding: "3px 10px", borderRadius: 999, background: "#16A34A", color: "#fff" }}>✓ Completed</span> : badge(stepOf(p.status), st)}
                      {held && <span style={{ display: "inline-block", fontSize: 11.5, fontWeight: 800, padding: "3px 10px", borderRadius: 999, background: "#E2E8F0", color: "#334155" }}>⏸ On Hold</span>}
                    </span>
                    <span className="sv-dsn-pct">{done ? 100 : pct}%</span>
                  </div>
                  {/* Step tracker: one segment per workflow stage */}
                  <div style={{ display: "flex", gap: 3, margin: "6px 0 4px" }} title={`Stage ${Math.min(si + 1, STEPS.length)} of ${STEPS.length}`}>
                    {STEPS.map((stp, i) => <span key={stp.key} style={{ flex: 1, height: 6, borderRadius: 3, background: done || i < si ? "#16A34A" : i === si ? (held ? "#94A3B8" : stp.color) : "#E2E8F0" }} />)}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 6 }}>
                    {done ? `Completed ${fmtDate(String(completedAt(p, designActivity)).slice(0, 10))}` : held ? "Paused by admin" : `Stage ${Math.min(si + 1, STEPS.length)}/${STEPS.length} · ${stepOf(p.status)}${owner ? ` · Waiting on ${owner}` : ""}`}
                  </div>
                  <div className="sv-dsn-meta" style={{ alignItems: "center" }}>
                    <span title="Designer">👤 {p.assignedDesignerName || "Unassigned"}</span>
                    <span className={od ? "sv-dsn-over" : ""}>📅 {p.dueDate ? fmtDate(p.dueDate) : "No due date"}{od ? " ⚠" : ""}</span>
                    <span>📎 {files} file{files !== 1 ? "s" : ""}</span>
                    {brandFor(p.companyName) && brandFor(p.companyName).logo && <span title={p.companyName} style={{ marginLeft: "auto", flex: "none", height: 30, width: 92, display: "inline-flex", alignItems: "center", justifyContent: "center", overflow: "hidden", borderRadius: 6 }}><img src={brandFor(p.companyName).logo} alt={p.companyName} style={brandLogoStyle(p.companyName)} /></span>}
                  </div>
                  <div className="sv-dsn-actions">
                    <button className="sv-chip-btn sv-chip-btn--violet" onClick={(e) => { e.stopPropagation(); setDetail(p); }}>Open project</button>
                    <span className="sv-dsn-menu-wrap" onClick={(e) => e.stopPropagation()}>
                      <button className="sv-chip-btn sv-chip-btn--gray" onClick={() => setMenuOpen(menuOpen === p.id ? null : p.id)}>•••</button>
                      {menuOpen === p.id && (
                        <div className="sv-dsn-menu" onMouseLeave={() => setMenuOpen(null)}>
                          <button onClick={() => { setMenuOpen(null); openEdit(p); }}>Edit</button>
                          {!isCompleted(p) && <button onClick={() => { setMenuOpen(null); completeProject(p); }}>✓ Mark Complete</button>}
                          {!isCompleted(p) && <button onClick={() => { setMenuOpen(null); toggleHold(p); }}>{onHold(p) ? "▶ Resume project" : "⏸ Put On Hold"}</button>}
                          {["High", "Medium", "Low"].map((lv) => <button key={lv} onClick={() => { setMenuOpen(null); changePriority(p, lv); }}>{p.priority === lv ? "● " : "○ "}Priority: {lv}</button>)}
                          <button onClick={() => { setMenuOpen(null); setArchiveReason(""); setArchiveAsk({ project: p, mode: "archive" }); }}>Archive</button>
                          <button className="sv-dsn-menu-del" onClick={() => { setMenuOpen(null); setArchiveReason(""); setArchiveAsk({ project: p, mode: "delete" }); }}>Delete</button>
                        </div>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
        {showArchived && (
          <div className="sv-dsn-grid" style={{ marginTop: 14 }}>
            {archivedProjects.map((p) => (
              <div key={p.id} className="sv-dsn-card" style={{ opacity: .85 }}>
                <div className="sv-dsn-card-top"><div style={{ minWidth: 0 }}><div className="sv-dsn-client">{p.clientName}</div><div className="sv-dsn-sub">{p.companyName || "—"}</div></div><span className="sv-badge sv-badge--rejected">Archived</span></div>
                <div className="sv-dsn-mag">{p.magazineName || "Untitled"}{p.edition ? ` · ${p.edition}` : ""}</div>
                <div className="sv-dsn-meta">{(designArchive.find((a) => a.id === p.id) || {}).reason ? <span>Reason: {(designArchive.find((a) => a.id === p.id) || {}).reason}</span> : <span className="sv-mailids-muted">No reason given</span>}</div>
                <div className="sv-dsn-actions">
                  <button className="sv-chip-btn sv-chip-btn--green" onClick={() => restoreProject(p.id)}>Restore</button>
                  <button className="sv-chip-btn sv-chip-btn--red" onClick={() => setConfirmDel(p)}>Delete permanently</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </>)}
      </>)}

      {/* ── Full-page project workspace ── */}
      {detail && (() => {
        const sc = designStatusStyle(detail.status);
        const stg = stepOf(detail.status);
        const ci = stepIndex(detail.status);
        const lg = stepMeta(detail.id);
        const draftSent = detail.status === "Draft Sent";
        const isDone = stg === "Completed";
        const pct = isDone ? 100 : Math.round(((draftSent ? 1 : ci) / (STEPS.length - 1)) * 100);
        const pf = (designFiles || []).filter((f) => f.projectId === detail.id);
        const has = (k) => pf.some((f) => f.kind === k);
        const hasDraft = has("draft") || has("reference") || has("images");
        const la = (designActivity || []).filter((a) => a.projectId === detail.id).reduce((m, a) => (a.createdAt > m ? a.createdAt : m), "");
        const allActs = (designActivity || []).filter((a) => a.projectId === detail.id).slice().sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
        const lastAct = allActs[allActs.length - 1];
        const changeAlert = lastAct && lastAct.type === "message" && /changes requested/i.test(lastAct.comment || "") ? lastAct : null;
        const OWNER = {
          "Draft": ["Admin", "Send the client draft & images to the designer"],
          "Sample Design": ["Designer", "Designer prepares & submits the sample design"],
          "Client Review": ["Admin", "Review the sample with the client, then approve or request changes"],
          "Final CP/CS": ["Designer", "Designer submits the Cover Page + Cover Story"],
          "Index Page": ["Admin", "Provide the index page so the designer can proceed"],
          "Magazine": ["Designer", "Designer submits the full magazine layout"],
          "Final Review": ["Admin", "Do the final review, then mark the project complete"],
          "Completed": ["—", "Project complete — final files delivered"],
        };
        const own = draftSent ? ["Designer", "Designer reviews the draft & starts the sample"] : (OWNER[stg] || ["—", ""]);
        let primary = null;
        if (detail.status === "Draft" && hasDraft) primary = { label: "Send to Designer", tone: "ok", onClick: () => ask("Send the draft to the designer now?", () => advance(detail, "Draft Sent")) };
        else if (stg === "Client Review" && has("sample")) primary = { label: "Approve Sample", tone: "ok", onClick: () => ask("Approve the sample and move to Final CP/CS?", () => advance(detail, "Final CP/CS")) };
        else if (stg === "Final CP/CS" && has("cp") && has("cs")) primary = { label: "Approve CP/CS", tone: "ok", onClick: () => ask("Approve the Cover Page & Cover Story and move to Index Page?", () => advance(detail, "Index Page")) };
        else if (stg === "Magazine" && has("magazine")) primary = { label: "Approve Magazine", tone: "ok", onClick: () => ask("Approve the magazine and move to Final Review?", () => advance(detail, "Final Review")) };
        else if (stg === "Final Review") primary = { label: "Complete Project", tone: "ok", onClick: () => ask("Mark this project Completed?", () => advance(detail, "Completed")) };
        const A = ({ onClick, children, tone }) => <button className={`sv-flow-btn sv-flow-btn--${tone || "next"}`} onClick={onClick}>{children}</button>;
        const revBox = (stage, label) => (
          <div className="sv-flow-rev">
            <textarea className="sv-input" rows={2} value={revComment} onChange={(e) => setRevComment(e.target.value)} placeholder="What needs changing? (required)…" style={{ resize: "vertical" }} />
            <A tone="rev" onClick={() => revComment.trim() && ask("Send this back to the designer with your notes?", () => sendBack(detail, stage))}>{label}</A>
          </div>
        );
        return (
          <div className="sv-ws">
            <div className="sv-ws-header" style={detail.companyName ? { borderTop: `3px solid ${brandStyle(detail.companyName).solid}` } : undefined}>
              <div className="sv-ws-head-left">
                <button className="sv-ws-back" onClick={() => setDetail(null)}><ArrowLeft size={15} /> Back to Projects</button>
                <div className="sv-ws-client">{detail.clientName}</div>
                <div className="sv-ws-mag">{detail.magazineName || "Untitled Project"}</div>
                <div className="sv-ws-sub">{detail.companyName || "—"}{detail.edition ? ` • ${detail.edition}` : ""}</div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 18, flexWrap: "wrap" }}>
                <div className="sv-ws-head-meta">
                  <div className="sv-ws-hm"><span>Designer</span><b>{detail.assignedDesignerName || "Unassigned"}</b></div>
                  <div className="sv-ws-hm"><span>Stage</span><b>{stg}</b></div>
                  <div className="sv-ws-hm"><span>Progress</span><b>{pct}%</b></div>
                  <div className="sv-ws-hm"><span>Priority</span><b>{badge(detail.priority, designPriorityStyle(detail.priority))}</b></div>
                </div>
                {brandFor(detail.companyName) && brandFor(detail.companyName).logo && <span title={detail.companyName} style={{ flex: "none", height: 48, width: 136, display: "inline-flex", alignItems: "center", justifyContent: "center", border: "1px solid #EEF2F7", borderRadius: 12, background: "#fff", overflow: "hidden" }}><img src={brandFor(detail.companyName).logo} alt={detail.companyName} style={brandLogoStyle(detail.companyName)} /></span>}
              </div>
            </div>
            <div className="sv-ws-actionbar">
              <button className="sv-ws-abtn sv-ws-abtn--ghost" onClick={() => setDetail(null)}><ArrowLeft size={15} /> Back to Projects</button>
              <span className="sv-ws-ab-stage">Stage {Math.min((draftSent ? 1 : ci) + 1, STEPS.length)}/{STEPS.length} · {stg} · {pct}%{onHold(detail) && !isDone ? " · ⏸ ON HOLD" : ""}</span>
              {/* Admin controls: priority, status, hold, complete */}
              <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <select className="sv-select" title="Priority" value={detail.priority || "Medium"} onChange={(e) => changePriority(detail, e.target.value)} style={{ maxWidth: 130, fontWeight: 700 }}>
                  {DESIGN_PRIORITIES.map((lv) => <option key={lv} value={lv}>Priority: {lv}</option>)}
                </select>
                <select className="sv-select" title="Change status" value="" onChange={(e) => { const v = e.target.value; if (!v) return; if (v === "Completed") completeProject(detail); else ask(`Move "${projName(detail)}" to ${v}?`, () => changeStatus(detail, v)); }} style={{ maxWidth: 150 }}>
                  <option value="">Change status…</option>
                  {STEP_KEYS.filter((k) => k !== stg).map((k) => <option key={k} value={k}>{k === "Completed" ? "✓ Completed" : k}</option>)}
                </select>
                {!isDone && <button className="sv-ws-abtn sv-ws-abtn--ghost" onClick={() => toggleHold(detail)}>{onHold(detail) ? "▶ Resume" : "⏸ Put On Hold"}</button>}
                {!isDone && <button className="sv-ws-abtn" style={{ background: "#16A34A", color: "#fff", border: "none" }} onClick={() => completeProject(detail)}>✓ Complete</button>}
              </span>
            </div>
            {onHold(detail) && !isDone && <div className="sv-alertbar" style={{ background: "#F1F5F9", border: "1px solid #CBD5E1", color: "#334155", margin: "8px 0" }}>⏸ This project is <b>On Hold</b>. The designer can see it is paused. Use “Resume” to continue.</div>}
            <div className="sv-ws-grid">
              <div className="sv-ws-left">
                <div className="sv-card">
                  <div className="sv-section-label">Workflow</div>
                  {changeAlert && (
                    <div className="sv-alertbar sv-alertbar--change">
                      <AlertTriangle size={16} />
                      <div><strong>Changes requested by {changeAlert.actorName}</strong><div className="sv-alertbar-msg">{(changeAlert.comment || "").replace(/^🔄\s*Changes requested:\s*/i, "")} · {changeAlert.createdAt ? new Date(changeAlert.createdAt).toLocaleString() : ""}</div></div>
                    </div>
                  )}
                  <WorkflowTimeline
                    steps={STEPS} currentIndex={ci} stepMeta={lg}
                    revisionsByStage={buildRevisions(designActivity, detail.id, stepOf, detail.status)}
                    progress={pct} stageNumber={Math.min((draftSent ? 1 : ci) + 1, STEPS.length)} stageTitle={stg}
                    nextAction={isDone ? "" : `${own[0]} — ${own[1]}`}
                    statusLabel={own[0] === "Admin" ? "Action needed" : "Waiting"}
                    brand={detail.companyName ? brandStyle(detail.companyName).solid : ""}
                    logo={brandFor(detail.companyName) && brandFor(detail.companyName).logo ? brandFor(detail.companyName).logo : ""}
                    logoZoom={brandZoom(detail.companyName)}
                  />
                  <div className="sv-flow-actions">
                    {detail.status === "Draft" && (hasDraft
                      ? <div className="sv-draftgate"><span className="sv-draftgate-ok">✓ Draft added — not sent to the designer yet</span><A tone="ok" onClick={() => ask("Send the draft to the designer now?", () => advance(detail, "Draft Sent"))}>📤 Send Draft to Designer</A></div>
                      : <p className="sv-flow-wait">📎 Upload the client’s Draft (pick “Draft” in the file type) before you can send it to the designer.</p>)}
                    {detail.status === "Draft Sent" && <p className="sv-flow-wait">⏳ Designer is reviewing the draft. You can keep uploading files &amp; messages.</p>}
                    {stg === "Sample Design" && <p className="sv-flow-wait">⏳ Waiting for the designer's sample.</p>}
                    {stg === "Client Review" && <>{has("sample") ? <A tone="ok" onClick={() => ask("Approve the sample and move to Final CP/CS?", () => advance(detail, "Final CP/CS"))}>✓ Approve Sample → Final CP/CS</A> : <p className="sv-flow-wait">⏳ Waiting for the designer's sample upload.</p>}{revBox("Sample Design", "Request Changes")}</>}
                    {stg === "Final CP/CS" && <>{(has("cp") || has("cs")) ? <A tone="ok" onClick={() => ask("Approve the Final CP/CS and move to Index Page?", () => advance(detail, "Index Page"))}>✓ Approve CP/CS → Index Page</A> : <p className="sv-flow-wait">⏳ Waiting for the Final CP/CS.</p>}{revBox("Final CP/CS", "Request Changes")}</>}
                    {stg === "Index Page" && (has("index") ? <p className="sv-flow-wait">⏳ Index uploaded — waiting for the designer to confirm “Index Received”. You can keep uploading.</p> : <p className="sv-flow-wait">📎 Upload the Index Page / materials (as “Index Page”) so the designer can start.</p>)}
                    {stg === "Magazine" && <>{has("magazine") ? <A tone="ok" onClick={() => ask("Approve the magazine and move to Final Review?", () => advance(detail, "Final Review"))}>✓ Approve Magazine → Final Review</A> : <p className="sv-flow-wait">⏳ Waiting for the designer to upload the magazine.</p>}{revBox("Magazine", "Need Changes")}</>}
                    {stg === "Final Review" && <><A tone="ok" onClick={() => ask("Mark this project Completed?", () => advance(detail, "Completed"))}>✓ Complete Project</A><A tone="rev" onClick={() => ask("Return this project to the Magazine stage?", () => advance(detail, "Magazine"))}>Return to Magazine</A></>}
                    {stg === "Completed" && <p className="sv-flow-done">✓ Project completed.</p>}
                  </div>
                </div>
                <div className="sv-card">
                  <div className="sv-section-label">Conversation with Designer</div>
                  {(() => {
                    const thread = (designActivity || []).filter((x) => x.projectId === detail.id && x.type === "message").slice().sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
                    return (
                      <div className="sv-convo">
                        {thread.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 12.5, margin: "6px 0" }}>No messages yet. Start the conversation with the designer.</p> : (
                          <div className="sv-convo-thread">
                            {thread.map((m) => { const isChange = /changes requested/i.test(m.comment || ""); const imgs = parseMsgImgs(m.meta); return (
                              <div key={m.id} className={`sv-convo-row sv-convo-row--${m.actorRole === "admin" ? "me" : "them"}`}>
                                <div className={`sv-convo-bubble${isChange ? " sv-convo-bubble--change" : ""}`}>{isChange && <span className="sv-convo-tag"><AlertTriangle size={12} /> Change requested</span>}{(m.comment || "") && <div className="sv-convo-text">{(m.comment || "").replace(/^🔄\s*Changes requested:\s*/i, "")}</div>}{imgs.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>{imgs.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt="screenshot" style={{ maxWidth: imgs.length > 1 ? 150 : "100%", maxHeight: 220, borderRadius: 8, display: "block", border: "1px solid #e2e8f0" }} /></a>)}</div>}<div className="sv-convo-meta">{m.actorName} · {m.createdAt ? new Date(m.createdAt).toLocaleString() : ""}</div></div>
                              </div>
                            ); })}
                          </div>
                        )}
                        <div className="sv-convo-compose">
                          <textarea className="sv-input" rows={2} value={convoText} onChange={(e) => setConvoText(e.target.value)} onPaste={onConvoPaste} placeholder="Message the designer…  (paste a screenshot with Ctrl+V)" style={{ resize: "vertical" }} />
                          {convoImgs.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "8px 0" }}>{convoImgs.map((f, i) => <span key={i} style={{ position: "relative", display: "inline-block" }}><img src={URL.createObjectURL(f)} alt="" style={{ width: 56, height: 56, objectFit: "cover", borderRadius: 6, border: "1px solid #e2e8f0" }} /><button onClick={() => removeConvoImg(i)} title="Remove" style={{ position: "absolute", top: -6, right: -6, width: 18, height: 18, borderRadius: 999, border: "none", background: "#EF4444", color: "#fff", fontSize: 12, lineHeight: "18px", cursor: "pointer" }}>×</button></span>)}</div>}
                          <div className="sv-flex sv-gap-2" style={{ alignItems: "center", flexWrap: "wrap" }}>
                            <label className="sv-btn sv-btn--sm sv-btn--ghost" style={{ cursor: "pointer" }}>📎 Screenshot<input type="file" accept="image/*" multiple hidden onChange={(e) => { addConvoFiles(e.target.files); e.target.value = ""; }} /></label>
                            <button className="sv-btn sv-btn--primary" style={{ marginLeft: "auto" }} disabled={convoSending || (!convoText.trim() && convoImgs.length === 0)} onClick={sendConvo}>{convoSending ? "Sending…" : "Send"}</button>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <div className="sv-card">
                  <div className="sv-section-label">Files &amp; Versions</div>
                  <div className="sv-fileadd">
                    <div className={`sv-dropzone${dragOver ? " is-drag" : ""}`}
                      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDropFiles}>
                      <label className="sv-form-label" style={{ margin: 0, whiteSpace: "nowrap" }}>Upload into:</label>
                      <select className="sv-select" value={uploadKind} onChange={handleUploadDest} style={{ maxWidth: 190 }} title="Files are filed automatically into this folder">
                        {Object.entries(KIND_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        {((designExtra.folders || {})[detail.id] || []).map((fo) => <option key={fo.id} value={"cf:" + fo.id}>📁 {fo.name}</option>)}
                        <option value="__new__">➕ New folder…</option>
                      </select>
                      <input ref={fileRef} type="file" multiple onChange={onUploadFile} disabled={uploading} accept=".pdf,.ai,.psd,.png,.jpg,.jpeg,.svg,.docx,.zip,image/*" style={{ fontSize: 12.5 }} />
                      <span className="sv-dropzone-hint">{uploading ? "Uploading…" : `filed into “${String(uploadKind).startsWith("cf:") ? ((((designExtra.folders || {})[detail.id] || []).find((f) => ("cf:" + f.id) === uploadKind) || {}).name || "folder") : (KIND_LABELS[uploadKind] || uploadKind)}” · drag & drop works too`}</span>
                    </div>
                    <div className="sv-flex sv-gap-2" style={{ marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
                      <span className="sv-text-muted" style={{ fontSize: 11.5 }}>Add a link (optional):</span>
                      <input className="sv-input" placeholder="Link label" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} style={{ maxWidth: 150, fontSize: 12.5 }} />
                      <input className="sv-input" placeholder="https://…" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} style={{ maxWidth: 200, fontSize: 12.5 }} />
                      <button className="sv-btn sv-btn--sm sv-btn--ghost" disabled={!linkUrl.trim()} onClick={async () => { await addDesignLink(detail.id, linkLabel, linkUrl, "admin"); setLinkLabel(""); setLinkUrl(""); }}><Plus size={13} /> Link</button>
                    </div>
                  </div>
                  {(() => {
                    const all = designFiles.filter((x) => x.projectId === detail.id);
                    const visible = (f) => f.uploadedByName === "Admin" || !isDraftFile(f.id); // designer files only after they submit
                    const myDrafts = all.filter((f) => f.uploadedByName === "Admin" && isDraftFile(f.id));
                    const links = ((designExtra.links || {})[detail.id] || []).filter((l) => l.side === "admin");
                    const rowA = (f, latest) => {
                      const isImg = /\.(png|jpe?g|svg|gif|webp)$/i.test(f.fileName);
                      const draft = isDraftFile(f.id) && f.uploadedByName === "Admin";
                      const isNew = isNewFile(f);
                      return (
                        <div key={f.id} className={`sv-fileitem${latest ? " is-latest" : ""}${draft ? " is-draft" : ""}`} style={isNew ? { outline: "2px solid #F59E0B", outlineOffset: "-1px", background: "rgba(245,158,11,0.08)", borderRadius: 8 } : undefined}>
                          {isImg ? <img src={f.fileUrl} alt="" style={{ width: 36, height: 36, borderRadius: 6, objectFit: "cover", flex: "none" }} /> : <span style={{ width: 36, height: 36, borderRadius: 6, background: "#F1F5F9", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><FileText size={16} /></span>}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--sv-text-1,#0F172A)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.fileName}{isNew && <span style={{ marginLeft: 8, fontSize: 10.5, fontWeight: 800, color: "#B45309", background: "#FEF3C7", padding: "2px 7px", borderRadius: 999 }}>🆕 NEW</span>}{draft ? <span className="sv-file-draft">DRAFT · not sent</span> : latest && <span className="sv-file-latest">LATEST</span>}</div>
                            <div style={{ fontSize: 11, color: "var(--sv-text-3,#64748B)", marginTop: 2 }}>{badge(`${KIND_LABELS[f.kind] || f.kind} v${f.version}`, designStatusStyle("Pending"))} · {fmtSize(f.sizeBytes)} · {f.uploadedByName} · {f.createdAt ? new Date(f.createdAt).toLocaleString() : ""}</div>
                          </div>
                          <a className="sv-btn sv-btn--sm sv-btn--ghost" href={f.fileUrl} target="_blank" rel="noreferrer">Open</a>
                          <a className="sv-btn sv-btn--sm sv-btn--ghost" href={f.fileUrl} download={f.fileName}>Download</a>
                          <button className="sv-btn sv-btn--sm sv-btn--danger" onClick={() => ask(`Delete "${f.fileName}"? This cannot be undone.`, () => deleteDesignFile(f))}>Delete</button>
                        </div>
                      );
                    };
                    // ── Auto-folders by kind: every file lands in its stage folder (Draft, Client Draft,
                    //    Sample, Cover Page, Index Page, …). Clean, well-defined, nothing to file manually. ──
                    const KIND_ORDER = ["draft", "reference", "images", "sample", "cp", "cs", "index", "magazine", "revised", "final"];
                    const KIND_COLOR = { draft: "#F59E0B", reference: "#0EA5E9", images: "#14B8A6", sample: "#7C3AED", cp: "#2563EB", cs: "#8B5CF6", index: "#0891B2", magazine: "#4F46E5", revised: "#EA580C", final: "#16A34A", other: "#64748B" };
                    const vis = all.filter(visible);
                    const known = new Set(KIND_ORDER);
                    const ff = designExtra.fileFolders || {};
                    const customFolders = (designExtra.folders || {})[detail.id] || [];
                    const folderIdSet = new Set(customFolders.map((f) => f.id));
                    const inCustom = (f) => folderIdSet.has(ff[f.id] || "");
                    // Custom folders first (created via "➕ New folder"), then the kind auto-folders.
                    const customSections = customFolders.map((fo) => {
                      const files = vis.filter((f) => (ff[f.id] || "") === fo.id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
                      const key = "cf:" + fo.id;
                      const open = !openFolders[key];
                      const gnew = files.some(isNewFile);
                      return (
                        <div key={"cf-" + fo.id} className={`sv-folder${open ? " is-open" : ""}`} style={{ borderLeft: "3px solid #64748B" }}>
                          <div className="sv-folder-head" onClick={() => toggleFolder(key)}>
                            <span className="sv-folder-caret">{open ? "▾" : "▸"}</span>
                            <FolderOpen size={15} className="sv-folder-ic" />
                            <span className="sv-folder-name">{fo.name}</span>
                            <span className="sv-folder-count">{files.length} file{files.length !== 1 ? "s" : ""}</span>
                            {gnew && <span style={{ fontSize: 10, fontWeight: 800, color: "#B45309", background: "#FEF3C7", padding: "1px 7px", borderRadius: 999 }}>NEW</span>}
                            <button className="sv-btn sv-btn--sm sv-btn--ghost sv-folder-del" onClick={(e) => { e.stopPropagation(); ask(`Delete folder "${fo.name}"? Files inside move back to their stage folder.`, () => deleteDesignFolder(detail.id, fo.id)); }}>×</button>
                          </div>
                          {open && <div className="sv-folder-body">{files.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 12 }}>Empty — pick this folder in “Upload into” and add files.</p> : files.map((f, fi) => rowA(f, fi === 0))}</div>}
                        </div>
                      );
                    });
                    const groups = KIND_ORDER
                      .map((k) => ({ k, label: KIND_LABELS[k] || k, files: vis.filter((f) => f.kind === k && !inCustom(f)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)) }))
                      .filter((g) => g.files.length);
                    const otherFiles = vis.filter((f) => !known.has(f.kind) && !inCustom(f)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
                    if (otherFiles.length) groups.push({ k: "other", label: "Other", files: otherFiles });
                    const kindSections = groups.map((g) => {
                      const key = "kind:" + g.k;
                      const open = !openFolders[key]; // default OPEN so files are always visible; click collapses
                      const gnew = g.files.some(isNewFile);
                      const col = KIND_COLOR[g.k] || "#64748B";
                      return (
                        <div key={g.k} className={`sv-folder${open ? " is-open" : ""}`} style={{ borderLeft: `3px solid ${col}` }}>
                          <div className="sv-folder-head" onClick={() => toggleFolder(key)}>
                            <span className="sv-folder-caret">{open ? "▾" : "▸"}</span>
                            <FolderOpen size={15} className="sv-folder-ic" style={{ color: col }} />
                            <span className="sv-folder-name">{g.label}</span>
                            <span className="sv-folder-count">{g.files.length} file{g.files.length !== 1 ? "s" : ""}</span>
                            {gnew && <span style={{ fontSize: 10, fontWeight: 800, color: "#B45309", background: "#FEF3C7", padding: "1px 7px", borderRadius: 999 }}>NEW</span>}
                          </div>
                          {open && <div className="sv-folder-body">{g.files.map((f, fi) => rowA(f, fi === 0))}</div>}
                        </div>
                      );
                    });
                    const sections = [...customSections, ...kindSections];
                    const newFiles = newFilesFor(detail.id);
                    const latestNewTs = newFiles.reduce((m, f) => (String(f.createdAt || "") > m ? String(f.createdAt) : m), "");
                    return (
                      <>
                        {newFiles.length > 0 && (
                          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", borderRadius: 10, padding: "9px 12px", fontSize: 12.5, marginBottom: 10 }}>
                            <span>🆕 <b>{newFiles.length} new file{newFiles.length !== 1 ? "s" : ""}</b> from {detail.assignedDesignerName || "the designer"} — highlighted below until you acknowledge.</span>
                            <button className="sv-btn sv-btn--sm sv-btn--success" style={{ marginLeft: "auto" }} onClick={() => ask(`Acknowledge ${newFiles.length} new file(s)? The highlight will clear.`, () => acknowledgeDesign(detail.id, latestNewTs))}>✓ Acknowledge</button>
                          </div>
                        )}
                        {myDrafts.length > 0 && detail.status !== "Draft" && <button className="sv-btn sv-btn--sm sv-btn--ghost" style={{ marginBottom: 10 }} onClick={() => ask(`Send ${myDrafts.length} file(s) to the designer now? They'll be notified.`, async () => { const n = myDrafts.length; await releaseDesign(detail.id, "admin"); pushNotification && pushNotification(`📎 ${n} new file(s) added by Admin on ${detail.clientName} — open Files & Versions.`, "review"); })}>📤 Send {myDrafts.length} file(s) to designer</button>}
                        {links.length > 0 && <div style={{ marginBottom: 10 }}><div className="sv-section-label">Links</div>{links.map((l) => (<div key={l.id} className="sv-fileitem" style={{ marginTop: 6 }}><span style={{ width: 36, height: 36, borderRadius: 6, background: "#EEF2FF", display: "flex", alignItems: "center", justifyContent: "center", flex: "none", color: "#4338CA", fontWeight: 800 }}>🔗</span><div style={{ minWidth: 0, flex: 1 }}><div style={{ fontSize: 13, fontWeight: 600 }}>{l.label}{!l.released && <span className="sv-file-draft">not sent</span>}</div><div style={{ fontSize: 11, color: "#64748B", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.url}</div></div><a className="sv-btn sv-btn--sm sv-btn--ghost" href={l.url} target="_blank" rel="noreferrer">Open</a><button className="sv-btn sv-btn--sm sv-btn--danger" onClick={() => ask("Remove this link?", () => deleteDesignLink(detail.id, l.id))}>×</button></div>))}</div>}
                        {sections.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 12.5 }}>No files yet. Pick a type and upload — every upload is versioned and stays private until sent.</p> : sections}
                      </>
                    );
                  })()}
                </div>
              </div>
              <div className="sv-ws-right">
                <div className="sv-card sv-ws-summary">
                  <div className="sv-section-label">Project Summary</div>
                  {metaCell("Domain / Brand", detail.companyName ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, padding: "2px 9px", borderRadius: 999, background: brandStyle(detail.companyName).bg, color: brandStyle(detail.companyName).fg }}>{brandFor(detail.companyName) && brandFor(detail.companyName).logo ? <img src={brandFor(detail.companyName).logo} alt="" style={{ height: 14, borderRadius: 2 }} /> : <span style={{ width: 10, height: 10, borderRadius: 3, background: brandStyle(detail.companyName).solid }} />}{detail.companyName}</span> : "—")}
                  {metaCell("Project Title", detail.magazineName)}
                  {metaCell("Edition", detail.edition)}
                  {metaCell("Designer", detail.assignedDesignerName)}
                  {metaCell("Priority", <span>{badge(detail.priority, designPriorityStyle(detail.priority))}</span>)}
                  {metaCell("Due Date", detail.dueDate ? fmtDate(detail.dueDate) : "—")}
                  {metaCell("Current Stage", <span>{badge(stg, sc)}</span>)}
                  {metaCell("Files", pf.length)}
                  {metaCell("Last Updated", la ? new Date(la).toLocaleString() : "—")}
                </div>
                <div className="sv-card">
                  <div className="sv-section-label">Quick Actions</div>
                  <div className="sv-ws-quick">
                    <button className="sv-ws-abtn sv-ws-abtn--edit" onClick={() => openEdit(detail)}><Pencil size={14} /> Edit Project</button>
                    <button className="sv-ws-abtn sv-ws-abtn--danger" onClick={() => setConfirmDel(detail)}>Delete Project</button>
                  </div>
                </div>
              </div>
            </div>
            <div className="sv-card">
              <div className="sv-section-label">Activity Timeline</div>
              {(() => {
                const acts = designActivity.filter((a) => a.projectId === detail.id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 10);
                if (acts.length === 0) return <p className="sv-text-muted" style={{ fontSize: 12.5, marginTop: 4 }}>No activity yet.</p>;
                return (
                  <div className="sv-activity-scroll" style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                    {acts.map((a) => (
                      <div key={a.id} style={{ display: "flex", gap: 10 }}>
                        <div style={{ width: 8, height: 8, borderRadius: 999, background: a.type === "revision" ? "#C2410C" : a.type === "upload" ? "#2563EB" : a.type === "status" ? "#15803D" : a.type === "message" ? "#7C3AED" : "#94A3B8", marginTop: 5, flex: "none" }} />
                        <div style={{ fontSize: 12.5, color: "#334155" }}>
                          <strong>{a.type === "created" ? "Project created" : a.type === "status" ? `Status → ${a.meta}` : a.type === "upload" ? `Uploaded ${a.meta}` : a.type === "revision" ? "Revision requested" : a.type === "message" ? "Message" : "Update"}</strong>
                          {(a.type === "revision" || a.type === "message") && a.comment ? <span> — {a.comment}</span> : null}
                          <span className="sv-text-muted"> · {a.actorName} · {a.createdAt ? new Date(a.createdAt).toLocaleString() : ""}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        );
      })()}

      {priPopup && (
        <div onClick={() => setPriPopup(null)} style={{ position: "fixed", top: 22, right: 22, zIndex: 10050, minWidth: 280, maxWidth: 360, background: "#fff", borderRadius: 14, boxShadow: "0 18px 48px rgba(15,23,42,.28)", borderLeft: `6px solid ${priPopup.kind === "completed" ? "#16A34A" : priPopup.kind === "hold" ? "#64748B" : priPopup.kind === "resume" ? "#2563EB" : (designPriorityStyle(priPopup.priority).fg)}`, padding: "14px 16px", cursor: "pointer", animation: "sv-pl-modal-in .2s ease" }}>
          <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".06em", color: "#94A3B8", textTransform: "uppercase" }}>{priPopup.kind === "priority" ? "Priority updated" : priPopup.kind === "completed" ? "Project completed" : priPopup.kind === "hold" ? "Project on hold" : "Project resumed"}</div>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A", margin: "4px 0 8px" }}>{priPopup.name}</div>
          {priPopup.kind === "priority"
            ? <span style={{ display: "inline-block", fontSize: 12.5, fontWeight: 800, padding: "4px 12px", borderRadius: 999, background: designPriorityStyle(priPopup.priority).bg, color: designPriorityStyle(priPopup.priority).fg }}>{priPopup.priority === "High" ? "🔥 " : ""}{priPopup.priority} priority</span>
            : <span style={{ fontSize: 12.5, fontWeight: 700, color: "#475569" }}>{priPopup.priority}</span>}
        </div>
      )}
      {flowAsk && (
        <div className="sv-modal-overlay" onClick={() => { flowAsk.onNo && flowAsk.onNo(); setFlowAsk(null); }}>
          <div className="sv-modal sv-confirm" onClick={(e) => e.stopPropagation()}>
            <p className="sv-confirm-msg">{flowAsk.message}</p>
            <p className="sv-confirm-sub">Do you want to proceed?</p>
            <div className="sv-confirm-actions">
              <button className="sv-btn sv-btn--outline" onClick={() => { flowAsk.onNo && flowAsk.onNo(); setFlowAsk(null); }}>No</button>
              <button className="sv-btn sv-btn--success" onClick={() => { const fn = flowAsk.onYes; setFlowAsk(null); fn && fn(); }}>Yes</button>
            </div>
          </div>
        </div>
      )}

      {archiveAsk && (
        <div className="sv-modal-overlay" onClick={() => { setArchiveAsk(null); setArchiveReason(""); }}>
          <div className="sv-modal" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <div className="sv-modal-header"><span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>{archiveAsk.mode === "delete" ? "Delete Project" : "Archive Project"}</span><button className="sv-modal-close" onClick={() => { setArchiveAsk(null); setArchiveReason(""); }}>×</button></div>
            <div style={{ padding: "16px 20px" }}>
              <p className="sv-text-muted" style={{ margin: "0 0 10px", fontSize: 12.5 }}>{archiveAsk.mode === "delete" ? "This moves the project to Archive (you can permanently delete it later). A reason is required." : "This moves the project to Archive. You can restore it anytime."}</p>
              <label className="sv-team-ctl"><span>Reason{archiveAsk.mode === "delete" ? " *" : " (optional)"}</span><textarea className="sv-input" rows={3} value={archiveReason} onChange={(e) => setArchiveReason(e.target.value)} placeholder="e.g. Duplicate entry, project cancelled…" style={{ resize: "vertical" }} /></label>
            </div>
            <div className="sv-modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "12px 20px" }}>
              <button className="sv-btn sv-btn--outline" onClick={() => { setArchiveAsk(null); setArchiveReason(""); }}>Cancel</button>
              <button className="sv-btn sv-btn--danger-solid" onClick={doArchive} disabled={archiveAsk.mode === "delete" && !archiveReason.trim()}>{archiveAsk.mode === "delete" ? "Delete → Archive" : "Archive"}</button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit modal */}
      {form && (
        <div className="sv-modal-overlay" onClick={() => setForm(null)}>
          <div className="sv-modal" style={{ maxWidth: 640, maxHeight: "90vh", display: "flex", flexDirection: "column" }} onClick={(ev) => ev.stopPropagation()}>
            <div className="sv-modal-header" style={{ flexShrink: 0 }}>
              <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>{isNew ? "New Design Project" : "Edit Project"}</span>
              <button className="sv-modal-close" onClick={() => setForm(null)}>×</button>
            </div>
            <div style={{ overflowY: "auto", padding: "16px 20px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
              {field("Client Name *", <input className="sv-input" value={form.clientName} onChange={(e) => upd("clientName", e.target.value)} placeholder="Client name" />)}
              {field("Project Title *", <input className="sv-input" value={form.magazineName} onChange={(e) => upd("magazineName", e.target.value)} placeholder="e.g. Top 10 Leaders" />)}
              {field("Domain / Brand *", (
                <div>
                  <select className="sv-select" value={brandFor(form.companyName) ? form.companyName : "__custom__"} onChange={(e) => { if (e.target.value !== "__custom__") upd("companyName", e.target.value); }}>
                    {(brandDomains || []).map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
                    <option value="__custom__">Custom / type below…</option>
                  </select>
                  <input className="sv-input" style={{ marginTop: 6 }} value={form.companyName} onChange={(e) => upd("companyName", e.target.value)} placeholder="e.g. CIO Visionaries" />
                  {brandFor(form.companyName) && (
                    <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "#475569" }}>
                      {brandFor(form.companyName).logo ? <img src={brandFor(form.companyName).logo} alt="" style={{ height: 16, borderRadius: 3 }} /> : null}
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 12, height: 12, borderRadius: 3, background: brandFor(form.companyName).color }} /> Brand theme applied</span>
                    </div>
                  )}
                </div>
              ))}
              {field("Edition *", <input className="sv-input" value={form.edition} onChange={(e) => upd("edition", e.target.value)} placeholder="e.g. Jan 2026" />)}
              {field("Assign Designer *", (
                <select className="sv-select" value={form.assignedDesigner} onChange={(e) => setDesigner(e.target.value)}>
                  <option value="">Select designer…</option>{employees.filter((e) => e.status !== "terminated" && (e.department || "").toLowerCase() === "design").map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                  {employees.filter((e) => e.status !== "terminated" && (e.department || "").toLowerCase() !== "design").map((e) => <option key={e.id} value={e.id}>{e.name}{e.department ? ` (${e.department})` : ""}</option>)}
                </select>
              ))}
              {!isNew && <>
                {field("Due Date", <input className="sv-input" type="date" value={form.dueDate || ""} onChange={(e) => upd("dueDate", e.target.value)} />)}
                {field("Priority", <select className="sv-select" value={form.priority} onChange={(e) => upd("priority", e.target.value)}>{["Low", "Medium", "High", "Urgent"].map((s) => <option key={s} value={s}>{s}</option>)}</select>)}
                {field("Current Stage", <select className="sv-select" value={form.status} onChange={(e) => upd("status", e.target.value)}>{DESIGN_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>)}
                <div style={{ gridColumn: "1 / -1" }}>{field("Instructions for Designer", <textarea className="sv-input" rows={3} value={form.instructions} onChange={(e) => upd("instructions", e.target.value)} placeholder="Theme, colours, references, brand guidelines, notes…" style={{ resize: "vertical" }} />)}</div>
                <div style={{ gridColumn: "1 / -1" }}>{field("Internal Notes", <textarea className="sv-input" rows={2} value={form.internalNotes} onChange={(e) => upd("internalNotes", e.target.value)} placeholder="Private notes (not shown to designer)" style={{ resize: "vertical" }} />)}</div>
              </>}
            </div>
            <div className="sv-flex sv-justify-between" style={{ padding: "12px 20px", borderTop: "1px solid #F1F5F9", flexShrink: 0, alignItems: "center" }}>
              <span className="sv-text-muted" style={{ fontSize: 12 }}>* Client name is required</span>
              <div className="sv-flex sv-gap-sm">
                <button className="sv-btn sv-btn--ghost" onClick={() => setForm(null)}>Cancel</button>
                <button className="sv-btn sv-btn--primary" onClick={save} disabled={saving || !form.clientName.trim()}>{saving ? "Saving…" : isNew ? "Create" : "Save"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Manage Brands / Domains */}
      {brandMgr && (
        <div className="sv-modal-overlay" onClick={() => setBrandMgr(false)}>
          <div className="sv-modal" style={{ maxWidth: 720, maxHeight: "90vh", display: "flex", flexDirection: "column" }} onClick={(ev) => ev.stopPropagation()}>
            <div className="sv-modal-header" style={{ flexShrink: 0 }}>
              <span className="sv-text-navy sv-font-800" style={{ fontSize: 16 }}>🎨 Domains / Brands</span>
              <button className="sv-modal-close" onClick={() => setBrandMgr(false)}>×</button>
            </div>
            <div style={{ overflowY: "auto", padding: "14px 20px" }}>
              <p className="sv-text-muted" style={{ fontSize: 12, marginTop: 0 }}>Set up each domain once (e.g. AWL, CIO). New projects can pick a domain and instantly get its logo &amp; colour.</p>
              {brandRows.length === 0 ? <p className="sv-text-muted" style={{ fontSize: 12.5 }}>No brands yet — add your first below.</p> : (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {brandRows.map((b, i) => (
                    <div key={b.id || i} style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: "8px 10px" }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.4fr auto auto auto", gap: 8, alignItems: "center" }}>
                        <input className="sv-input" placeholder="Brand name (e.g. AWL)" value={b.name} onChange={(e) => updBrandRow(i, { name: e.target.value })} />
                        <input className="sv-input" placeholder="Website (e.g. www.awl.com)" value={b.website || ""} onChange={(e) => updBrandRow(i, { website: e.target.value })} />
                        <input type="color" value={b.color || "#2563EB"} onChange={(e) => updBrandRow(i, { color: e.target.value })} title="Brand colour" style={{ width: 40, height: 34, border: "1px solid #E2E8F0", borderRadius: 8, background: "none", cursor: "pointer" }} />
                        <label className="sv-btn sv-btn--sm sv-btn--ghost" style={{ cursor: "pointer" }}>{b.logo ? "Change logo" : "Upload logo"}<input type="file" accept="image/*" hidden onChange={(e) => onBrandLogo(i, e)} /></label>
                        <button className="sv-btn sv-btn--sm sv-btn--danger" onClick={() => delBrandRow(i)}>×</button>
                      </div>
                      {b.logo && (
                        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
                          <span style={{ fontSize: 11.5, color: "#64748B", whiteSpace: "nowrap" }}>Logo size</span>
                          <input type="range" min="60" max="260" value={b.logoZoom || 120} onChange={(e) => updBrandRow(i, { logoZoom: +e.target.value })} style={{ flex: 1 }} />
                          <span style={{ fontSize: 11.5, width: 42, textAlign: "right", color: "#334155" }}>{b.logoZoom || 120}%</span>
                          <span style={{ width: 120, height: 40, border: "1px solid #EEF2F7", borderRadius: 8, overflow: "hidden", display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#fff", flex: "none" }} title="Preview"><img src={b.logo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", transform: `scale(${(b.logoZoom || 120) / 100})` }} /></span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <button className="sv-btn sv-btn--sm sv-btn--ghost" style={{ marginTop: 12 }} onClick={addBrandRow}><Plus size={13} /> Add brand</button>
            </div>
            <div className="sv-flex sv-justify-between" style={{ padding: "12px 20px", borderTop: "1px solid #F1F5F9", flexShrink: 0, alignItems: "center" }}>
              <span className="sv-text-muted" style={{ fontSize: 12 }}>Colour &amp; logo apply to every project on that domain.</span>
              <div className="sv-flex sv-gap-sm">
                <button className="sv-btn sv-btn--ghost" onClick={() => setBrandMgr(false)}>Cancel</button>
                <button className="sv-btn sv-btn--primary" onClick={saveBrands} disabled={brandSaving}>{brandSaving ? "Saving…" : "Save brands"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {confirmDel && (
        <div className="sv-modal-overlay" onClick={() => setConfirmDel(null)}>
          <div className="sv-modal" style={{ maxWidth: 380 }} onClick={(ev) => ev.stopPropagation()}>
            <div className="sv-modal-header"><span className="sv-text-navy sv-font-800" style={{ fontSize: 15 }}>Delete project?</span><button className="sv-modal-close" onClick={() => setConfirmDel(null)}>×</button></div>
            <div style={{ padding: "16px 20px", fontSize: 13.5, color: "#475569" }}>This permanently removes the project for <strong>{confirmDel.clientName}</strong>. This cannot be undone.</div>
            <div className="sv-flex sv-justify-between" style={{ padding: "12px 20px", borderTop: "1px solid #F1F5F9" }}>
              <button className="sv-btn sv-btn--ghost" onClick={() => setConfirmDel(null)}>Cancel</button>
              <button className="sv-btn sv-btn--danger" onClick={doDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
