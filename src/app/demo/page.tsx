"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, MapPin } from "lucide-react";
import { DEMO_CASES, DEMO_STAGES, DemoStage } from "@/lib/demo-cases";
import { Card } from "@/components/ui/Card";

export default function DemoGalleryPage() {
  const [stage, setStage] = useState<string>("all");
  const filtered = stage === "all" ? DEMO_CASES : DEMO_CASES.filter((c) => c.stage === stage);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">Public Showcase</p>
          <h1 className="text-2xl font-semibold text-slate-900">{DEMO_CASES.length} Sample Investigation Cases</h1>
          <p className="text-sm text-slate-600">
            Explore how the 6-stage LangGraph pipeline triages, verifies, and recovers campus belongings.
          </p>
        </div>
        <Link href="/login" className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
          Try Live Writable Workspace
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setStage("all")}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
            stage === "all" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"
          }`}
        >
          All ({DEMO_CASES.length})
        </button>
        {(Object.keys(DEMO_STAGES) as DemoStage[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setStage(key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              stage === key ? "bg-blue-700 text-white" : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            {DEMO_STAGES[key]}
          </button>
        ))}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => (
          <Card key={item.id} className="flex flex-col justify-between p-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">{item.category}</span>
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-800">
                  {DEMO_STAGES[item.stage]} · {item.score}%
                </span>
              </div>
              <h2 className="text-base font-semibold text-slate-900">{item.name}</h2>
              <p className="flex items-center gap-1 text-xs text-slate-500">
                <MapPin className="h-3.5 w-3.5" /> {item.location}
              </p>
              <p className="text-sm text-slate-600">{item.clue}</p>
            </div>
            <Link
              href={`/demo/${item.id}`}
              className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline"
            >
              Inspect case file <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Card>
        ))}
      </div>
    </div>
  );
}
