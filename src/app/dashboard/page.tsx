"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Award, Cpu, FilePlus2, PackageCheck, Search, ShieldCheck, Sparkles } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    apiFetch("/api/investigations/dashboard")
      .then(setData)
      .catch((err) => setError(err.message));
  }, [user]);

  if (authLoading) return <p className="text-sm text-slate-600">Loading workspace…</p>;
  if (!user) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold text-slate-900">Sign in to view your Command Center</h1>
        <p className="text-sm text-slate-600">Access live AI Detective matches, private verification, and QR custody passes.</p>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Go to Sign in
        </Link>
      </Card>
    );
  }

  const counts = data?.counts || {
    lost_reports: 0,
    found_reports: 0,
    active_investigations: 0,
    potential_matches: 0,
    recovered_items: 0,
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 rounded-3xl bg-slate-950 p-6 text-white sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
            <Sparkles className="h-3.5 w-3.5" />
            {user.role.replace("_", " ")} Command Center
          </div>
          <h1 className="text-2xl font-semibold sm:text-3xl">Welcome back, {user.full_name}</h1>
          <p className="text-sm text-slate-300">
            {user.campus_name || "Northbridge University"} · Trust Tier:{" "}
            <strong className="text-amber-300">{user.trust_tier || "Trusted"}</strong> ({user.karma_points ?? 100} Karma)
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <Link
            href="/report-lost"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
          >
            <FilePlus2 className="h-4 w-4" /> Report Lost
          </Link>
          <Link
            href="/report-found"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
          >
            <Search className="h-4 w-4" /> Report Found
          </Link>
        </div>
      </div>

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Total Lost", val: counts.lost_reports, icon: Search },
          { label: "Total Found", val: counts.found_reports, icon: FilePlus2 },
          { label: "Active Investigations", val: counts.active_investigations, icon: Cpu },
          { label: "Your Matches", val: counts.potential_matches, icon: ShieldCheck },
          { label: "Recovered Items", val: counts.recovered_items, icon: PackageCheck },
        ].map(({ label, val, icon: Icon }) => (
          <Card key={label} className="p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">{label}</span>
              <Icon className="h-4 w-4 text-blue-600" />
            </div>
            <p className="mt-2 text-2xl font-bold text-slate-900">{val}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
        <Card className="space-y-4 p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-900">Your Active Match Leads</h2>
            <Link href="/investigations" className="text-xs font-semibold text-blue-700 hover:underline">
              Open AI Detective Hub
            </Link>
          </div>
          {!data?.matches?.length ? (
            <p className="text-sm text-slate-600">
              No active matches yet. Submit a lost or found report to trigger the 6-stage LangGraph investigation.
            </p>
          ) : (
            <ul className="divide-y divide-slate-200">
              {data.matches.slice(0, 6).map((m: any) => (
                <li key={m.id} className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900">{m.lost_item_name}</span>
                      <span className="text-xs text-slate-400">↔</span>
                      <span className="text-sm text-slate-700">{m.found_item_name}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {m.last_known_location} · {m.confidence_tier} ({m.overall_score}%)
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <StatusBadge label={m.lost_status} />
                    <Link
                      href={`/matches/${m.id}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Inspect <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="space-y-4 p-6">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-600" />
            <h2 className="text-lg font-semibold text-slate-900">Trust &amp; Good-Samaritan Score</h2>
          </div>
          <div className="rounded-xl bg-amber-50/70 p-4">
            <p className="text-3xl font-bold text-amber-900">{user.karma_points ?? 100} pts</p>
            <p className="mt-1 text-xs text-amber-800">
              Tier: <strong>{user.trust_tier || "Trusted"}</strong> · {user.verified_recoveries ?? 0} verified recoveries
            </p>
          </div>
          <p className="text-xs leading-relaxed text-slate-600">
            Earn +15 karma for submitting found items and +35 karma when both parties complete QR-verified handover.
          </p>
          <div className="space-y-2 border-t border-slate-100 pt-3 text-sm">
            <Link href="/my-reports" className="block font-medium text-blue-700 hover:underline">
              Manage Auto-Hunt Watchlists →
            </Link>
            <Link href="/recovery" className="block font-medium text-blue-700 hover:underline">
              View Digital Custody Passes →
            </Link>
            <Link href="/notifications" className="block font-medium text-blue-700 hover:underline">
              Open Real-Time Inbox →
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
