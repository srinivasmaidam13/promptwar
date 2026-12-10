import Link from "next/link";
import {
  ArrowRight,
  Cpu,
  Layers,
  MapPin,
  MessageSquareLock,
  PackageCheck,
  QrCode,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { DEMO_CASES } from "@/lib/demo-cases";

const workflow = [
  {
    title: "1. Multi-Angle Intake",
    text: "Attach up to 4 photos, pin exact campus coordinates on the map, and keep hidden ownership details private.",
    icon: MapPin,
  },
  {
    title: "2. 6-Stage LangGraph Triage",
    text: "Six specialized AI agents score visual embeddings, synonym-expanded descriptions, spatial proximity, and time.",
    icon: Cpu,
  },
  {
    title: "3. QR Custody & Handover",
    text: "Staff review private evidence before issuing a scannable QR Digital Custody Pass for dual-confirmed pickup.",
    icon: PackageCheck,
  },
];

const advancedCapabilities = [
  {
    title: "Multi-Image 512-d Vision",
    text: "Upload up to 4 photo angles per report with best-pair cosine similarity and shape/color extraction.",
    icon: Layers,
  },
  {
    title: "Natural-Language AI Search",
    text: "Query reports naturally like 'navy leather wallet near library yesterday' with live intent parsing.",
    icon: Search,
  },
  {
    title: "Anonymous PII-Safe Relay Chat",
    text: "Clarify pickup or item details with automatic email and phone number redaction.",
    icon: MessageSquareLock,
  },
  {
    title: "QR Custody Pass & Heatmap",
    text: "Cryptographic-style SVG custody passes, What-If weight simulator, and campus hotspot density maps.",
    icon: QrCode,
  },
];

export default function LandingPage() {
  return (
    <div className="space-y-12">
      <section className="grid gap-8 rounded-3xl bg-slate-950 px-6 py-10 text-white shadow-xl sm:px-10 sm:py-14 lg:grid-cols-[1.15fr_1fr] lg:items-center">
        <div className="max-w-xl space-y-5">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-400/30 bg-sky-500/10 px-3 py-1 text-xs font-semibold text-sky-300">
            <Sparkles className="h-3.5 w-3.5" />
            LangGraph Multi-Agent Campus Recovery
          </div>
          <h1 className="text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
            Find what you left behind, faster and safer
          </h1>
          <p className="max-w-lg text-base leading-relaxed text-slate-300">
            Lost &amp; Found Detective Pro combines multi-angle visual matching, natural-language search, privacy-preserving relay chat, and QR Digital Custody Passes.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              Launch Workspace <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/demo"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-semibold text-slate-950 hover:bg-sky-100"
            >
              Explore {DEMO_CASES.length} sample cases
            </Link>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1 pt-1 text-sm">
            <Link href="/report-lost" className="inline-flex min-h-10 items-center text-sky-200 underline underline-offset-4">
              Report a lost item
            </Link>
            <Link href="/report-found" className="inline-flex min-h-10 items-center text-sky-200 underline underline-offset-4">
              Report a found item
            </Link>
            <Link href="/found-items" className="inline-flex min-h-10 items-center text-sky-200 underline underline-offset-4">
              Browse found items
            </Link>
          </div>
        </div>

        <aside className="rounded-2xl border border-slate-700 bg-slate-900/90 p-6" aria-labelledby="preview-title">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-sky-300">Active Match Spotlight</p>
            <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
              91.4% Match
            </span>
          </div>
          <h2 id="preview-title" className="mt-2 text-xl font-semibold">
            Black Leather Bifold Wallet
          </h2>
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <div className="rounded-xl bg-slate-800 p-3.5">
              <dt className="text-xs text-slate-400">Last seen</dt>
              <dd className="mt-1 font-semibold">Science Library (2nd Fl)</dd>
            </div>
            <div className="rounded-xl bg-slate-800 p-3.5">
              <dt className="text-xs text-slate-400">Found &amp; held</dt>
              <dd className="mt-1 font-semibold">Library Help Desk (31m away)</dd>
            </div>
          </dl>
          <div className="mt-4 rounded-xl border border-slate-700 bg-slate-800/60 p-3 text-xs text-slate-300">
            <span className="font-semibold text-white">AI Detective Verdict:</span> Multi-angle photo scan (96.2%), 2.0h temporal delta, and 3 private verification questions generated.
          </div>
          <Link
            href="/demo/library-wallet"
            className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-sky-300 underline underline-offset-4 hover:text-sky-200"
          >
            Inspect case walkthrough <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </aside>
      </section>

      <section aria-labelledby="workflow-title" className="space-y-4">
        <h2 id="workflow-title" className="text-2xl font-semibold tracking-tight text-slate-900">
          From report to verified pickup
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {workflow.map(({ title, text, icon: Icon }) => (
            <li key={title} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="font-semibold text-slate-900">{title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="pro-features" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="pro-features" className="text-2xl font-semibold tracking-tight text-slate-900">
            Advanced Detective Pro capabilities
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <ShieldCheck className="h-3.5 w-3.5" /> Human-in-the-loop custody
          </span>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {advancedCapabilities.map(({ title, text, icon: Icon }) => (
            <div key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
              <Icon className="mb-3 h-5 w-5 text-indigo-600" />
              <h3 className="font-semibold text-slate-900">{title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
