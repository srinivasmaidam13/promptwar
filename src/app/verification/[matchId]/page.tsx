"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, ShieldAlert, ShieldCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";

export default function VerificationPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = use(params);
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch(`/api/investigations/verification/${matchId}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load verification workflow");
    }
  };

  useEffect(() => {
    if (user) void load();
  }, [user, matchId]);

  async function handleSubmitAnswers(e: React.FormEvent) {
    e.preventDefault();
    if (!data?.questions?.length) return;
    setSubmitting(true);
    setError("");
    try {
      await apiFetch(`/api/investigations/verification/${matchId}/submit`, {
        method: "POST",
        body: JSON.stringify({
          answers: data.questions.map((q: any) => ({
            question_id: q.id,
            answer: answers[q.id] || "",
          })),
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdminDecision(decision: "approve" | "reject" | "dispute") {
    setSubmitting(true);
    setError("");
    try {
      await apiFetch(`/api/investigations/verification/${matchId}/admin-review`, {
        method: "POST",
        body: JSON.stringify({ decision, notes: reviewNotes }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">Sign in to access ownership verification</h1>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Sign in
        </Link>
      </Card>
    );
  }

  if (!data) return <p className="text-sm text-slate-600">Loading ownership verification…</p>;

  const isAdmin = user.role === "campus_admin" || user.role === "super_admin";
  const isOwner = data.viewer_role === "owner";

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={`/matches/${matchId}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Match Dossier
      </Link>

      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Ownership Verification</h1>
            <p className="text-sm text-slate-600">
              Match confidence: <strong>{data.match.overall_score}%</strong> · Role view: <strong>{data.viewer_role}</strong>
            </p>
          </div>
          <StatusBadge label={data.match.status} />
        </div>

        {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

        {(isAdmin || data.viewer_role === "finder") && data.private_evidence && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950">
            <p className="font-semibold">Withheld Finder Evidence (Never shown to claimants):</p>
            <p className="mt-1">{data.private_evidence}</p>
          </div>
        )}

        {isOwner && data.match.status !== "verification_passed" && (
          <form onSubmit={handleSubmitAnswers} className="space-y-4">
            {data.questions.length === 0 ? (
              <p className="text-sm text-slate-600">
                No automated questions were generated for this item. Please flag for Campus Administrator inspection.
              </p>
            ) : (
              data.questions.map((q: any, i: number) => (
                <div key={q.id} className="space-y-1.5">
                  <label className="block text-sm font-medium text-slate-800">
                    {i + 1}. {q.question_text}
                  </label>
                  <input
                    required
                    value={answers[q.id] || ""}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="Provide your exact private detail..."
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              ))
            )}
            {data.questions.length > 0 && (
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
              >
                {submitting ? "Evaluating…" : "Submit Verification Answers"}
              </button>
            )}
          </form>
        )}

        {data.responses?.length > 0 && (
          <div className="space-y-3 border-t border-slate-100 pt-4">
            <h2 className="font-semibold text-slate-900">Submitted Verification Attempts</h2>
            {data.responses.map((r: any) => (
              <div key={r.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">
                    Evaluator Score: {r.evaluation_score}% ({r.passed ? "Aligned" : "Needs Review"})
                  </span>
                  {r.suspicious_flag === 1 && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
                      <ShieldAlert className="h-3.5 w-3.5" /> Suspicious mismatch
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600">{r.evaluator_notes}</p>
                {r.admin_decision && (
                  <p className="text-xs font-semibold text-emerald-700">
                    Campus Admin Decision: {r.admin_decision.toUpperCase()}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}

        {isAdmin && (
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="flex items-center gap-1.5 font-semibold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-blue-700" /> Campus Administrator Decision
            </h2>
            <textarea
              rows={2}
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              placeholder="Staff verification notes..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleAdminDecision("approve")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4" /> Approve Ownership
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleAdminDecision("dispute")}
                className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm font-semibold text-amber-900"
              >
                Mark Disputed
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleAdminDecision("reject")}
                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-800"
              >
                Reject Match
              </button>
            </div>
          </div>
        )}

        {data.match.status === "verification_passed" && (
          <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <span className="text-sm font-semibold text-emerald-900">
              Ownership verified! Ready to schedule campus handover &amp; QR Custody Pass.
            </span>
            <Link href="/recovery" className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white">
              Go to Recovery
            </Link>
          </div>
        )}
      </Card>
    </div>
  );
}
