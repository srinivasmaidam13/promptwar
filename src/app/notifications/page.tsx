"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { publishUnreadCount } from "@/lib/notifications";
import { Card } from "@/components/ui/Card";
import { formatRelativeDate } from "@/lib/reports";

export default function NotificationsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);

  const load = async () => {
    const res = await apiFetch<{ notifications: any[] }>("/api/notifications");
    setItems(res.notifications);
    publishUnreadCount(res.notifications.filter((n) => !n.is_read).length);
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  async function markRead(id: string) {
    await apiFetch(`/api/notifications/${id}/read`, { method: "POST" });
    await load();
  }

  async function markAll() {
    await apiFetch("/api/notifications/read-all", { method: "POST" });
    await load();
  }

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg space-y-4 p-8 text-center">
        <h1 className="text-xl font-semibold">Sign in to view notifications</h1>
        <Link href="/login" className="inline-block rounded-xl bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white">
          Sign in
        </Link>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Real-Time Notification Inbox</h1>
          <p className="text-sm text-slate-600">Live match alerts, secure relay messages, and handover updates.</p>
        </div>
        {items.some((n) => !n.is_read) && (
          <button
            type="button"
            onClick={() => void markAll()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700"
          >
            <CheckCheck className="h-4 w-4" /> Mark all read
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <Card className="p-6 text-sm text-slate-600">Your inbox is clear.</Card>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <Card key={n.id} className={`p-5 ${n.is_read ? "opacity-75" : "border-blue-300 bg-blue-50/30"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Bell className={`h-4 w-4 ${n.is_read ? "text-slate-400" : "text-blue-600"}`} />
                    <h2 className="font-semibold text-slate-900">{n.title}</h2>
                  </div>
                  <p className="text-sm text-slate-600">{n.body}</p>
                  <p className="text-xs text-slate-400">{formatRelativeDate(n.created_at)}</p>
                </div>
                <div className="flex items-center gap-2">
                  {n.match_id && (
                    <Link href={`/matches/${n.match_id}`} className="rounded-lg bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white">
                      Open Match
                    </Link>
                  )}
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => void markRead(n.id)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
