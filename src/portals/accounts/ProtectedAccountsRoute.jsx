import { Navigate } from "react-router-dom";
import { useAccountsAuth } from "./AccountsAuthContext";

export default function ProtectedAccountsRoute({ children }) {
  const { accountsUser } = useAccountsAuth();
  if (accountsUser === undefined) return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F2F5FF" }}>
      <div className="sv-spinner" role="status" aria-label="Loading" />
    </div>
  );
  if (!accountsUser) return <Navigate to="/accounts/login" replace />;
  return children;
}
