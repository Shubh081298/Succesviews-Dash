import { createContext, useContext, useState, useEffect } from "react";
import { supabase } from "../../utils/supabaseClient";
import { verifyPassword } from "../../utils/auth";

const STORAGE_KEY = "svd_accounts_session";
const AccountsAuthContext = createContext(null);

export function AccountsAuthProvider({ children }) {
  const [accountsUser, setAccountsUser] = useState(undefined); // undefined = still loading

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      setAccountsUser(raw ? JSON.parse(raw) : null);
    } catch {
      setAccountsUser(null);
    }
  }, []);

  async function login(email, password) {
    try {
      const { data, error } = await supabase
        .from("account_users")
        .select("id, email, name, password_hash, status")
        .ilike("email", email.trim())
        .maybeSingle();

      if (error || !data) return { success: false, error: "No account found for that email." };
      if (data.status === "revoked")  return { success: false, error: "Your account access has been revoked. Contact admin." };
      if (data.status === "paused")   return { success: false, error: "Your account is temporarily paused. Contact admin." };

      const ok = await verifyPassword(password, data.password_hash);
      if (!ok) return { success: false, error: "Incorrect password." };

      const session = { id: data.id, email: data.email, name: data.name };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
      setAccountsUser(session);

      await supabase.from("account_users")
        .update({ last_login: new Date().toISOString() })
        .eq("id", data.id);

      return { success: true };
    } catch (e) {
      return { success: false, error: "Login failed. Please try again." };
    }
  }

  function logout() {
    localStorage.removeItem(STORAGE_KEY);
    setAccountsUser(null);
  }

  return (
    <AccountsAuthContext.Provider value={{ accountsUser, login, logout }}>
      {children}
    </AccountsAuthContext.Provider>
  );
}

export function useAccountsAuth() {
  const ctx = useContext(AccountsAuthContext);
  if (!ctx) throw new Error("useAccountsAuth must be used inside AccountsAuthProvider");
  return ctx;
}
