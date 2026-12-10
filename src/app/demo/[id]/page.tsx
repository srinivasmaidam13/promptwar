import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, ShieldCheck } from "lucide-react";
import { DEMO_CASES, DEMO_STAGES } from "@/lib/demo-cases";
import { Card } from "@/components/ui/Card";

export default async function DemoCaseDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const item = DEMO_CASES.find((c) => c.id === id);
  if (!item) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href="/demo" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to sample cases
      </Link>

      <Card className="space-y-5 p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">{item.category}</span>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
            {DEMO_STAGES[item.stage]} · {item.score}% confidence
          </span>
        </div>

        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{item.name}</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600">
            <MapPin className="h-4 w-4" /> {item.location}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Lost Report</h2>
            <p className="mt-1.5 text-sm text-slate-800">{item.lost}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Found Intake</h2>
            <p className="mt-1.5 text-sm text-slate-800">
              {item.found || "No matching found intake yet; report remains in Auto-Hunt monitoring."}
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-indigo-950">
            <ShieldCheck className="h-4 w-4 text-indigo-700" /> AI Detective Investigation Clue
          </h2>
          <p className="mt-1 text-sm text-indigo-900">{item.clue}</p>
        </div>

        <div>
          <h2 className="text-sm font-semibold text-slate-900">Outcome &amp; Custody Policy</h2>
          <p className="mt-1 text-sm text-slate-600">{item.outcome}</p>
        </div>
      </Card>
    </div>
  );
}
