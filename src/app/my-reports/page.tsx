"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, RefreshCw } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, mediaUrl } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";
import { formatRelativeDate } from "@/lib/reports";

export default function MyReportsPage() {
  const { user } = useAuth();
  const [data, setData] = useState<{ lost_reports: any[]; found_reports: any[] }>({
    lost_reports: [],
    found_reports: [],
  });
  const [banner, setBanner] = useState("");
  const [busyId, setBusyId] = useState("");

  const load = async () => {
    const res = await apiFetch<{ lost_reports: any[]; found_reports: any[] }>("/api/reports/my");
    setData(res);
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  async function toggleWatchlist(id: string, current: number) {
    setBusyId(id);
    try {
      await apiFetch(`/api/reports/lost/${id}/watchlist`, {
        method: "POST",
        body: JSON.stringify({ enabled: !current }),
      });
      await load();
    } finally {
      setBusyId("");
    }
  }

  async function reinvestigate(type: "lost" | "found", id: string) {
    setBusyId(id);
    setBanner("");
    try {
      const res = await apiFetch<any>(`/api/reports/${type}/${id}/reinvestigate`, { method: "POST" });
      setBanner(res.context_summary || "Re-investigation complete.");
      await load();
    } finally {
      setBusyId("");
    }
  }

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">Sign in to view your reports</h1>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Sign in
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">My Reports &amp; Auto-Hunt Watchlists</h1>
        <p className="text-sm text-slate-600">
          Toggle proactive Auto-Hunt alerts or trigger an instant 6-agent re-investigation against new submissions.
        </p>
      </div>

      {banner && <p className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-sm text-blue-900">{banner}</p>}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Lost Reports ({data.lost_reports.length})</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {data.lost_reports.map((r) => (
            <Card key={r.id} className="flex flex-col justify-between gap-3 p-5">
              <div className="flex gap-4">
                {r.primary_image_url && (
                  <img src={mediaUrl(r.primary_image_url) || ""} alt={r.item_name} className="h-20 w-20 rounded-xl object-cover" />
                )}
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{r.item_name}</h3>
                    <StatusBadge label={r.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    {r.category} · {r.last_known_location} · {formatRelativeDate(r.lost_at)}
                  </p>
                  <p className="line-clamp-2 text-xs text-slate-600">{r.description}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => void toggleWatchlist(r.id, r.watchlist_enabled)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    r.watchlist_enabled ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"
                  }`}
                >
                  {r.watchlist_enabled ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  Auto-Hunt: {r.watchlist_enabled ? "Armed" : "Paused"}
                </button>
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => void reinvestigate("lost", r.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Re-run AI Detective
                </button>
              </div>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-900">Found Reports ({data.found_reports.length})</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {data.found_reports.map((r) => (
            <Card key={r.id} className="flex flex-col justify-between gap-3 p-5">
              <div className="flex gap-4">
                {r.primary_image_url && (
                  <img src={mediaUrl(r.primary_image_url) || ""} alt={r.item_name} className="h-20 w-20 rounded-xl object-cover" />
                )}
                <div className="flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{r.item_name}</h3>
                    <StatusBadge label={r.status} />
                  </div>
                  <p className="text-xs text-slate-500">
                    {r.detected_category} · {r.discovery_location} · {formatRelativeDate(r.found_at)}
                  </p>
                  <p className="line-clamp-2 text-xs text-slate-600">{r.description}</p>
                </div>
              </div>
              <div className="flex justify-end border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={busyId === r.id}
                  onClick={() => void reinvestigate("found", r.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Re-run AI Detective
                </button>
              </div>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
