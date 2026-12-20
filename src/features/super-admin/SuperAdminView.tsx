import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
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
  onToggleIncludeInactive: (value: boolean) => void;
  onSelectTenant: (tenantId: string) => void;
  onEnrollTenant: (req: EnrollTenantRequest) => Promise<void>;
  onUpdatePlan: (tenantId: string, plan: SubscriptionPlan) => Promise<void>;
}

export function SuperAdminView({
  tenants,
  activeTenant,
  busy,
  onSelectTenant,
  onEnrollTenant,
  onUpdatePlan,
}: Props) {
  const [name, setName] = useState("");
  const [handoffTarget, setHandoffTarget] = useState("Kitchen KDS");
  const [locality, setLocality] = useState("Hinjewadi Phase 1");
  const [postalCode, setPostalCode] = useState("411057");
  const [mode, setMode] = useState<BusinessMode>("order_queue");
  const [plan, setPlan] = useState<SubscriptionPlan>("FREE");
  const [whatsAppAddon, setWhatsAppAddon] = useState(false);

  const qrUrl = activeTenant
    ? `${window.location.origin}/#/q/${activeTenant.slug}`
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
    });
    setName("");
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-5"
      >
        <h2 className="text-lg font-bold text-white">Onboard Tenant & QR</h2>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Tenant Name"
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        />
        <input
          value={handoffTarget}
          onChange={(e) => setHandoffTarget(e.target.value)}
          placeholder="Handoff Target (e.g. Dr. Rao Cabin 2 / Kitchen KDS)"
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
        />
        <div className="grid grid-cols-2 gap-2">
          <input
            value={locality}
            onChange={(e) => setLocality(e.target.value)}
            placeholder="Locality"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <input
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            placeholder="PIN Code"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as BusinessMode)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          >
            <option value="order_queue">order_queue</option>
            <option value="queue_only">queue_only</option>
          </select>
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          >
            <option value="FREE">FREE</option>
            <option value="BASIC">BASIC</option>
            <option value="PRO">PRO</option>
          </select>
        </div>
        // Inside form:
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={whatsAppAddon}
            onChange={(e) => setWhatsAppAddon(e.target.checked)}
          />
          Enable WhatsApp Add-on
        </label>
        <button
          type="submit"
          disabled={busy}
          className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-black text-slate-950 disabled:opacity-50"
        >
          {busy ? "Saving..." : "Create Tenant & Generate QR"}
        </button>
      </form>

      <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-7">
        {activeTenant && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-950 p-4">
            <div>
              <p className="text-xs font-bold uppercase text-emerald-400">
                Active Customer QR
              </p>
              <p className="font-bold text-white">{activeTenant.name}</p>
              <p className="break-all text-xs text-slate-400">{qrUrl}</p>
            </div>
            <div className="rounded-xl bg-white p-2.5">
              <QRCodeSVG value={qrUrl} size={112} />
            </div>
          </div>
        )}

        {tenants.map((t) => (
          <div
            key={t.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3.5"
          >
            <div>
              <p className="font-bold text-white">{t.name}</p>
              <p className="text-xs text-slate-400">
                {[t.locality, t.postalCode].filter(Boolean).join(" • ")} •{" "}
                {t.handoffTarget ?? t.mode}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={t.plan}
                onChange={(e) =>
                  void onUpdatePlan(t.id, e.target.value as SubscriptionPlan)
                }
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white"
              >
                <option value="FREE">FREE</option>
                <option value="BASIC">BASIC</option>
                <option value="PRO">PRO</option>
              </select>
              <button
                type="button"
                onClick={() => onSelectTenant(t.id)}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-emerald-300"
              >
                Select
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
