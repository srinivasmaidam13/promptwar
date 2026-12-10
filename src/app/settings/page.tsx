"use client";

import React, { useEffect, useState } from "react";
import { Sliders } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { Card } from "@/components/ui/Card";

export default function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [cfg, setCfg] = useState({
    weight_image: 0.4,
    weight_description: 0.25,
    weight_location: 0.15,
    weight_time: 0.15,
    weight_category: 0.05,
    threshold_strong: 85,
    threshold_possible: 70,
    threshold_weak: 50,
  });
  const [fullName, setFullName] = useState("");
  const [department, setDepartment] = useState("");
  const [emailNotif, setEmailNotif] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    apiFetch<{ matching_config: typeof cfg }>("/api/admin/settings")
      .then((res) => setCfg(res.matching_config))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setDepartment(user.department || "");
      setEmailNotif(Boolean(user.email_notifications ?? true));
    }
  }, [user]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiFetch("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ full_name: fullName, department, email_notifications: emailNotif }),
      });
      await refreshUser();
      setMsg("Profile preferences saved.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Save failed");
    }
  }

  async function savePolicy(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setErr("");
    try {
      await apiFetch("/api/admin/settings", {
        method: "PUT",
        body: JSON.stringify(cfg),
      });
      setMsg("Global LangGraph matching weights updated.");
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Update failed");
    }
  }

  const totalWeight =
    cfg.weight_image + cfg.weight_description + cfg.weight_location + cfg.weight_time + cfg.weight_category;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Settings &amp; Matching Calibration</h1>
        <p className="text-sm text-slate-600">Configure account notifications and inspect the AI Detective scoring policy.</p>
      </div>

      {msg && <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{msg}</p>}
      {err && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        {user && (
          <Card className="space-y-4 p-6">
            <h2 className="font-semibold text-slate-900">Account Profile</h2>
            <form onSubmit={saveProfile} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700">Full Name</label>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Department</label>
                <input
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={emailNotif} onChange={(e) => setEmailNotif(e.target.checked)} />
                Receive match &amp; recovery updates
              </label>
              <button type="submit" className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
                Save Profile
              </button>
            </form>
          </Card>
        )}

        <Card className="space-y-4 p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 font-semibold text-slate-900">
              <Sliders className="h-4 w-4 text-blue-600" /> Matching Weights &amp; Thresholds
            </h2>
            <span className="text-xs font-medium text-slate-500">Sum: {totalWeight.toFixed(2)}</span>
          </div>

          <form onSubmit={savePolicy} className="space-y-3 text-sm">
            {[
              { key: "weight_image" as const, label: "Image Weight" },
              { key: "weight_description" as const, label: "Description Weight" },
              { key: "weight_location" as const, label: "Location Weight" },
              { key: "weight_time" as const, label: "Time Weight" },
              { key: "weight_category" as const, label: "Category Weight" },
            ].map((item) => (
              <div key={item.key} className="flex items-center justify-between gap-3">
                <label className="text-xs font-medium text-slate-700">{item.label}</label>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  disabled={user?.role !== "super_admin"}
                  value={cfg[item.key]}
                  onChange={(e) => setCfg({ ...cfg, [item.key]: Number(e.target.value) })}
                  className="w-24 rounded-lg border border-slate-300 px-2.5 py-1 text-right text-sm disabled:bg-slate-100"
                />
              </div>
            ))}

            <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Strong ≥</label>
                <input
                  type="number"
                  disabled={user?.role !== "super_admin"}
                  value={cfg.threshold_strong}
                  onChange={(e) => setCfg({ ...cfg, threshold_strong: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Possible ≥</label>
                <input
                  type="number"
                  disabled={user?.role !== "super_admin"}
                  value={cfg.threshold_possible}
                  onChange={(e) => setCfg({ ...cfg, threshold_possible: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600">Weak ≥</label>
                <input
                  type="number"
                  disabled={user?.role !== "super_admin"}
                  value={cfg.threshold_weak}
                  onChange={(e) => setCfg({ ...cfg, threshold_weak: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1 text-sm disabled:bg-slate-100"
                />
              </div>
            </div>

            {user?.role === "super_admin" ? (
              <button type="submit" className="rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white">
                Update Global Policy
              </button>
            ) : (
              <p className="text-xs text-slate-500">Only Super Administrators can persist global weight changes.</p>
            )}
          </form>
        </Card>
      </div>
    </div>
  );
}
