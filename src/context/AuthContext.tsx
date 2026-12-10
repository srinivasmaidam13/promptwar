"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { publishUnreadCount } from "@/lib/notifications";

export interface UserProfile {
  id: string;
  email: string;
  role: "student" | "campus_admin" | "super_admin";
  full_name: string;
  student_id?: string | null;
  phone?: string | null;
  department?: string | null;
  campus_id?: string | null;
  campus_name?: string | null;
  karma_points?: number;
  verified_recoveries?: number;
  trust_tier?: string;
  email_notifications?: boolean;
  push_notifications?: boolean;
}

interface LiveToast {
  id: string;
  title: string;
  body: string;
  match_id?: string | null;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  sseConnected: boolean;
  refreshUser: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (payload: {
    email: string;
    password: string;
    full_name: string;
    student_id?: string;
    department?: string;
  }) => Promise<UserProfile>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [sseConnected, setSseConnected] = useState(false);
  const [toast, setToast] = useState<LiveToast | null>(null);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: UserProfile }>("/api/auth/me");
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  // Real-time SSE stream when authenticated
  useEffect(() => {
    if (!user) {
      setSseConnected(false);
      return;
    }
    const source = new EventSource("/api/notifications/stream", { withCredentials: true });
    source.addEventListener("connected", () => setSseConnected(true));
    source.addEventListener("notification", (evt) => {
      try {
        const data = JSON.parse((evt as MessageEvent).data);
        if (typeof data.unread_count === "number") {
          publishUnreadCount(data.unread_count);
        }
        setToast({
          id: data.id || String(Date.now()),
          title: data.title,
          body: data.body,
          match_id: data.match_id,
        });
      } catch {
        // ignore parse issues
      }
    });
    source.onerror = () => {
      setSseConnected(false);
    };
    return () => {
      source.close();
      setSseConnected(false);
    };
  }, [user]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(timer);
  }, [toast]);

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setUser(res.user);
    return res.user;
  };

  const register = async (payload: {
    email: string;
    password: string;
    full_name: string;
    student_id?: string;
    department?: string;
  }) => {
    const res = await apiFetch<{ user: UserProfile }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    publishUnreadCount(0);
  };

  return (
    <AuthContext.Provider value={{ user, loading, sseConnected, refreshUser, login, register, logout }}>
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-2xl border border-blue-200 bg-slate-950 p-4 text-white shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">Live Detective Alert</p>
              <p className="mt-1 text-sm font-semibold">{toast.title}</p>
              <p className="mt-0.5 text-xs text-slate-300">{toast.body}</p>
              {toast.match_id && (
                <a
                  href={`/matches/${toast.match_id}`}
                  className="mt-2 inline-block text-xs font-semibold text-sky-300 underline underline-offset-4"
                >
                  Open match dossier
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs text-slate-400 hover:text-white"
              aria-label="Dismiss notification"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
