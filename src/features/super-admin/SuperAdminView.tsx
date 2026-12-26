import { useMemo, useState, type FormEvent } from "react";
import { enrollTenantAdmin } from "../../api/authApi";
import { getRoleLabels } from "../../utils/roleLabels";
import type {
  BusinessMode,
  EnrollTenantRequest,
  SubscriptionPlan,
  TenantDto,
} from "../../types/api";

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(
    /\/+$/,
    "",
  ) || "http://localhost:5009";

type TenantExtraFields = TenantDto & {
  billingName?: string | null;
  adminUsername?: string | null;
  adminEmail?: string | null;
  adminMobile?: string | null;
};

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function resolveEnrolledTenantId(params: {
  enrollResult?: TenantDto | void;
  fallbackTenants: TenantDto[];
  trimmedName: string;
  trimmedSlug?: string;
  authToken?: string;
}): Promise<string | undefined> {
  const { enrollResult, fallbackTenants, trimmedName, trimmedSlug, authToken } =
    params;

  if (
    enrollResult &&
    typeof enrollResult === "object" &&
    "id" in enrollResult &&
    enrollResult.id
  ) {
    return enrollResult.id;
  }

  const targetSlug = trimmedSlug || toSlug(trimmedName);
  const targetName = trimmedName.toLowerCase();

  const matchInList = (list: TenantDto[]): string | undefined => {
    const bySlug = targetSlug
      ? [...list]
          .reverse()
          .find((t) => t.slug?.toLowerCase() === targetSlug.toLowerCase())
      : undefined;
    if (bySlug) return bySlug.id;

    const byName = [...list]
      .reverse()
      .find((t) => t.name.toLowerCase() === targetName);
    return byName?.id;
  };

  const immediateMatch = matchInList(fallbackTenants);
  if (immediateMatch) return immediateMatch;

  try {
    const headers: Record<string, string> = {};
    if (authToken) headers.Authorization = `Bearer ${authToken}`;

    const res = await fetch(`${API_BASE}/api/tenants?includeInactive=true`, {
      headers,
    });
    if (!res.ok) return undefined;

    const latestTenants = (await res.json()) as TenantDto[];
    return matchInList(latestTenants);
  } catch {
    return undefined;
  }
}

interface SuperAdminViewProps {
  tenants: TenantDto[];
  activeTenant: TenantDto | null;
  authToken?: string;
  busy: boolean;
  includeInactive: boolean;
  recentlyUpdatedTenantId: string | null;
  onToggleIncludeInactive: (value: boolean) => void;
  onTenantUpdated?: () => Promise<void> | void;
  onSelectTenant: (tenantId: string) => void;
  onEnrollTenant: (
    payload: EnrollTenantRequest,
  ) => Promise<TenantDto | void> | TenantDto | void;
  onUpdatePlan: (
    tenantId: string,
    plan: SubscriptionPlan,
  ) => Promise<void> | void;
  onToggleTenantActive: (
    tenantId: string,
    isActive: boolean,
  ) => Promise<void> | void;
}

