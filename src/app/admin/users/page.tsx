"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Award } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { Card } from "@/components/ui/Card";

export default function AdminUsersPage() {
  const { user } = useAuth();
  const [users, setUsers] = useState<any[]>([]);
  const [error, setError] = useState("");

  const load = async () => {
    try {
      const res = await apiFetch<{ users: any[] }>("/api/admin/users");
      setUsers(res.users);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    }
  };

  useEffect(() => {
    if (user) void load();
  }, [user]);

  async function updateRole(uid: string, role: string, is_active: boolean) {
    setError("");
    try {
      await apiFetch(`/api/admin/users/${uid}`, {
        method: "PATCH",
        body: JSON.stringify({ role, is_active }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Role update failed (Super Admin required)");
    }
  }

  return (
    <div className="space-y-6">
      <Link href="/admin" className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline">
        <ArrowLeft className="h-4 w-4" /> Back to Admin Command Center
      </Link>

      <div>
        <h1 className="text-2xl font-semibold text-slate-900">User &amp; Trust Management</h1>
        <p className="text-sm text-slate-600">Inspect Good-Samaritan karma tiers and manage campus staff roles.</p>
      </div>

      {error && <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <Card className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">User</th>
              <th className="px-4 py-3">Department</th>
              <th className="px-4 py-3">Trust &amp; Karma</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-slate-900">{u.full_name || "User"}</p>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </td>
                <td className="px-4 py-3 text-xs text-slate-600">{u.department || "—"}</td>
                <td className="px-4 py-3">
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    <Award className="h-3.5 w-3.5" /> {u.karma_points ?? 100} ({u.trust_tier || "Trusted"})
                  </span>
                </td>
                <td className="px-4 py-3">
                  <select
                    disabled={user?.role !== "super_admin"}
                    value={u.role}
                    onChange={(e) => void updateRole(u.id, e.target.value, u.is_active)}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs disabled:opacity-60"
                  >
                    <option value="student">student</option>
                    <option value="campus_admin">campus_admin</option>
                    <option value="super_admin">super_admin</option>
                  </select>
                </td>
                <td className="px-4 py-3">
                  <button
                    type="button"
                    disabled={user?.role !== "super_admin"}
                    onClick={() => void updateRole(u.id, u.role, !u.is_active)}
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      u.is_active ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                    } disabled:opacity-60`}
                  >
                    {u.is_active ? "Active" : "Suspended"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
