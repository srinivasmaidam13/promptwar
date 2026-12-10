"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ImagePlus, MapPin, Shield, Trash2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, mediaUrl } from "@/lib/api";
import { FOUND_CONDITIONS, ITEM_CATEGORIES } from "@/lib/reports";
import { PHOTO_ACCEPT, preparePhoto } from "@/lib/photo";
import { CampusMap } from "@/components/CampusMap";
import { LangGraphPipeline } from "@/components/LangGraphPipeline";
import { Card } from "@/components/ui/Card";

interface UploadedPhoto {
  image_id: string;
  public_url: string;
  detected_objects: Array<{ label: string; category: string }>;
  visual_attributes: { colors?: string[]; shape_profile?: string };
}

export default function ReportFoundPage() {
  const { user } = useAuth();
  const [campuses, setCampuses] = useState<any[]>([]);
  const [campusId, setCampusId] = useState("");
  const [itemName, setItemName] = useState("");
  const [category, setCategory] = useState<string>("Wallets");
  const [description, setDescription] = useState("");
  const [privateDetails, setPrivateDetails] = useState("");
  const [location, setLocation] = useState("");
  const [custodyLocation, setCustodyLocation] = useState("Campus Security & Lost Property Desk");
  const [condition, setCondition] = useState("Good");
  const [latitude, setLatitude] = useState<number | null>(42.3746);
  const [longitude, setLongitude] = useState<number | null>(-71.1167);
  const [foundAt, setFoundAt] = useState(() => new Date(Date.now() - 1800_000).toISOString().slice(0, 16));
  const [photos, setPhotos] = useState<UploadedPhoto[]>([]);
  const [isIdCard, setIsIdCard] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<any>(null);

  useEffect(() => {
    apiFetch<{ campuses: any[] }>("/api/campuses")
      .then((res) => {
        setCampuses(res.campuses);
        if (res.campuses[0]) setCampusId(res.campuses[0].id);
      })
      .catch(() => {});
  }, []);

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">Sign in to report a found item</h1>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Sign in
        </Link>
      </Card>
    );
  }

  const activeCampus = campuses.find((c) => c.id === campusId);

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    const remaining = 4 - photos.length;
    if (remaining <= 0) return;

    setUploading(true);
    setError("");
    try {
      for (const f of files.slice(0, remaining)) {
        const form = new FormData();
        form.append("file", await preparePhoto(f));
        form.append("report_type", "found");
        form.append("hint_text", `${itemName} ${category} ${description}`);
        form.append("is_id_card", String(isIdCard || category === "ID Cards"));
        const uploaded = await apiFetch<UploadedPhoto>("/api/images/upload", {
          method: "POST",
          body: form,
        });
        setPhotos((prev) => [...prev, uploaded]);
        if (uploaded.detected_objects?.[0]?.category && uploaded.detected_objects[0].category !== "Other") {
          setCategory(uploaded.detected_objects[0].category);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await apiFetch("/api/reports/found", {
        method: "POST",
        body: JSON.stringify({
          item_name: itemName,
          detected_category: category,
          description,
          private_identifying_details: privateDetails,
          discovery_location: location,
          latitude,
          longitude,
          found_at: new Date(foundAt).toISOString(),
          found_condition: condition,
          custody_location: custodyLocation,
          campus_id: campusId || null,
          image_ids: photos.map((p) => p.image_id),
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    const inv = result.investigation;
    return (
      <div className="space-y-6">
        <Card className="space-y-4 border-emerald-200 bg-emerald-50/40 p-6">
          <div className="flex items-center gap-2 text-emerald-800">
            <CheckCircle2 className="h-6 w-6" />
            <h1 className="text-xl font-semibold">Found Report Logged (+15 Karma) &amp; Investigation Completed</h1>
          </div>
          <p className="text-sm text-slate-700">{inv.context_summary}</p>
          <div className="flex flex-wrap gap-3 pt-1">
            {inv.top_match_id && (
              <Link
                href={`/matches/${inv.top_match_id}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white"
              >
                Inspect Top Match ({inv.top_score}%) <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            <Link href="/my-reports" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium">
              Go to My Reports
            </Link>
          </div>
        </Card>

        <Card className="space-y-4 p-6">
          <h2 className="text-lg font-semibold text-slate-900">LangGraph Agent Execution Trace</h2>
          <LangGraphPipeline logs={inv.agent_trace} />
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Report a Found Item</h1>
        <p className="text-sm text-slate-600">
          Keep hidden identifying details private so the Ownership Verification Agent can challenge claimants securely.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Card className="space-y-4 p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-slate-700">Item Name *</label>
              <input
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Dark Leather Wallet"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Detected Category *</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {ITEM_CATEGORIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700">Public Description (Non-identifying) *</label>
            <textarea
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="General appearance without revealing private contents or ID numbers..."
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-900">
              <Shield className="h-4 w-4" /> Hidden Evidence for Ownership Questions
            </div>
            <textarea
              rows={2}
              value={privateDetails}
              onChange={(e) => setPrivateDetails(e.target.value)}
              placeholder="Inside contents, unique markings, card names, or serial tail (kept strictly private)..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-slate-700">Found At *</label>
              <input
                type="datetime-local"
                required
                value={foundAt}
                onChange={(e) => setFoundAt(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Condition</label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                {FOUND_CONDITIONS.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700">Custody Desk</label>
              <input
                value={custodyLocation}
                onChange={(e) => setCustodyLocation(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium text-slate-700">Photos ({photos.length}/4 angles)</label>
              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" checked={isIdCard} onChange={(e) => setIsIdCard(e.target.checked)} />
                ID card (keep local)
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {photos.map((p) => (
                <div key={p.image_id} className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                  <img src={mediaUrl(p.public_url) || ""} alt="Uploaded found photo" className="h-24 w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhotos((prev) => prev.filter((x) => x.image_id !== p.image_id))}
                    className="absolute right-1 top-1 rounded-full bg-slate-950/75 p-1 text-white"
                    aria-label="Remove photo"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {photos.length < 4 && (
                <label className="flex h-28 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 text-xs font-medium text-slate-600 hover:border-blue-400">
                  <ImagePlus className="h-5 w-5 text-blue-600" />
                  <span>{uploading ? "Analyzing…" : "Add photo"}</span>
                  <input type="file" multiple accept={PHOTO_ACCEPT} className="sr-only" onChange={handlePhotoUpload} disabled={uploading} />
                </label>
              )}
            </div>
          </div>

          {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

          <button
            type="submit"
            disabled={submitting || uploading}
            className="w-full rounded-xl bg-blue-700 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
          >
            {submitting ? "Running 6-Stage LangGraph Matching…" : "Submit Found Report & Match Owners"}
          </button>
        </Card>

        <Card className="space-y-4 p-6">
          <h2 className="flex items-center gap-1.5 text-base font-semibold text-slate-900">
            <MapPin className="h-4 w-4 text-blue-600" /> Discovery Location Pin
          </h2>
          <div>
            <label className="block text-xs font-medium text-slate-700">Campus</label>
            <select
              value={campusId}
              onChange={(e) => setCampusId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {activeCampus?.locations?.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-700">Quick Building Preset</label>
              <select
                value=""
                onChange={(e) => {
                  const loc = activeCampus.locations.find((l: any) => l.id === e.target.value);
                  if (loc) {
                    setLocation(loc.name);
                    setLatitude(loc.latitude);
                    setLongitude(loc.longitude);
                  }
                }}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select a campus building…</option>
                {activeCampus.locations.map((l: any) => (
                  <option key={l.id} value={l.id}>
                    {l.name} ({l.zone})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700">Discovery Location *</label>
            <input
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Science & Engineering Library Help Desk"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <CampusMap
            center={[latitude ?? 42.3736, longitude ?? -71.119]}
            height="280px"
            onSelectLocation={(lat, lng) => {
              setLatitude(lat);
              setLongitude(lng);
            }}
          />
        </Card>
      </form>
    </div>
  );
}
