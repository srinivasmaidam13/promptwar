"use client";

import { useEffect, useState } from "react";
import { Award, Image as ImageIcon, LayoutGrid, Map as MapIcon, MapPin, Search, Sparkles, Upload } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/Badge";
import { CampusMap, MapPoint } from "@/components/CampusMap";
import { apiFetch, mediaUrl } from "@/lib/api";
import { ITEM_CATEGORIES, formatRelativeDate } from "@/lib/reports";
import { PHOTO_ACCEPT, preparePhoto } from "@/lib/photo";

type Report = {
  id: string;
  item_name: string;
  description: string;
  status: string;
  primary_image_url: string | null;
  image_count?: number;
  category?: string;
  detected_category?: string;
  last_known_location?: string;
  discovery_location?: string;
  latitude?: number | null;
  longitude?: number | null;
  lost_at?: string;
  found_at?: string;
  reward_pledge?: string;
  relevance_score?: number;
};

type ParsedIntent = {
  categories: string[];
  colors: string[];
  location_hints: string[];
  timeframe_label: string | null;
};

type VisualResult = {
  report_id: string;
  item_name: string;
  location: string;
  category: string;
  image_url: string | null;
  visual_similarity: number;
};

const PAGE_SIZE = 24;

export function BrowseReports({ type }: { type: "lost" | "found" }) {
  const [items, setItems] = useState<Report[]>([]);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [smartSearch, setSmartSearch] = useState(true);
  const [parsedIntent, setParsedIntent] = useState<ParsedIntent | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "map">("grid");
  const [offset, setOffset] = useState(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [reverseResults, setReverseResults] = useState<VisualResult[] | null>(null);
  const [searchingImage, setSearchingImage] = useState(false);
  const [listError, setListError] = useState("");
  const [imageError, setImageError] = useState("");
  const [loading, setLoading] = useState(true);
  const title = type === "lost" ? "Lost" : "Found";

  useEffect(() => {
    const request = new AbortController();
    const params = new URLSearchParams({
      q: search,
      category,
      smart: String(smartSearch),
      offset: String(offset),
      limit: String(PAGE_SIZE),
    });
    setLoading(true);
    setListError("");
    apiFetch<{ items: Report[]; next_offset: number | null; parsed_intent: ParsedIntent | null }>(
      `/api/reports/${type}?${params}`,
      { signal: request.signal },
    )
      .then(({ items, next_offset, parsed_intent }) => {
        setItems(items);
        setNextOffset(next_offset);
        setParsedIntent(parsed_intent);
      })
      .catch((error) => {
        if (!request.signal.aborted) setListError(error.message);
      })
      .finally(() => {
        if (!request.signal.aborted) setLoading(false);
      });
    return () => request.abort();
  }, [category, offset, search, smartSearch, type]);

  async function findSimilar(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    setSearchingImage(true);
    setImageError("");
    setReverseResults(null);
    try {
      const body = new FormData();
      body.append("file", await preparePhoto(file));
      body.append("target", type);
      const { results } = await apiFetch<{ results: VisualResult[] }>("/api/images/reverse-search", {
        method: "POST",
        body,
      });
      setReverseResults(results);
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "Image search failed. Please sign in first.");
    } finally {
      setSearchingImage(false);
    }
  }

  const mapPoints: MapPoint[] = items
    .filter((i) => typeof i.latitude === "number" && typeof i.longitude === "number")
    .map((i) => ({
      id: i.id,
      label: i.item_name,
      latitude: i.latitude as number,
      longitude: i.longitude as number,
      type,
      status: i.status,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Browse {title} Items</h1>
          <p className="text-sm text-slate-600">
            Use natural-language queries (e.g. &ldquo;black wallet library yesterday&rdquo;) or upload a photo for 512-d reverse visual search.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 ${
                viewMode === "grid" ? "bg-blue-50 text-blue-700" : "text-slate-600"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Grid
            </button>
            <button
              type="button"
              onClick={() => setViewMode("map")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 ${
                viewMode === "map" ? "bg-blue-50 text-blue-700" : "text-slate-600"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" /> Map ({mapPoints.length})
            </button>
          </div>

          <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50">
            <Upload className="h-4 w-4 text-blue-600" aria-hidden="true" />
            Search by photo
            <input
              className="sr-only"
              type="file"
              accept={PHOTO_ACCEPT}
              onChange={findSimilar}
              disabled={searchingImage}
            />
          </label>
        </div>
      </div>

      <form
        role="search"
        className="flex flex-col gap-3 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          setOffset(0);
          setSearch(query.trim());
        }}
      >
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" aria-hidden="true" />
          <input
            type="search"
            aria-label={`Search ${type} items`}
            maxLength={200}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Try: navy leather wallet near library yesterday..."
            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          aria-label={`Filter ${type} items by category`}
          value={category}
          onChange={(event) => {
            setOffset(0);
            setCategory(event.target.value);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All categories</option>
          {ITEM_CATEGORIES.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => setSmartSearch(!smartSearch)}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
            smartSearch ? "border-indigo-300 bg-indigo-50 text-indigo-800" : "border-slate-300 bg-white text-slate-600"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          NL AI: {smartSearch ? "On" : "Off"}
        </button>
        <button type="submit" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">
          Search
        </button>
      </form>

      {parsedIntent &&
        (parsedIntent.categories.length > 0 ||
          parsedIntent.colors.length > 0 ||
          parsedIntent.location_hints.length > 0 ||
          parsedIntent.timeframe_label) && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2 text-xs text-indigo-900">
            <span className="font-semibold">AI Query Intent:</span>
            {parsedIntent.categories.map((c) => (
              <span key={c} className="rounded-full bg-white px-2.5 py-0.5 font-medium shadow-2xs">
                Category: {c}
              </span>
            ))}
            {parsedIntent.colors.map((c) => (
              <span key={c} className="rounded-full bg-white px-2.5 py-0.5 font-medium shadow-2xs">
                Color: {c}
              </span>
            ))}
            {parsedIntent.location_hints.map((l) => (
              <span key={l} className="rounded-full bg-white px-2.5 py-0.5 font-medium shadow-2xs">
                Area: {l}
              </span>
            ))}
            {parsedIntent.timeframe_label && (
              <span className="rounded-full bg-white px-2.5 py-0.5 font-medium shadow-2xs">
                Time: {parsedIntent.timeframe_label}
              </span>
            )}
          </div>
        )}

      {imageError && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {imageError}
        </p>
      )}
      {searchingImage && <p role="status" className="text-sm text-slate-600">Running 512-dimensional reverse visual search…</p>}
      {reverseResults && (
        <Card className="space-y-3 p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Reverse Photo Search Results</h2>
            <button type="button" onClick={() => setReverseResults(null)} className="text-xs text-slate-500 hover:underline">
              Clear
            </button>
          </div>
          {reverseResults.length === 0 && (
            <p role="status" className="text-sm text-slate-600">
              No similar photos found.
            </p>
          )}
          <ul className="divide-y divide-slate-200">
            {reverseResults.map((result) => (
              <li key={result.report_id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <p className="font-medium text-slate-900">{result.item_name}</p>
                  <p className="text-xs text-slate-500">
                    {result.category} · {result.location}
                  </p>
                </div>
                <strong className="shrink-0 rounded-full bg-blue-50 px-2.5 py-0.5 text-blue-700">
                  {result.visual_similarity}% visual match
                </strong>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {loading ? (
        <p role="status" className="text-sm text-slate-600">
          Loading reports…
        </p>
      ) : listError ? (
        <p role="alert" className="text-sm text-rose-700">
          {listError}
        </p>
      ) : items.length === 0 ? (
        <p role="status" className="text-sm text-slate-600">
          No reports match your search.
        </p>
      ) : viewMode === "map" ? (
        <Card className="p-4">
          <CampusMap points={mapPoints} height="460px" />
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => {
            const url = mediaUrl(item.primary_image_url);
            const loc = item.last_known_location ?? item.discovery_location ?? "Campus";
            const timestamp = item.lost_at ?? item.found_at;
            return (
              <li key={item.id}>
                <Card className="flex h-full flex-col overflow-hidden transition-shadow hover:shadow-md">
                  <div className="relative">
                    {url ? (
                      <img alt={item.item_name} src={url} loading="lazy" className="h-44 w-full object-cover" />
                    ) : (
                      <div className="grid h-44 place-items-center bg-slate-100" aria-hidden="true">
                        <ImageIcon className="h-7 w-7 text-slate-400" />
                      </div>
                    )}
                    {typeof item.image_count === "number" && item.image_count > 1 && (
                      <span className="absolute bottom-2 right-2 rounded-full bg-slate-950/75 px-2.5 py-0.5 text-[11px] font-medium text-white">
                        +{item.image_count - 1} more photo{item.image_count > 2 ? "s" : ""}
                      </span>
                    )}
                    {typeof item.relevance_score === "number" && (
                      <span className="absolute left-2 top-2 rounded-full bg-indigo-700 px-2.5 py-0.5 text-[11px] font-semibold text-white">
                        {item.relevance_score}% relevant
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between space-y-3 p-5">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">{item.category ?? item.detected_category}</span>
                        <StatusBadge label={item.status} />
                      </div>
                      <h2 className="text-base font-semibold text-slate-900">{item.item_name}</h2>
                      <p className="line-clamp-2 text-sm text-slate-600">{item.description}</p>
                    </div>
                    <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-500">
                      <p className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        <span className="truncate">{loc}</span>
                      </p>
                      <div className="flex items-center justify-between gap-2">
                        <span>{formatRelativeDate(timestamp)}</span>
                        {item.reward_pledge && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                            <Award className="h-3 w-3" /> {item.reward_pledge}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      {(offset > 0 || nextOffset !== null) && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={nextOffset === null}
            onClick={() => nextOffset !== null && setOffset(nextOffset)}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
