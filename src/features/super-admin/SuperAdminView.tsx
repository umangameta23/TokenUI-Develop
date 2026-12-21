import { useState } from "react";
import type {
  BusinessMode,
  EnrollTenantRequest,
  SubscriptionPlan,
  TenantDto,
} from "../../types/api";

interface Props {
  tenants: TenantDto[];
  activeTenant: TenantDto | null;
  busy: boolean;
  includeInactive: boolean;
  onToggleIncludeInactive: (next: boolean) => void;
  onSelectTenant: (tenantId: string) => void;
  onEnrollTenant: (payload: EnrollTenantRequest) => Promise<void>;
  onUpdatePlan: (tenantId: string, plan: SubscriptionPlan) => Promise<void>;
  onToggleTenantActive: (tenantId: string, isActive: boolean) => Promise<void>;
}

export function SuperAdminView({
  tenants,
  activeTenant,
  busy,
  includeInactive,
  onToggleIncludeInactive,
  onSelectTenant,
  onEnrollTenant,
  onUpdatePlan,
  onToggleTenantActive,
}: Props) {
  const [name, setName] = useState("");
  const [handoffTarget, setHandoffTarget] = useState("Kitchen KDS");
  const [locality, setLocality] = useState("Hinjewadi Phase 1");
  const [postalCode, setPostalCode] = useState("411057");
  const [mode, setMode] = useState<BusinessMode>("order_queue");
  const [plan, setPlan] = useState<SubscriptionPlan>("FREE");
  const [whatsappAddon, setWhatsappAddon] = useState(false);

  const qrUrl = activeTenant?.slug
    ? `${window.location.origin}/#/q/${activeTenant.slug}`
    : activeTenant
      ? `${window.location.origin}/?tenant=${activeTenant.id}`
      : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    await onEnrollTenant({
      name: name.trim(),
      handoffTarget: handoffTarget.trim() || undefined,
      locality: locality.trim() || undefined,
      city: "Pune",
      postalCode: postalCode.trim() || undefined,
      mode,
      plan,
      whatsAppAddon: whatsappAddon,
    });

    setName("");
  };

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white">
              Onboard New Tenant
            </h2>
            <p className="text-xs text-slate-400">
              Always available even when zero tenants exist.
            </p>
          </div>
          {qrUrl && (
            <div className="text-xs text-emerald-300 break-all">
              QR Link: {qrUrl}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Business / Clinic name"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          />
          <input
            type="text"
            value={handoffTarget}
            onChange={(e) => setHandoffTarget(e.target.value)}
            placeholder="Handoff target"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          />
          <input
            type="text"
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            placeholder="Locality"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          />
          <input
            type="text"
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            placeholder="Postal / PIN code"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          />
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as BusinessMode)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          >
            <option value="order_queue">order_queue (Retail / F&amp;B)</option>
            <option value="queue_only">queue_only (Clinic / OPD)</option>
          </select>
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          >
            <option value="FREE">FREE</option>
            <option value="PRO">PRO</option>
            <option value="ENTERPRISE">ENTERPRISE</option>
          </select>

          <label className="flex items-center gap-2 text-sm text-slate-300 sm:col-span-2 lg:col-span-2">
            <input
              type="checkbox"
              checked={whatsappAddon}
              onChange={(e) => setWhatsappAddon(e.target.checked)}
              className="rounded border-slate-600 bg-slate-800"
            />
            Enable WhatsApp delay / token alerts add-on
          </label>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            {busy ? "Saving..." : "Enroll Tenant"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            Tenants ({tenants.length})
          </h2>
          <label className="flex items-center gap-2 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => onToggleIncludeInactive(e.target.checked)}
              className="rounded border-slate-600 bg-slate-800"
            />
            Show inactive tenants
          </label>
        </div>

        <div className="space-y-2">
          {tenants.map((tenant) => {
            const isSelected = activeTenant?.id === tenant.id;
            return (
              <div
                key={tenant.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-100">
                      {tenant.name}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        tenant.isActive
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {tenant.isActive ? "Active" : "Inactive"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">
                    {tenant.mode} · {tenant.plan}
                    {tenant.postalCode ? ` · ${tenant.postalCode}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={tenant.plan as SubscriptionPlan}
                    disabled={busy}
                    onChange={(e) =>
                      void onUpdatePlan(
                        tenant.id,
                        e.target.value as SubscriptionPlan,
                      )
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                  >
                    <option value="FREE">FREE</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => onSelectTenant(tenant.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs ${
                      isSelected
                        ? "bg-sky-500 font-medium text-slate-950"
                        : "bg-slate-800 text-slate-200"
                    }`}
                  >
                    Select
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void onToggleTenantActive(tenant.id, !tenant.isActive)
                    }
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                      tenant.isActive
                        ? "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                        : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                    }`}
                  >
                    {tenant.isActive ? "Deactivate" : "Activate"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
