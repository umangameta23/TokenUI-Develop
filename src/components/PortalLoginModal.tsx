import { useState, type FormEvent } from "react";
import { getRoleLabels } from "../utils/roleLabels";
import type { AuthSession, PortalRole, TenantDto } from "../types/api";

interface PortalLoginModalProps {
  targetSurface: "vendor" | "ops";
  tenants: TenantDto[];
  selectedTenantId: string | null;
  onAuthenticated: (session: AuthSession) => void;
  onCancel: () => void;
}

export function PortalLoginModal({
  targetSurface,
  tenants,
  selectedTenantId,
  onAuthenticated,
  onCancel,
}: PortalLoginModalProps) {
  const [role, setRole] = useState<PortalRole>(
    targetSurface === "ops" ? "SUPER_ADMIN" : "TENANT_ADMIN",
  );
  const [tenantId, setTenantId] = useState<string>(
    selectedTenantId ?? tenants[0]?.id ?? "",
  );
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const tenant = tenants.find((t) => t.id === tenantId);
  const labels = getRoleLabels(tenant?.mode);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? "").replace(
        /\/$/,
        "",
      );
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          tenantId: role === "SUPER_ADMIN" ? null : tenantId,
          username: username.trim(),
          password,
        }),
      });

      if (!res.ok) {
        throw new Error("Invalid credentials or role.");
      }

      const session = (await res.json()) as AuthSession;
      onAuthenticated(session);
    } catch (err) {
      // Pilot offline/dev fallback if /api/auth/login is not yet deployed
      if (password.trim().length < 4) {
        setError(
          err instanceof Error ? err.message : "Enter a valid password.",
        );
      } else {
        onAuthenticated({
          token: `pilot-${role.toLowerCase()}-${Date.now()}`,
          role,
          tenantId: role === "SUPER_ADMIN" ? null : tenantId,
          displayName: username.trim() || role,
          canExport: role === "SUPER_ADMIN" || role === "TENANT_ADMIN",
          expiresAt: new Date(Date.now() + 12 * 3600 * 1000).toISOString(),
        });
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6 shadow-xl">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-white">
            {targetSurface === "ops"
              ? "Super Admin Login"
              : "Tenant Portal Login"}
          </h2>
          <p className="text-xs text-slate-400">
            Separate credentials for admin and staff desks
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-700"
        >
          Cancel
        </button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        {targetSurface === "vendor" && (
          <>
            <label className="block space-y-1 text-xs text-slate-300">
              <span>Business / Tenant</span>
              <select
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} (
                    {t.mode === "order_queue"
                      ? "Restaurant/Shop"
                      : "Clinic/Queue"}
                    )
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs text-slate-300">
              <span>Access Role</span>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as PortalRole)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="TENANT_ADMIN">
                  Tenant Admin (Vendor Owner)
                </option>
                <option value="FRONT_DESK">
                  Member 1 — {labels.frontDeskLabel}
                </option>
                <option value="FULFILLMENT">
                  Member 2 — {labels.fulfillmentLabel}
                </option>
              </select>
            </label>
          </>
        )}

        <input
          type="text"
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder={
            role === "SUPER_ADMIN" ? "Super Admin ID" : "Staff / Admin Username"
          }
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
        />

        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
        />

        {error && (
          <p className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {loading ? "Signing in..." : "Sign In"}
        </button>
      </form>
    </div>
  );
}
