"use client";

import React from "react";
import { QrCode, ShieldCheck } from "lucide-react";
import { buildCustodyMatrix } from "@/lib/qr";

export function CustodyQrPass({
  qrToken,
  handoverCode,
  custodyLocation,
  scheduledAt,
  itemName,
  status,
}: {
  qrToken: string;
  handoverCode: string;
  custodyLocation: string;
  scheduledAt?: string | null;
  itemName: string;
  status: string;
}) {
  const isProtected = handoverCode === "PROTECTED" || !qrToken || qrToken === "PROTECTED";
  const matrix = buildCustodyMatrix(isProtected ? "PROTECTED" : qrToken);

  return (
    <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-950 via-slate-900 to-blue-950 p-5 text-white shadow-md">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-2.5 py-0.5 text-xs font-semibold text-sky-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            Digital Custody Pass
          </div>
          <h3 className="text-lg font-semibold">{itemName}</h3>
          <p className="text-sm text-slate-300">Pickup Desk: {custodyLocation}</p>
          {scheduledAt && (
            <p className="text-xs text-slate-400">
              Scheduled Slot: {new Date(scheduledAt).toLocaleString()}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <div className="rounded-lg bg-white/10 px-3 py-1.5">
              <span className="block text-[10px] uppercase tracking-wider text-slate-300">Release Code</span>
              <span className="font-mono text-sm font-bold text-white">{handoverCode}</span>
            </div>
            <div className="rounded-lg bg-white/10 px-3 py-1.5">
              <span className="block text-[10px] uppercase tracking-wider text-slate-300">Pass Status</span>
              <span className="text-sm font-semibold text-emerald-300">{status}</span>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center rounded-xl bg-white p-3 text-slate-900 shadow-sm">
          {isProtected ? (
            <div className="flex h-28 w-28 flex-col items-center justify-center gap-1 text-center text-xs text-slate-500">
              <QrCode className="h-8 w-8 text-slate-400" />
              <span>Owner-only QR Pass</span>
            </div>
          ) : (
            <>
              <svg
                viewBox="0 0 21 21"
                className="h-28 w-28"
                role="img"
                aria-label={`QR Custody Pass for ${qrToken}`}
              >
                <rect width="21" height="21" fill="#ffffff" />
                {matrix.map((row, r) =>
                  row.map((on, c) =>
                    on ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#0f172a" /> : null,
                  ),
                )}
              </svg>
              <span className="mt-1.5 font-mono text-[10px] font-semibold text-slate-700">{qrToken}</span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
