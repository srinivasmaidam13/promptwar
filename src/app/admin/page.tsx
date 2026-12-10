"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BarChart3, ShieldCheck, Users } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";
import { CampusMap } from "@/components/CampusMap";
import { formatRelativeDate } from "@/lib/reports";

export default function AdminDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    apiFetch("/api/admin/overview")
      .then(setData)
      .catch((err) => setError(err.message));
  }, [user]);

  if (!user || (user.role !== "campus_admin" && user.role !== "super_admin")) {
    return (
      <Card className="mx-auto max-w-lg space-y-3 p-8 text-center">
        <h1 className="text-xl font-semibold">Campus Administrator access required</h1>
        <p className="text-sm text-slate-600">Sign in with an administrator account to access campus triage and hotspot analytics.</p>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Sign in
        </Link>
      </Card>
    );
  }

  if (error) return <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>;
  if (!data) return <p className="text-sm text-slate-600">Loading administrator overview…</p>;

  const m = data.metrics;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-700">
            <ShieldCheck className="h-4 w-4" /> Campus Safety &amp; Operations
          </div>
          <h1 className="text-2xl font-semibold text-slate-900">Administrator Command Center</h1>
        </div>
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50"
        >
          <Users className="h-4 w-4" /> Manage Users &amp; Trust
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          { label: "Total Lost", val: m.total_lost },
          { label: "Total Found", val: m.total_found },
          { label: "Recovered", val: m.total_recovered },
          { label: "Recovery Rate", val: `${m.recovery_rate_pct}%` },
          { label: "Pending Staff Review", val: m.pending_reviews },
        ].map((item) => (
          <Card key={item.label} className="p-5">
            <span className="text-xs font-medium text-slate-500">{item.label}</span>
            <p className="mt-2 text-2xl font-bold text-slate-900">{item.val}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Card className="space-y-3 p-6">
          <h2 className="text-lg font-semibold text-slate-900">Campus Spatial Heatmap &amp; Report Pins</h2>
          <CampusMap points={data.map_points} hotspots={data.hotspots} height="340px" />
        </Card>

        <Card className="space-y-4 p-6">
          <h2 className="flex items-center gap-1.5 text-lg font-semibold text-slate-900">
            <BarChart3 className="h-4 w-4 text-blue-600" /> Category Breakdown
          </h2>
          <div className="space-y-2.5">
            {(data.category_breakdown || []).map((c: any) => (
              <div key={c.category} className="flex items-center justify-between text-sm">
                <span className="text-slate-700">{c.category}</span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-800">
                  {c.total}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="mb-2 text-sm font-semibold text-slate-900">Top Campus Hotspots</h3>
            <ul className="space-y-2 text-xs text-slate-600">
              {(data.hotspots || []).slice(0, 4).map((h: any, i: number) => (
                <li key={i} className="flex items-center justify-between rounded-lg bg-orange-50/70 px-3 py-2 text-orange-950">
                  <span className="truncate">{(h.labels || []).join(", ")}</span>
                  <strong className="shrink-0">{h.count} reports</strong>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      <Card className="space-y-4 p-6">
        <h2 className="text-lg font-semibold text-slate-900">Evidence &amp; Dispute Review Queue</h2>
        {!data.review_queue?.length ? (
          <p className="text-sm text-slate-600">No matches waiting for staff review.</p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {data.review_queue.map((item: any) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    {item.lost_item_name} ↔ {item.found_item_name}
                  </p>
                  <p className="text-xs text-slate-500">
                    Confidence: {item.overall_score}% · {item.confidence_tier}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge label={item.status} />
                  <Link
                    href={`/verification/${item.id}`}
                    className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    Review Evidence
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="space-y-3 p-6">
        <h2 className="text-lg font-semibold text-slate-900">Recent Security Audit Trail</h2>
        <ul className="divide-y divide-slate-100 text-xs">
          {(data.recent_audit_logs || []).slice(0, 10).map((log: any) => (
            <li key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="font-medium text-slate-800">
                {log.action} · {log.resource_type}
              </span>
              <span className="text-slate-400">{formatRelativeDate(log.created_at)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
