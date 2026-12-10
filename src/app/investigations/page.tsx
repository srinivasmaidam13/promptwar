"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Cpu, ShieldAlert } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";
import { LangGraphPipeline } from "@/components/LangGraphPipeline";
import { formatRelativeDate } from "@/lib/reports";

export default function InvestigationsPage() {
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    apiFetch("/api/investigations/dashboard")
      .then(setData)
      .catch((err) => setError(err.message));
  }, [user]);

  if (authLoading) return <p className="text-sm text-slate-600">Loading AI Detective…</p>;
  if (!user) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">Sign in to view AI Detective investigations</h1>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Sign in
        </Link>
      </Card>
    );
  }

  const dist = data?.confidence_distribution || { Strong: 0, Possible: 0, Weak: 0 };
  const totalDist = Math.max(1, dist.Strong + dist.Possible + dist.Weak);

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-700">
          <Cpu className="h-4 w-4" /> LangGraph Orchestration Hub
        </div>
        <h1 className="text-2xl font-semibold text-slate-900">AI Detective Dashboard</h1>
        <p className="text-sm text-slate-600">
          Inspect ranked multi-agent match leads, confidence distributions, and real-time pipeline logs.
        </p>
      </div>

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-[1.25fr_0.75fr]">
        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold text-slate-900">Ranked Potential Matches</h2>
          {!data?.matches?.length ? (
            <p className="text-sm text-slate-600">No potential matches in your scope yet.</p>
          ) : (
            <div className="space-y-3">
              {data.matches.map((m: any) => (
                <div key={m.id} className="rounded-xl border border-slate-200 p-4 transition hover:border-blue-300">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-semibold text-slate-900">{m.lost_item_name}</h3>
                        <span className="text-xs text-slate-400">matched with</span>
                        <span className="text-sm font-medium text-slate-800">{m.found_item_name}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {m.last_known_location} ↔ {m.discovery_location}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-slate-950 px-3 py-1 text-xs font-bold text-white">
                        {m.overall_score}%
                      </span>
                      <StatusBadge label={m.confidence_tier} />
                    </div>
                  </div>

                  <p className="mt-2 text-xs text-slate-600">{m.explanation}</p>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    <div className="flex flex-wrap gap-1.5">
                      {(m.matching_characteristics || []).slice(0, 3).map((c: string) => (
                        <span key={c} className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700">
                          {c}
                        </span>
                      ))}
                      {m.flagged_for_admin === 1 && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                          <ShieldAlert className="h-3 w-3" /> Flagged for review
                        </span>
                      )}
                    </div>
                    <Link
                      href={`/matches/${m.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                    >
                      Open Investigation Room <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold text-slate-900">Match Confidence Distribution</h2>
          <div className="space-y-3">
            {[
              { label: "Strong (85%+)", count: dist.Strong, bar: "bg-emerald-600" },
              { label: "Possible (70–84%)", count: dist.Possible, bar: "bg-blue-600" },
              { label: "Weak (50–69%)", count: dist.Weak, bar: "bg-amber-500" },
            ].map((row) => (
              <div key={row.label} className="space-y-1">
                <div className="flex justify-between text-xs font-medium text-slate-700">
                  <span>{row.label}</span>
                  <span>{row.count}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className={`h-full ${row.bar}`} style={{ width: `${Math.round((row.count / totalDist) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="mb-2 text-sm font-semibold text-slate-900">Recent Pipeline Events</h3>
            <ul className="space-y-2">
              {(data?.recent_agent_activity || []).slice(0, 6).map((log: any) => (
                <li key={log.id} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                  <div className="flex items-center justify-between font-semibold text-slate-800">
                    <span>{log.agent_name}</span>
                    <span className="font-mono text-[10px] text-slate-500">{log.duration_ms}ms</span>
                  </div>
                  <p className="mt-0.5 text-slate-600">{log.action}</p>
                  <p className="mt-0.5 text-[10px] text-slate-400">{formatRelativeDate(log.created_at)}</p>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>

      {data?.recent_agent_activity?.length > 0 && (
        <Card className="space-y-3 p-6">
          <h2 className="text-lg font-semibold text-slate-900">Latest 6-Stage LangGraph Telemetry</h2>
          <LangGraphPipeline logs={data.recent_agent_activity.slice(0, 6)} />
        </Card>
      )}
    </div>
  );
}
