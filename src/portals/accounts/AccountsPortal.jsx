import { useState } from "react";
import { LayoutDashboard, Receipt, FileText, ClipboardCheck, PenLine, DollarSign, Users, Folder, BarChart3 } from "lucide-react";
import { useAccountsAuth } from "./AccountsAuthContext";
import { useAppData } from "../../data/AppDataContext";
import Sidebar from "../../components/layout/Sidebar";
import logo from "../../assets/successviews-logo.png";
import {
  AccOverviewTab, AccExpensesTab, AccInsertionOrdersTab,
  AccConfirmationOrdersTab, AccSignedConfirmationsTab,
  AccPaymentsTab, AccSalaryTab, AccDocumentsTab, AccReportsTab,
} from "./AccountsTabs";

const NAV = [
  { key: "overview",       label: "Overview",              icon: <LayoutDashboard size={17} /> },
  { key: "expenses",       label: "Expenses",              icon: <Receipt size={17} /> },
  { key: "insertion",      label: "Insertion Orders",      icon: <FileText size={17} /> },
  { key: "confirmation",   label: "Confirmation Orders",   icon: <ClipboardCheck size={17} /> },
  { key: "signed",         label: "Signed Confirmations",  icon: <PenLine size={17} /> },
  { key: "payments",       label: "Payments Received",     icon: <DollarSign size={17} /> },
  { key: "salary",         label: "Salary & Freelancer",   icon: <Users size={17} /> },
  { key: "documents",      label: "Documents Library",     icon: <Folder size={17} /> },
  { key: "reports",        label: "Reports & Export",      icon: <BarChart3 size={17} /> },
];

export default function AccountsPortal() {
  const { accountsUser, logout } = useAccountsAuth();
  const { theme, toggleTheme } = useAppData();
  const [tab, setTab] = useState("overview");

  const TAB_COMPONENTS = {
    overview:     <AccOverviewTab user={accountsUser} />,
    expenses:     <AccExpensesTab user={accountsUser} />,
    insertion:    <AccInsertionOrdersTab user={accountsUser} />,
    confirmation: <AccConfirmationOrdersTab user={accountsUser} />,
    signed:       <AccSignedConfirmationsTab user={accountsUser} />,
    payments:     <AccPaymentsTab user={accountsUser} />,
    salary:       <AccSalaryTab user={accountsUser} />,
    documents:    <AccDocumentsTab user={accountsUser} />,
    reports:      <AccReportsTab user={accountsUser} />,
  };

  return (
    <div className="sv-app-shell">
      <Sidebar
        logo={logo}
        brandTitle={accountsUser?.name || "Accountant"}
        brandSubtitle="Accounts Portal"
        profileVariant="teal"
        nav={NAV}
        active={tab}
        onSelect={setTab}
        onSignOut={logout}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
      <main className="sv-main">
        {TAB_COMPONENTS[tab]}
      </main>
    </div>
  );
}
