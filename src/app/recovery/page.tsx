"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, PackageCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";
import { CustodyQrPass } from "@/components/CustodyQrPass";

export default function RecoveryPage() {
  const { user, refreshUser } = useAuth();
  const [recoveries, setRecoveries] = useState<any[]>([]);
  const [readyMatches, setReadyMatches] = useState<any[]>([]);
  const [custodyLoc, setCustodyLoc] = useState("Science & Engineering Library Security Desk");
  const [handoverAt, setHandoverAt] = useState(() => new Date(Date.now() + 7200_000).toISOString().slice(0, 16));
  const [notes, setNotes] = useState("Bring campus photo ID");
  const [codeInputs, setCodeInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const isAdmin = user?.role === "campus_admin" || user?.role === "super_admin";

  const load = async () => {
    try {
      const recRes = await apiFetch<{ recoveries: any[] }>("/api/recovery");
      setRecoveries(recRes.recoveries);
      if (isAdmin) {
        const admRes = await apiFetch<{ review_queue: any[] }>("/api/admin/overview");
        setReadyMatches(admRes.review_queue.filter((m) => m.status === "verification_passed"));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load recoveries");
    }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  async function schedule(matchId: string) {
    setBusyId(matchId);
    setError("");
    try {
      await apiFetch(`/api/recovery/${matchId}/schedule`, {
        method: "POST",
        body: JSON.stringify({
          custody_location: custodyLoc,
          scheduled_handover_at: new Date(handoverAt).toISOString(),
          notes,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scheduling failed");
    } finally {
      setBusyId("");
    }
  }

  async function confirm(matchId: string, role: "owner" | "authority") {
    setBusyId(matchId);
    setError("");
    try {
      await apiFetch(`/api/recovery/${matchId}/confirm`, {
        method: "POST",
        body: JSON.stringify({
          role,
          handover_code: codeInputs[matchId] || "",
        }),
      });
      await load();
      await refreshUser();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confirmation failed");
    } finally {
      setBusyId("");
    }
  }

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">Sign in to manage recovery &amp; QR custody passes</h1>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Sign in
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-blue-700">
          <PackageCheck className="h-4 w-4" /> Dual-Confirmed Handover
        </div>
        <h1 className="text-2xl font-semibold text-slate-900">Recovery &amp; Digital Custody Passes</h1>
        <p className="text-sm text-slate-600">
          Verified owners receive a QR Digital Custody Pass. Both the owner and campus authority confirm handover with the release code or QR token.
        </p>
      </div>

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      {isAdmin && readyMatches.length > 0 && (
        <Card className="space-y-4 border-blue-200 bg-blue-50/40 p-6">
          <h2 className="font-semibold text-slate-900">Approved Matches Ready to Schedule</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              value={custodyLoc}
              onChange={(e) => setCustodyLoc(e.target.value)}
              placeholder="Pickup desk location"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              type="datetime-local"
              value={handoverAt}
              onChange={(e) => setHandoverAt(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Instructions"
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <ul className="divide-y divide-slate-200">
            {readyMatches.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <span className="text-sm font-medium text-slate-900">
                  {m.lost_item_name} ↔ {m.found_item_name} ({m.overall_score}%)
                </span>
                <button
                  type="button"
                  disabled={busyId === m.id}
                  onClick={() => void schedule(m.id)}
                  className="rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Issue QR Custody Pass &amp; Schedule
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {recoveries.length === 0 ? (
        <Card className="p-6 text-sm text-slate-600">
          No scheduled handovers yet. Complete ownership verification and staff approval on a match first.
        </Card>
      ) : (
        <div className="space-y-5">
          {recoveries.map((rec) => {
            const isOwner = rec.owner_user_id === user.id;
            return (
              <Card key={rec.id} className="space-y-4 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold text-slate-900">
                      {rec.lost_item_name} ↔ {rec.found_item_name}
                    </h2>
                    <p className="text-xs text-slate-500">Match confidence: {rec.overall_score}%</p>
                  </div>
                  <StatusBadge label={rec.status} />
                </div>

                <CustodyQrPass
                  qrToken={rec.qr_token}
                  handoverCode={rec.handover_code}
                  custodyLocation={rec.custody_location}
                  scheduledAt={rec.scheduled_handover_at}
                  itemName={rec.lost_item_name}
                  status={rec.status}
                />

                <div className="grid gap-3 text-xs sm:grid-cols-2">
                  <div className={`rounded-xl border p-3 ${rec.owner_confirmed ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-slate-50"}`}>
                    <span className="font-semibold">1. Owner Receipt Confirmation:</span>{" "}
                    {rec.owner_confirmed ? "Confirmed" : "Pending"}
                  </div>
                  <div className={`rounded-xl border p-3 ${rec.finder_or_authority_confirmed ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-slate-50"}`}>
                    <span className="font-semibold">2. Campus Authority Release Confirmation:</span>{" "}
                    {rec.finder_or_authority_confirmed ? "Confirmed" : "Pending"}
                  </div>
                </div>

                {rec.status !== "Recovered" && (isOwner || isAdmin) && (
                  <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                    <input
                      value={codeInputs[rec.match_id] || ""}
                      onChange={(e) => setCodeInputs((prev) => ({ ...prev, [rec.match_id]: e.target.value }))}
                      placeholder="Enter release code or QR token (e.g. REL-...)"
                      className="min-w-64 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                    {isOwner && !rec.owner_confirmed && (
                      <button
                        type="button"
                        disabled={busyId === rec.match_id}
                        onClick={() => void confirm(rec.match_id, "owner")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-semibold text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Confirm Owner Receipt
                      </button>
                    )}
                    {isAdmin && !rec.finder_or_authority_confirmed && (
                      <button
                        type="button"
                        disabled={busyId === rec.match_id}
                        onClick={() => void confirm(rec.match_id, "authority")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white"
                      >
                        <CheckCircle2 className="h-4 w-4" /> Confirm Staff Release
                      </button>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
