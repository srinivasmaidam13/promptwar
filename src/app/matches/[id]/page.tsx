"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Download,
  Flag,
  MapPin,
  MessageSquareLock,
  Printer,
  Send,
  ShieldCheck,
  Sliders,
  XCircle,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, mediaUrl } from "@/lib/api";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";
import { CaseProgress } from "@/components/CaseProgress";
import { CampusMap, MapPoint } from "@/components/CampusMap";
import { LangGraphPipeline } from "@/components/LangGraphPipeline";
import { formatRelativeDate } from "@/lib/reports";

export default function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [lostIdx, setLostIdx] = useState(0);
  const [foundIdx, setFoundIdx] = useState(0);

  // What-If Simulator state
  const [weights, setWeights] = useState({
    weight_image: 0.4,
    weight_description: 0.25,
    weight_location: 0.15,
    weight_time: 0.15,
    weight_category: 0.05,
  });
  const [simResult, setSimResult] = useState<any>(null);

  // Relay chat state
  const [chatText, setChatText] = useState("");
  const [sendingMsg, setSendingMsg] = useState(false);

  const load = async () => {
    try {
      const res = await apiFetch(`/api/investigations/matches/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load match");
    }
  };

  useEffect(() => {
    if (user) void load();
  }, [user, id]);

  async function handleAction(action: "start_verification" | "reject" | "flag_admin") {
    try {
      await apiFetch(`/api/investigations/matches/${id}/action`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    }
  }

  async function runSimulator(nextWeights: typeof weights) {
    setWeights(nextWeights);
    try {
      const res = await apiFetch(`/api/investigations/matches/${id}/simulate-weights`, {
        method: "POST",
        body: JSON.stringify(nextWeights),
      });
      setSimResult(res);
    } catch {
      // ignore transient errors
    }
  }

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!chatText.trim()) return;
    setSendingMsg(true);
    try {
      const res = await apiFetch<{ message: any }>(`/api/investigations/matches/${id}/messages`, {
        method: "POST",
        body: JSON.stringify({ body: chatText }),
      });
      setChatText("");
      setData((prev: any) => ({ ...prev, messages: [...(prev.messages || []), res.message] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSendingMsg(false);
    }
  }

  async function exportDossier() {
    const dossier = await apiFetch(`/api/investigations/matches/${id}/dossier`);
    const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `case-dossier-${id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">Sign in to inspect match dossier</h1>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Sign in
        </Link>
      </Card>
    );
  }

  if (error) {
    return <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>;
  }
  if (!data) return <p className="text-sm text-slate-600">Loading forensic match dossier…</p>;

  const { match, lost_report: lost, found_report: found, agent_logs: logs, messages = [] } = data;
  const lostImages = lost.images || [];
  const foundImages = found.images || [];
  const activeLostImg = lostImages[lostIdx] || null;
  const activeFoundImg = foundImages[foundIdx] || null;

  const mapPoints: MapPoint[] = [];
  if (typeof lost.latitude === "number" && typeof lost.longitude === "number") {
    mapPoints.push({ id: lost.id, label: `Lost: ${lost.item_name}`, latitude: lost.latitude, longitude: lost.longitude, type: "lost", status: lost.status });
  }
  if (typeof found.latitude === "number" && typeof found.longitude === "number") {
    mapPoints.push({ id: found.id, label: `Found: ${found.item_name}`, latitude: found.latitude, longitude: found.longitude, type: "found", status: found.status });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/investigations" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline no-print">
          <ArrowLeft className="h-4 w-4" /> Back to AI Detective
        </Link>
        <div className="flex flex-wrap gap-2 no-print">
          <button
            type="button"
            onClick={() => void exportDossier()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Export Dossier JSON
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" /> Print Dossier
          </button>
        </div>
      </div>

      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-slate-950 px-3 py-1 text-xs font-bold text-white">
                {match.overall_score}% Overall Match
              </span>
              <StatusBadge label={match.confidence_tier} />
              <StatusBadge label={lost.status} />
            </div>
            <h1 className="mt-2 text-2xl font-semibold text-slate-900">
              {lost.item_name} ↔ {found.item_name}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{match.explanation}</p>
          </div>

          <div className="flex flex-wrap gap-2 no-print">
            <Link
              href={`/verification/${id}`}
              onClick={() => {
                if (match.status === "pending") void handleAction("start_verification");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
            >
              <ShieldCheck className="h-4 w-4" />
              {match.status === "pending" ? "Start Verification" : "Open Verification"}
            </Link>
            <button
              type="button"
              onClick={() => void handleAction("flag_admin")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900"
            >
              <Flag className="h-3.5 w-3.5" /> Flag Admin
            </button>
            <button
              type="button"
              onClick={() => void handleAction("reject")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800"
            >
              <XCircle className="h-3.5 w-3.5" /> Reject
            </button>
          </div>
        </div>

        <CaseProgress status={lost.status} />
      </Card>

      {/* Multi-Image Side-by-Side Comparison */}
      <div className="grid gap-6 lg:grid-cols-2">
        {[
          { title: "Lost Item Evidence", report: lost, images: lostImages, activeImg: activeLostImg, idx: lostIdx, setIdx: setLostIdx, loc: lost.last_known_location, time: lost.lost_at },
          { title: "Found Item Evidence", report: found, images: foundImages, activeImg: activeFoundImg, idx: foundIdx, setIdx: setFoundIdx, loc: found.discovery_location, time: found.found_at },
        ].map((side) => (
          <Card key={side.title} className="space-y-3 p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-slate-900">{side.title}</h2>
              <span className="text-xs text-slate-500">{side.images.length} photo(s)</span>
            </div>
            {side.activeImg?.public_url ? (
              <img
                src={mediaUrl(side.activeImg.public_url) || ""}
                alt={side.report.item_name}
                className="h-56 w-full rounded-xl border border-slate-200 object-cover"
              />
            ) : (
              <div className="grid h-56 place-items-center rounded-xl bg-slate-100 text-xs text-slate-500">
                No photo uploaded
              </div>
            )}
            {side.images.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {side.images.map((img: any, i: number) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => side.setIdx(i)}
                    className={`overflow-hidden rounded-lg border-2 ${
                      i === side.idx ? "border-blue-600" : "border-slate-200"
                    }`}
                  >
                    <img src={mediaUrl(img.public_url) || ""} alt={`Angle ${i + 1}`} className="h-12 w-16 object-cover" />
                  </button>
                ))}
              </div>
            )}
            <p className="text-sm font-medium text-slate-900">{side.report.item_name}</p>
            <p className="text-xs text-slate-600">{side.report.description}</p>
            <p className="flex items-center gap-1 text-xs text-slate-500">
              <MapPin className="h-3.5 w-3.5" /> {side.loc} · {formatRelativeDate(side.time)}
            </p>
            {side.activeImg?.visual_attributes?.colors && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {side.activeImg.visual_attributes.colors.map((c: string) => (
                  <span key={c} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    Color: {c}
                  </span>
                ))}
                {side.activeImg.visual_attributes.shape_profile && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {side.activeImg.visual_attributes.shape_profile}
                  </span>
                )}
              </div>
            )}
          </Card>
        ))}
      </div>

      {/* Weighted Breakdown + What-If Simulator + Proximity Map */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4 p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 font-semibold text-slate-900">
              <Sliders className="h-4 w-4 text-blue-600" /> Weighted Score &amp; What-If Simulator
            </h2>
            {simResult && (
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-800">
                Simulated: {simResult.simulated_score}% ({simResult.delta >= 0 ? `+${simResult.delta}` : simResult.delta})
              </span>
            )}
          </div>

          <div className="space-y-3">
            {[
              { key: "weight_image" as const, label: "Visual Similarity", score: match.image_score },
              { key: "weight_description" as const, label: "Description & Synonyms", score: match.description_score },
              { key: "weight_location" as const, label: "Spatial Proximity", score: match.location_score },
              { key: "weight_time" as const, label: "Temporal Delta", score: match.time_score },
              { key: "weight_category" as const, label: "Category Fit", score: match.category_score },
            ].map((row) => (
              <div key={row.key} className="space-y-1">
                <div className="flex justify-between text-xs font-medium text-slate-700">
                  <span>
                    {row.label} (score: <strong>{row.score}%</strong>)
                  </span>
                  <span>Weight: {Math.round(weights[row.key] * 100)}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full bg-blue-600" style={{ width: `${Math.round(row.score)}%` }} />
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={weights[row.key]}
                  onChange={(e) => void runSimulator({ ...weights, [row.key]: Number(e.target.value) })}
                  aria-label={`Simulate ${row.label} weight`}
                  className="w-full accent-indigo-600 no-print"
                />
              </div>
            ))}
          </div>
        </Card>

        <Card className="space-y-3 p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Campus Proximity Vector</h2>
            {typeof match.distance_meters === "number" && (
              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                {match.distance_meters} m apart
              </span>
            )}
          </div>
          {mapPoints.length > 0 ? (
            <CampusMap
              points={mapPoints}
              drawVector={mapPoints.length >= 2}
              center={[mapPoints[0].latitude, mapPoints[0].longitude]}
              zoom={16}
              height="270px"
            />
          ) : (
            <p className="text-sm text-slate-500">Coordinates unavailable for one or both reports.</p>
          )}
        </Card>
      </div>

      {/* Privacy-Preserving Anonymous Relay Chat */}
      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 font-semibold text-slate-900">
              <MessageSquareLock className="h-4 w-4 text-indigo-600" /> Privacy-Protected Case Relay Chat
            </h2>
            <p className="text-xs text-slate-500">
              Coordinate safely without sharing contact info — emails and phone numbers are automatically redacted.
            </p>
          </div>
        </div>

        <div className="max-h-60 space-y-2.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-4">
          {messages.length === 0 ? (
            <p className="text-xs text-slate-500">No relay messages yet. Ask a non-identifying clarification below.</p>
          ) : (
            messages.map((m: any) => (
              <div
                key={m.id}
                className={`max-w-xl rounded-xl p-3 text-sm ${
                  m.is_self ? "ml-auto bg-blue-700 text-white" : "border border-slate-200 bg-white text-slate-900"
                }`}
              >
                <div className="flex items-center justify-between gap-4 text-[11px] opacity-80">
                  <span className="font-semibold">{m.sender_role_label}</span>
                  <span>{formatRelativeDate(m.created_at)}</span>
                </div>
                <p className="mt-1">{m.body}</p>
                {Boolean(m.redacted_pii) && (
                  <p className="mt-1 text-[10px] font-medium text-amber-300">PII auto-redacted by security filter</p>
                )}
              </div>
            ))
          )}
        </div>

        <form onSubmit={sendChat} className="flex gap-2 no-print">
          <input
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            placeholder="Send a privacy-safe clarification (e.g., which help desk floor?)..."
            className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={sendingMsg || !chatText.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            <Send className="h-4 w-4" /> Send
          </button>
        </form>
      </Card>

      {/* 6-Stage LangGraph Pipeline Trace */}
      <Card className="space-y-4 p-6">
        <h2 className="text-lg font-semibold text-slate-900">6-Stage LangGraph Forensic Trace</h2>
        <LangGraphPipeline logs={logs} />
      </Card>
    </div>
  );
}
