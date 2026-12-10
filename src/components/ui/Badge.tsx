import React from "react";

const TONE_MAP: Record<string, string> = {
  Recovered: "bg-emerald-50 text-emerald-800 border-emerald-200",
  "Verification Passed": "bg-emerald-50 text-emerald-800 border-emerald-200",
  "Awaiting Handover": "bg-sky-50 text-sky-800 border-sky-200",
  "Potential Match Found": "bg-indigo-50 text-indigo-800 border-indigo-200",
  "Awaiting Verification": "bg-amber-50 text-amber-800 border-amber-200",
  "Under Investigation": "bg-blue-50 text-blue-800 border-blue-200",
  Disputed: "bg-rose-50 text-rose-800 border-rose-200",
  "Strong potential match": "bg-emerald-50 text-emerald-800 border-emerald-200",
  "Possible match": "bg-blue-50 text-blue-800 border-blue-200",
  "Weak match": "bg-amber-50 text-amber-800 border-amber-200",
};

export function StatusBadge({ label, className = "" }: { label: string; className?: string }) {
  const tone = TONE_MAP[label] || "bg-slate-100 text-slate-700 border-slate-200";
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${tone} ${className}`}>
      {label}
    </span>
  );
}
