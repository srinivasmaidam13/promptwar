import React from "react";
import { Check } from "lucide-react";
import { CASE_LIFECYCLE } from "@/lib/reports";

export function CaseProgress({ status }: { status: string }) {
  const normalizedIdx = CASE_LIFECYCLE.indexOf(status as (typeof CASE_LIFECYCLE)[number]);
  const activeIdx = normalizedIdx === -1 ? (status === "Closed" ? 6 : 1) : normalizedIdx;

  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" aria-label="Case progress">
      {CASE_LIFECYCLE.map((step, idx) => {
        const done = idx < activeIdx || status === "Recovered" || status === "Closed";
        const current = idx === activeIdx && status !== "Recovered" && status !== "Closed";
        return (
          <li
            key={step}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
              done
                ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                : current
                  ? "border-blue-300 bg-blue-50 text-blue-900 ring-1 ring-blue-200"
                  : "border-slate-200 bg-slate-50 text-slate-500"
            }`}
          >
            <span
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                done
                  ? "bg-emerald-600 text-white"
                  : current
                    ? "bg-blue-600 text-white"
                    : "bg-slate-200 text-slate-600"
              }`}
            >
              {done ? <Check className="h-3 w-3" /> : idx + 1}
            </span>
            <span className="truncate">{step}</span>
          </li>
        );
      })}
    </ol>
  );
}