export function SuperAdminView({
  tenants,
  activeTenant,
  authToken,
  busy,
  includeInactive,
  recentlyUpdatedTenantId,
  onToggleIncludeInactive,
  onTenantUpdated,
  onSelectTenant,
  onEnrollTenant,
  onUpdatePlan,
  onToggleTenantActive,
}: SuperAdminViewProps) {
  const [name, setName] = useState("");
  const [billingName, setBillingName] = useState("");
  const [slug, setSlug] = useState("");
  const [mode, setMode] = useState<BusinessMode>("order_queue");
  const [plan, setPlan] = useState<SubscriptionPlan>("FREE");
  const [city, setCity] = useState("Pune");
  const [postalCode, setPostalCode] = useState("");
  const [handoffTarget, setHandoffTarget] = useState("Pickup Counter");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [canExport, setCanExport] = useState(true);
  const [adminUsername, setAdminUsername] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminMobile, setAdminMobile] = useState("");
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [adminSeedStatus, setAdminSeedStatus] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Optimistic edits for existing tenants until BE refresh completes
  const [tenantOverrides, setTenantOverrides] = useState<
    Record<string, Partial<TenantExtraFields>>
  >({});

  // Edit Tenant modal state
  const [editingTenant, setEditingTenant] = useState<TenantExtraFields | null>(
    null,
  );
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editBillingName, setEditBillingName] = useState("");
  const [editCity, setEditCity] = useState("");
  const [editPostalCode, setEditPostalCode] = useState("");
  const [editHandoffTarget, setEditHandoffTarget] = useState("");
  const [editAdminUsername, setEditAdminUsername] = useState("");
  const [editAdminEmail, setEditAdminEmail] = useState("");
  const [editAdminMobile, setEditAdminMobile] = useState("");
  const [editSaving, setEditSaving] = useState(false);

  const labels = getRoleLabels(mode);

  const resolvedTenants = useMemo<TenantExtraFields[]>(
    () =>
      tenants.map((t) => ({
        ...(t as TenantExtraFields),
        ...(tenantOverrides[t.id] ?? {}),
      })),
    [tenants, tenantOverrides],
  );

  const kpis = useMemo(() => {
    const active = resolvedTenants.filter((t) => t.isActive).length;
    const inactive = resolvedTenants.length - active;
    const orderQueues = resolvedTenants.filter(
      (t) => t.mode === "order_queue",
    ).length;
    const tokenQueues = resolvedTenants.length - orderQueues;
    return {
      total: resolvedTenants.length,
      active,
      inactive,
      orderQueues,
      tokenQueues,
    };
  }, [resolvedTenants]);

  const handleModeChange = (nextMode: BusinessMode) => {
    setMode(nextMode);
    const nextLabels = getRoleLabels(nextMode);
    setHandoffTarget(nextLabels.defaultHandoff);
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation not supported.");
      return;
    }
    setGpsStatus("Fetching coordinates...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setGpsStatus("GPS captured.");
      },
      () => {
        setGpsStatus("Permission denied; enter coordinates manually.");
      },
    );
  };

  const openEditTenant = (t: TenantExtraFields) => {
    setEditingTenant(t);
    setEditDisplayName(t.name);
    setEditBillingName(t.billingName ?? t.name);
    setEditCity(t.city ?? "");
    setEditPostalCode(t.postalCode ?? "");
    setEditHandoffTarget(t.handoffTarget ?? "");
    setEditAdminUsername(t.adminUsername ?? "");
    setEditAdminEmail(t.adminEmail ?? "");
    setEditAdminMobile(t.adminMobile ?? "");
    setAdminSeedStatus(null);
  };

  const handleSaveEditTenant = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingTenant || !editDisplayName.trim()) return;

    const targetTenantId = editingTenant.id;
    const trimmedName = editDisplayName.trim();
    const trimmedBilling = editBillingName.trim() || trimmedName;
    const trimmedCity = editCity.trim() || undefined;
    const trimmedPostal = editPostalCode.trim() || undefined;
    const trimmedHandoff = editHandoffTarget.trim() || undefined;
    const trimmedAdminUser = editAdminUsername.trim() || undefined;
    const trimmedAdminEmail = editAdminEmail.trim() || undefined;
    const trimmedAdminMobile = editAdminMobile.trim() || undefined;

    setEditSaving(true);
    setAdminSeedStatus(null);

    const patchPayload = {
      name: trimmedName,
      billingName: trimmedBilling,
      city: trimmedCity ?? null,
      postalCode: trimmedPostal ?? null,
      handoffTarget: trimmedHandoff ?? null,
      adminUsername: trimmedAdminUser ?? null,
      adminEmail: trimmedAdminEmail ?? null,
      adminMobile: trimmedAdminMobile ?? null,
    };

    // Optimistic UI update so demo flow stays smooth
    setTenantOverrides((prev) => ({
      ...prev,
      [targetTenantId]: {
        ...(prev[targetTenantId] ?? {}),
        name: trimmedName,
        billingName: trimmedBilling,
        city: trimmedCity,
        postalCode: trimmedPostal,
        handoffTarget: trimmedHandoff,
        adminUsername: trimmedAdminUser,
        adminEmail: trimmedAdminEmail,
        adminMobile: trimmedAdminMobile,
      },
    }));

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch(`${API_BASE}/api/tenants/${targetTenantId}`, {
        method: "PUT",
        headers,
        body: JSON.stringify(patchPayload),
      });

      if (!res.ok) {
        setAdminSeedStatus({
          type: "error",
          message: `Updated locally for demo, but backend returned ${res.status}.`,
        });
      } else {
        setTenantOverrides((prev) => {
          const next = { ...prev };
          delete next[targetTenantId];
          return next;
        });
        await onTenantUpdated?.();
        setAdminSeedStatus({
          type: "success",
          message: `Saved details for "${trimmedName}" (admin password unchanged).`,
        });
      }
      setEditingTenant(null);
    } catch {
      setAdminSeedStatus({
        type: "error",
        message: `Updated locally for demo, but API call failed.`,
      });
      setEditingTenant(null);
    } finally {
      setEditSaving(false);
    }
  };

  const handleEnrollSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;

    setAdminSeedStatus(null);

    const trimmedBillingName = billingName.trim() || trimmedName;
    const trimmedSlug = slug.trim() || undefined;
    const trimmedAdminUsername = adminUsername.trim();
    const rawAdminPassword = adminPassword;
    const trimmedAdminEmail = adminEmail.trim();
    const trimmedAdminMobile = adminMobile.trim();

    const parsedLat = latitude.trim() ? Number(latitude) : undefined;
    const parsedLng = longitude.trim() ? Number(longitude) : undefined;

    const payload = {
      name: trimmedName,
      billingName: trimmedBillingName,
      slug: trimmedSlug,
      mode,
      plan,
      handoffTarget: handoffTarget.trim() || labels.defaultHandoff,
      city: city.trim() || undefined,
      postalCode: postalCode.trim() || undefined,
      latitude:
        parsedLat !== undefined && Number.isFinite(parsedLat)
          ? parsedLat
          : undefined,
      longitude:
        parsedLng !== undefined && Number.isFinite(parsedLng)
          ? parsedLng
          : undefined,
      canExport,
      adminEmail: trimmedAdminEmail || undefined,
      adminMobile: trimmedAdminMobile || undefined,
    } as EnrollTenantRequest;

    const enrollResult = await onEnrollTenant(payload);

    if (trimmedAdminUsername && rawAdminPassword) {
      const resolvedTenantId = await resolveEnrolledTenantId({
        enrollResult,
        fallbackTenants: tenants,
        trimmedName,
        trimmedSlug,
        authToken,
      });

      if (!authToken) {
        setAdminSeedStatus({
          type: "error",
          message:
            "Tenant enrolled, but missing auth token to save Tenant Admin in portal_users.",
        });
      } else if (!resolvedTenantId) {
        setAdminSeedStatus({
          type: "error",
          message:
            "Tenant enrolled, but could not resolve new tenant ID to save Tenant Admin account.",
        });
      } else {
        try {
          await enrollTenantAdmin(resolvedTenantId, authToken, {
            username: trimmedAdminUsername,
            password: rawAdminPassword,
            displayName: trimmedName,
            email: trimmedAdminEmail || undefined,
            mobileNumber: trimmedAdminMobile || undefined,
            mustChangePassword: true,
          });
          setAdminSeedStatus({
            type: "success",
            message: `Saved Tenant Admin "${trimmedAdminUsername}" for login & OTP reset (first-login password change required).`,
          });
        } catch (err) {
          setAdminSeedStatus({
            type: "error",
            message:
              err instanceof Error
                ? err.message
                : "Failed to save Tenant Admin account.",
          });
        }
      }
    }

    setName("");
    setBillingName("");
    setSlug("");
    setPostalCode("");
    setLatitude("");
    setLongitude("");
    setAdminUsername("");
    setAdminPassword("");
    setAdminEmail("");
    setAdminMobile("");
    setGpsStatus(null);
  };

  return (
    <div className="space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-[11px] text-slate-400">Total Tenants</p>
          <p className="mt-0.5 text-lg font-bold text-white">{kpis.total}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-[11px] text-slate-400">Active</p>
          <p className="mt-0.5 text-lg font-bold text-emerald-400">
            {kpis.active}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-[11px] text-slate-400">Inactive</p>
          <p className="mt-0.5 text-lg font-bold text-rose-300">
            {kpis.inactive}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-[11px] text-slate-400">Order / Token</p>
          <p className="mt-0.5 text-lg font-bold text-sky-300">
            {kpis.orderQueues} / {kpis.tokenQueues}
          </p>
        </div>
      </div>

      <form
        onSubmit={handleEnrollSubmit}
        className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-white">Enroll Tenant</h2>
            <p className="text-xs text-slate-400">
              Staff roles adapt automatically: {labels.frontDeskLabel} &amp;{" "}
              {labels.fulfillmentLabel}
            </p>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={canExport}
              onChange={(e) => setCanExport(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950"
            />
            <span>CanExport (Excel / Row Archive)</span>
          </label>
        </div>

        {adminSeedStatus && (
          <div
            className={`rounded-xl border px-3.5 py-2.5 text-xs ${
              adminSeedStatus.type === "success"
                ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
                : "border-rose-500/40 bg-rose-950/30 text-rose-200"
            }`}
          >
            {adminSeedStatus.message}
          </div>
        )}

        <div className="grid gap-3 md:grid-cols-3">
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Display Name (shown to customers) *"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="text"
            value={billingName}
            onChange={(e) => setBillingName(e.target.value)}
            placeholder="Billing / Legal Name (optional)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="text"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="Slug (auto-generated if empty)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <select
            value={mode}
            onChange={(e) => handleModeChange(e.target.value as BusinessMode)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          >
            <option value="order_queue">Order Queue (Restaurant / Shop)</option>
            <option value="queue_only">Queue Only (Clinic / Hospital)</option>
          </select>

          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value as SubscriptionPlan)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          >
            <option value="FREE">FREE</option>
            <option value="BASIC">BASIC</option>
            <option value="PRO">PRO</option>
          </select>

          <input
            type="text"
            value={handoffTarget}
            onChange={(e) => setHandoffTarget(e.target.value)}
            placeholder="Handoff / Desk label"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
        </div>

        <div className="grid gap-3 md:grid-cols-4">
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="text"
            value={postalCode}
            onChange={(e) => setPostalCode(e.target.value)}
            placeholder="PIN Code"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="number"
            step="any"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            placeholder="Latitude (e.g., 18.5912)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
          <div className="flex gap-2">
            <input
              type="number"
              step="any"
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="Longitude (e.g., 73.7389)"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
            />
            <button
              type="button"
              onClick={handleCaptureGps}
              className="shrink-0 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
            >
              GPS
            </button>
          </div>
        </div>
        {gpsStatus && <p className="text-xs text-emerald-300">{gpsStatus}</p>}

        <div className="grid gap-3 md:grid-cols-2">
          <input
            type="text"
            value={adminUsername}
            onChange={(e) => setAdminUsername(e.target.value)}
            placeholder="Tenant Admin Login ID (optional)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="password"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            placeholder="Tenant Admin Temporary Password"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="email"
            value={adminEmail}
            onChange={(e) => setAdminEmail(e.target.value)}
            placeholder="Admin Email (for password reset)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
          <input
            type="tel"
            value={adminMobile}
            onChange={(e) => setAdminMobile(e.target.value)}
            placeholder="Admin Mobile Number (for OTP reset)"
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
          />
        </div>

        <button
          type="submit"
          disabled={busy}
          className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
        >
          {busy ? "Enrolling..." : "Enroll Tenant"}
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">
            Tenants ({resolvedTenants.length})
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

        <div className="grid gap-3 md:grid-cols-2">
          {resolvedTenants.map((t) => {
            const isSelected = activeTenant?.id === t.id;
            const isHighlighted = recentlyUpdatedTenantId === t.id;
            return (
              <div
                key={t.id}
                className={`space-y-2 rounded-xl border p-4 ${
                  isHighlighted
                    ? "border-emerald-400 bg-emerald-950/20"
                    : isSelected
                      ? "border-amber-500/60 bg-slate-950"
                      : "border-slate-800 bg-slate-950/70"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectTenant(t.id)}
                    className="text-left font-semibold text-white hover:text-emerald-300"
                  >
                    {t.name}
                  </button>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                      t.isActive
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-rose-500/20 text-rose-300"
                    }`}
                  >
                    {t.isActive ? "Active" : "Inactive"}
                  </span>
                </div>

                <p className="text-xs text-slate-400">
                  {[t.city, t.postalCode].filter(Boolean).join(" · ") || t.slug}
                  {t.latitude != null && t.longitude != null
                    ? ` · GPS ${t.latitude.toFixed(4)}, ${t.longitude.toFixed(4)}`
                    : " · No GPS"}
                </p>

                {(t.billingName ||
                  t.adminUsername ||
                  t.adminEmail ||
                  t.adminMobile) && (
                  <p className="text-[11px] text-slate-500">
                    {t.billingName && t.billingName !== t.name
                      ? `Billing: ${t.billingName}`
                      : null}
                    {t.adminUsername
                      ? `${t.billingName && t.billingName !== t.name ? " · " : ""}Admin: @${t.adminUsername}`
                      : null}
                    {t.adminEmail ? ` · ${t.adminEmail}` : null}
                    {t.adminMobile ? ` · ${t.adminMobile}` : null}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <select
                    value={t.plan}
                    onChange={(e) =>
                      void onUpdatePlan(
                        t.id,
                        e.target.value as SubscriptionPlan,
                      )
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
                  >
                    <option value="FREE">FREE</option>
                    <option value="BASIC">BASIC</option>
                    <option value="PRO">PRO</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => openEditTenant(t)}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onToggleTenantActive(t.id, !t.isActive)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold disabled:opacity-50 ${
                      t.isActive
                        ? "border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                        : "border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                    }`}
                  >
                    {t.isActive ? "Deactivate" : "Activate"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {editingTenant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleSaveEditTenant}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-white">
                  Edit Tenant: {editingTenant.name}
                </h3>
                <p className="text-xs text-slate-400">
                  Update business details or admin login/recovery contact info
                  (password is never shown or changed here).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTenant(null)}
                className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300"
              >
                Close
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                required
                value={editDisplayName}
                onChange={(e) => setEditDisplayName(e.target.value)}
                placeholder="Display Name *"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                value={editBillingName}
                onChange={(e) => setEditBillingName(e.target.value)}
                placeholder="Billing / Legal Name"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
                placeholder="City"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                value={editPostalCode}
                onChange={(e) => setEditPostalCode(e.target.value)}
                placeholder="PIN Code"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                value={editHandoffTarget}
                onChange={(e) => setEditHandoffTarget(e.target.value)}
                placeholder="Handoff / Desk Label"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white sm:col-span-2"
              />
            </div>

            <div className="space-y-2 border-t border-slate-800 pt-3">
              <p className="text-xs font-medium text-slate-300">
                Tenant Admin Contact / Recovery Info
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  value={editAdminUsername}
                  onChange={(e) => setEditAdminUsername(e.target.value)}
                  placeholder="Login ID / Username"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white sm:col-span-2"
                />
                <input
                  type="email"
                  value={editAdminEmail}
                  onChange={(e) => setEditAdminEmail(e.target.value)}
                  placeholder="Admin Email"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                <input
                  type="tel"
                  value={editAdminMobile}
                  onChange={(e) => setEditAdminMobile(e.target.value)}
                  placeholder="Admin Mobile"
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingTenant(null)}
                className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={editSaving}
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
              >
                {editSaving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
