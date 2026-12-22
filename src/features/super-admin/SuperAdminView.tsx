import { useState, type FormEvent } from "react";
import { QrCodeCard } from "../../components/QrCodeCard";
import { buildCustomerQrUrl } from "../../utils/qrUrl";
import type {
  EnrollTenantRequest,
  SubscriptionPlan,
  TenantDto,
} from "../../types/api";

interface SuperAdminViewProps {
  tenants: TenantDto[];
  activeTenant: TenantDto | null;
  busy: boolean;
  includeInactive: boolean;
  recentlyUpdatedTenantId?: string | null;
  onToggleIncludeInactive: (value: boolean) => void;
  onSelectTenant: (tenantId: string | null) => void;
  onEnrollTenant: (payload: EnrollTenantRequest) => Promise<void> | void;
  onUpdatePlan: (
    tenantId: string,
    plan: SubscriptionPlan,
  ) => Promise<void> | void;
  onToggleTenantActive: (
    tenantId: string,
    isActive: boolean,
  ) => Promise<void> | void;
}

const PLANS: SubscriptionPlan[] = ["FREE", "BASIC", "PRO"];

export function SuperAdminView({
  tenants,
  activeTenant,
  busy,
  includeInactive,
  recentlyUpdatedTenantId,
  onToggleIncludeInactive,
  onSelectTenant,
  onEnrollTenant,
  onUpdatePlan,
  onToggleTenantActive,
}: SuperAdminViewProps) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [mode, setMode] = useState<"queue_only" | "order_queue">("queue_only");
  const [city, setCity] = useState("Pune");
  const [postalCode, setPostalCode] = useState("411057");
  const [handoffTarget, setHandoffTarget] = useState("Reception Desk");
  const [plan, setPlan] = useState<SubscriptionPlan>("FREE");

  const handleEnroll = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const derivedSlug =
      slug.trim() ||
      name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/(^-|-$)/g, "");

    await onEnrollTenant({
      name: name.trim(),
      slug: derivedSlug,
      mode,
      city: city.trim() || undefined,
      postalCode: postalCode.trim() || undefined,
      handoffTarget: handoffTarget.trim() || undefined,
      plan,
    });

    setName("");
    setSlug("");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="space-y-4 lg:col-span-2">
        <form
          onSubmit={handleEnroll}
          className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5"
        >
          <h2 className="text-lg font-semibold text-white">Enroll Tenant</h2>

          <div className="grid gap-3 md:grid-cols-2">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Business name (e.g., Joshi Wadewale)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100"
            />
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="Slug (auto-generated if empty)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100"
            />
            <select
              value={mode}
              onChange={(e) =>
                setMode(e.target.value as "queue_only" | "order_queue")
              }
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100"
            >
              <option value="queue_only">Queue Only (Clinic / Salon)</option>
              <option value="order_queue">
                Order Queue (Restaurant / Store)
              </option>
            </select>
            <select
              value={plan}
              onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100"
            >
              {PLANS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100"
            />
            <input
              type="text"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              placeholder="PIN / Postal Code"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <input
              type="text"
              value={handoffTarget}
              onChange={(e) => setHandoffTarget(e.target.value)}
              placeholder="Handoff / Desk"
              className="min-w-56 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {busy ? "Saving..." : "Enroll Tenant"}
            </button>
          </div>
        </form>

        <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-white">
              Tenants ({tenants.length})
            </h3>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={includeInactive}
                onChange={(e) => onToggleIncludeInactive(e.target.checked)}
              />
              Show inactive
            </label>
          </div>

          <div className="space-y-2.5">
            {tenants.map((tenant) => {
              const isHighlighted = tenant.id === recentlyUpdatedTenantId;
              const isSelected = activeTenant?.id === tenant.id;
              return (
                <div
                  key={tenant.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 transition-colors ${
                    isHighlighted
                      ? "ring-2 ring-amber-400/80 bg-amber-500/10"
                      : ""
                  } ${isSelected ? "border-amber-500/50" : ""}`}
                >
                  <div>
                    <p className="font-medium text-white">{tenant.name}</p>
                    <p className="text-xs text-slate-400">
                      {tenant.mode} ·{" "}
                      {[tenant.city, tenant.postalCode]
                        .filter(Boolean)
                        .join(" · ")}{" "}
                      · {tenant.isActive ? "Active" : "Inactive"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectTenant(tenant.id)}
                      className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700"
                    >
                      Select
                    </button>
                    <select
                      aria-label={`Plan for ${tenant.name}`}
                      value={(tenant.plan as SubscriptionPlan) ?? "Free"}
                      disabled={busy}
                      onChange={(e) =>
                        void onUpdatePlan(
                          tenant.id,
                          e.target.value as SubscriptionPlan,
                        )
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      {PLANS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onToggleTenantActive(tenant.id, !tenant.isActive)
                      }
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                        tenant.isActive
                          ? "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                          : "bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                      }`}
                    >
                      {tenant.isActive ? "Disable" : "Activate"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <h3 className="mb-3 text-base font-semibold text-white">
          Tenant Counter QR
        </h3>
        {activeTenant ? (
          <QrCodeCard
            value={buildCustomerQrUrl(activeTenant.slug || activeTenant.id)}
            label={activeTenant.name}
            subtitle={`${activeTenant.mode} · Scan to join queue`}
            size={210}
          />
        ) : (
          <p className="text-sm text-slate-400">
            Enroll or select a tenant to generate its scannable QR code.
          </p>
        )}
      </div>
    </div>
  );
}
