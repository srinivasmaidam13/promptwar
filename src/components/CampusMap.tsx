"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";

export interface MapPoint {
  id: string;
  label: string;
  latitude: number;
  longitude: number;
  type: "lost" | "found" | "campus";
  status?: string;
}

export interface HotspotCluster {
  latitude: number;
  longitude: number;
  count: number;
  labels?: string[];
}

const NO_POINTS: MapPoint[] = [];

export function CampusMap({
  points = NO_POINTS,
  hotspots,
  drawVector = false,
  center = [42.3736, -71.119],
  zoom = 16,
  height = "340px",
  onSelectLocation,
}: {
  points?: MapPoint[];
  hotspots?: HotspotCluster[];
  drawVector?: boolean;
  center?: [number, number];
  zoom?: number;
  height?: string;
  onSelectLocation?: (lat: number, lng: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LeafletMap | null>(null);
  const [selection, setSelection] = useState<[number, number] | null>(null);
  const [viewMode, setViewMode] = useState<"pins" | "heatmap">("pins");
  const [latitude, longitude] = center;
  const selectRef = useRef(onSelectLocation);

  useEffect(() => {
    selectRef.current = onSelectLocation;
  }, [onSelectLocation]);

  useEffect(() => {
    let active = true;
    let instance: LeafletMap | undefined;
    void import("leaflet").then(({ default: leaflet }) => {
      if (!active || !container.current) return;
      instance = leaflet.map(container.current, { scrollWheelZoom: false });
      leaflet
        .tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
          maxZoom: 19,
        })
        .addTo(instance);
      instance.on("click", ({ latlng }) => {
        if (!selectRef.current) return;
        const position: [number, number] = [Number(latlng.lat.toFixed(6)), Number(latlng.lng.toFixed(6))];
        setSelection(position);
        selectRef.current(...position);
      });
      setMap(instance);
    });
    return () => {
      active = false;
      instance?.remove();
    };
  }, []);

  useEffect(() => {
    map?.setView([latitude, longitude], zoom);
  }, [map, latitude, longitude, zoom]);

  useEffect(() => {
    if (!map) return;
    let active = true;
    let removeLayer: (() => void) | undefined;
    void import("leaflet").then(({ default: leaflet }) => {
      if (!active) return;
      const layer = leaflet.layerGroup().addTo(map);

      if (viewMode === "heatmap" && hotspots && hotspots.length > 0) {
        for (const cluster of hotspots) {
          leaflet
            .circle([cluster.latitude, cluster.longitude], {
              radius: 45 + cluster.count * 35,
              color: "#ea580c",
              weight: 1.5,
              fillColor: "#f97316",
              fillOpacity: Math.min(0.65, 0.22 + cluster.count * 0.12),
            })
            .addTo(layer)
            .bindPopup(`<strong>Hotspot (${cluster.count} reports)</strong><p>${(cluster.labels || []).join(", ")}</p>`);
        }
      } else {
        for (const point of points) {
          const label = document.createElement("strong");
          label.textContent = point.label;
          const detail = document.createElement("p");
          detail.textContent = [point.type, point.status].filter(Boolean).join(" · ");
          const popup = document.createElement("div");
          popup.append(label, detail);
          const fillColor = { lost: "#dc2626", found: "#2563eb", campus: "#0f172a" }[point.type];
          leaflet
            .circleMarker([point.latitude, point.longitude], {
              radius: 8,
              fillColor,
              color: "#ffffff",
              weight: 2,
              fillOpacity: 0.9,
            })
            .addTo(layer)
            .bindPopup(popup);
        }

        if (drawVector && points.length >= 2) {
          const coords = points.slice(0, 2).map((p) => [p.latitude, p.longitude] as [number, number]);
          leaflet.polyline(coords, { color: "#2563eb", weight: 3, dashArray: "6 6" }).addTo(layer);
          leaflet
            .circle(coords[0], {
              radius: 250,
              color: "#3b82f6",
              weight: 1,
              fillColor: "#60a5fa",
              fillOpacity: 0.08,
            })
            .addTo(layer);
        }
      }

      if (selection) {
        leaflet
          .circleMarker(selection, {
            radius: 10,
            fillColor: "#2563eb",
            color: "#ffffff",
            weight: 2.5,
            fillOpacity: 0.95,
          })
          .addTo(layer);
      }
      removeLayer = () => layer.remove();
    });
    return () => {
      active = false;
      removeLayer?.();
    };
  }, [map, points, hotspots, drawVector, selection, viewMode]);

  return (
    <div className="space-y-2.5">
      {hotspots && hotspots.length > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600">Map Layer</span>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => setViewMode("pins")}
              className={`rounded-md px-2.5 py-1 ${viewMode === "pins" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"}`}
            >
              Report Pins
            </button>
            <button
              type="button"
              onClick={() => setViewMode("heatmap")}
              className={`rounded-md px-2.5 py-1 ${viewMode === "heatmap" ? "bg-white text-orange-700 shadow-2xs" : "text-slate-600"}`}
            >
              Hotspot Density
            </button>
          </div>
        </div>
      )}

      <div
        ref={container}
        role="region"
        aria-label="Campus map"
        style={{ height }}
        className="z-0 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
      />

      {onSelectLocation && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!map}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            onClick={() => {
              if (!map) return;
              const { lat, lng } = map.getCenter();
              const position: [number, number] = [Number(lat.toFixed(6)), Number(lng.toFixed(6))];
              setSelection(position);
              onSelectLocation(...position);
            }}
          >
            Pin map center
          </button>
          {selection && (
            <span className="text-xs text-slate-600">
              Pinned: {selection[0]}, {selection[1]}
            </span>
          )}
        </div>
      )}

      {points.length > 0 && (
        <details className="text-xs text-slate-600">
          <summary className="cursor-pointer font-medium">View plotted locations ({points.length})</summary>
          <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
            {points.map((point) => (
              <li key={point.id}>
                {point.label} · {point.type}
                {point.status ? ` · ${point.status}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
