"use client";

import React, { useState } from "react";
import {
  BellRing,
  ChevronDown,
  ChevronUp,
  Cpu,
  Eye,
  GitMerge,
  MapPin,
  PackageCheck,
  ShieldCheck,
} from "lucide-react";

export interface AgentLogItem {
  id?: string;
  agent_name?: string;
  agent?: string;
  action?: string;
  duration_ms?: number;
  structured_output?: Record<string, any>;
  [key: string]: any;
}

const STAGE_META: Record<string, { label: string; icon: React.ComponentType<any>; color: string }> = {
  ObjectDetectionAgent: { label: "1. Vision & Duplicate Triage", icon: Eye, color: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  IntelligentMatchingAgent: { label: "2. Vector & Weighted Match", icon: GitMerge, color: "bg-blue-50 text-blue-700 border-blue-200" },
  ContextInvestigationAgent: { label: "3. Spatial & Temporal Context", icon: MapPin, color: "bg-cyan-50 text-cyan-700 border-cyan-200" },
  OwnershipVerificationAgent: { label: "4. Evidence Q&A Synthesis", icon: ShieldCheck, color: "bg-amber-50 text-amber-700 border-amber-200" },
  NotificationAgent: { label: "5. Real-Time Alert Dispatch", icon: BellRing, color: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  RecoveryCoordinationAgent: { label: "6. QR Custody & Handover", icon: PackageCheck, color: "bg-purple-50 text-purple-700 border-purple-200" },
};

export function LangGraphPipeline({ logs }: { logs: AgentLogItem[] }) {
  const [expanded, setExpanded] = useState<number | null>(null);

  if (!logs || logs.length === 0) {
    return <p className="text-sm text-slate-500">No LangGraph investigation telemetry recorded yet.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {logs.map((item, idx) => {
          const name = item.agent_name || item.agent || `Agent ${idx + 1}`;
          const meta = STAGE_META[name] || {
            label: name,
            icon: Cpu,
            color: "bg-slate-50 text-slate-700 border-slate-200",
          };
          const Icon = meta.icon;
          const isOpen = expanded === idx;
          const details = item.structured_output || item;

          return (
            <div key={item.id || `${name}-${idx}`} className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
              <div className="flex items-start justify-between gap-2">
                <div className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${meta.color}`}>
                  <Icon className="h-3.5 w-3.5" />
                  <span>{meta.label}</span>
                </div>
                {typeof item.duration_ms === "number" && (
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-600">
                    {item.duration_ms} ms
                  </span>
                )}
              </div>

              <p className="mt-2.5 text-sm leading-snug text-slate-700">
                {item.action || item.summary || item.recommendation || "Stage executed successfully."}
              </p>

              <button
                type="button"
                onClick={() => setExpanded(isOpen ? null : idx)}
                className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
              >
                {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {isOpen ? "Hide structured telemetry" : "Inspect structured telemetry"}
              </button>

              {isOpen && (
                <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-950 p-2.5 text-[11px] text-sky-200">
                  {JSON.stringify(details, null, 2)}
                </pre>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
