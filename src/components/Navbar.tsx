"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Award,
  Bell,
  LogOut,
  Menu,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { UNREAD_COUNT_EVENT } from "@/lib/notifications";

export function Navbar() {
  const pathname = usePathname();
  const { user, logout, sseConnected } = useAuth();
  const [unread, setUnread] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
    if (!user) {
      setUnread(0);
      return;
    }
    const request = new AbortController();
    apiFetch<{ unread_count: number }>("/api/notifications/unread-count", { signal: request.signal })
      .then((res) => setUnread(res.unread_count || 0))
      .catch(() => {});
    return () => request.abort();
  }, [user, pathname]);

  useEffect(() => {
    const update = (event: Event) => setUnread((event as CustomEvent<number>).detail);
    window.addEventListener(UNREAD_COUNT_EVENT, update);
    return () => window.removeEventListener(UNREAD_COUNT_EVENT, update);
  }, []);

  const isAdmin = user?.role === "campus_admin" || user?.role === "super_admin";

  const navLinks = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/investigations", label: "AI Detective" },
    { href: "/lost-items", label: "Lost Items" },
    { href: "/found-items", label: "Found Items" },
    { href: "/report-lost", label: "Report Lost" },
    { href: "/report-found", label: "Report Found" },
    { href: "/my-reports", label: "My Reports" },
    { href: "/recovery", label: "Recovery" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 xl:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight text-slate-900">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
              <Search className="h-4 w-4" />
            </span>
            <span className="hidden sm:inline">Detective Pro</span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-0.5 xl:flex">
            {navLinks.map((item) => {
              const active = pathname === item.href || pathname.startsWith(item.href + "/");
              return (
                <Link
                  key={item.href}
                  aria-current={active ? "page" : undefined}
                  href={item.href}
                  className={`rounded-lg px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                    active ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {isAdmin && (
              <Link
                href="/admin"
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  pathname.startsWith("/admin")
                    ? "bg-blue-50 text-blue-700"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/settings"
            className="hidden items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 sm:inline-flex"
          >
            <Settings className="h-3.5 w-3.5 text-blue-600" />
            Settings
          </Link>

          {user ? (
            <>
              <span
                title={sseConnected ? "Real-time event stream connected" : "Connecting live stream"}
                className={`hidden items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium md:inline-flex ${
                  sseConnected ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                }`}
              >
                <Radio className="h-3 w-3" />
                {sseConnected ? "Live" : "Sync"}
              </span>

              <span
                title="Good-Samaritan Trust Karma"
                className="hidden items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 sm:inline-flex"
              >
                <Award className="h-3.5 w-3.5 text-amber-600" />
                {user.karma_points ?? 100}
              </span>

              <Link
                href="/notifications"
                className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unread > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                    {unread > 9 ? "9+" : unread}
                  </span>
                )}
              </Link>

              <Link
                href="/dashboard"
                className="hidden items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 md:inline-flex"
              >
                <UserIcon className="h-3.5 w-3.5" />
                <span className="max-w-28 truncate">{user.full_name}</span>
              </Link>

              <button
                type="button"
                onClick={() => void logout()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-blue-800"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>

      {mobileOpen && (
        <nav id="mobile-nav" className="border-t border-slate-200 bg-white px-4 py-3 xl:hidden">
          <div className="grid grid-cols-2 gap-1.5">
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3 py-2 text-sm font-medium ${
                  pathname === item.href ? "bg-blue-50 text-blue-700" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {item.label}
              </Link>
            ))}
            {isAdmin && (
              <Link href="/admin" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
                Admin Center
              </Link>
            )}
            <Link href="/settings" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
              Settings
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
