import { useCallback, useEffect, useMemo, useState } from "react";
import { tokenFlowApi } from "./api/tokenFlowClient";
import { CustomerQrView } from "./features/customer-qr/CustomerQrView";
import { SuperAdminView } from "./features/super-admin/SuperAdminView";
import { TenantPortalView } from "./features/tenant-portal/TenantPortalView";
import { TvBoardView } from "./features/tv-board/TvBoardView";
import type {
  CatalogItemDto,
  DailyWrapUpDto,
  EnrollTenantRequest,
  SubscriptionPlan,
  TenantDto,
  TokenDto,
  TokenItemInput,
  TokenStatus,
} from "./types/api";

type Surface = "customer" | "vendor" | "ops" | "tv";

interface CustomerLocationFilter {
  lat?: number;
  lng?: number;
  postalCode?: string;
}

function getInitialSurface(): Surface {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view");
  if (params.get("tenant") || params.get("t") || view === "customer") {
    return "customer";
  }
  if (view === "tv") return "tv";

  const saved = window.sessionStorage.getItem(
    "tokenflow_surface",
  ) as Surface | null;
  if (saved === "ops" || saved === "vendor" || saved === "tv") {
    return saved;
  }
  return "customer";
}

function getInitialCustomerLocation(): CustomerLocationFilter {
  const params = new URLSearchParams(window.location.search);
  const latRaw = params.get("lat");
  const lngRaw = params.get("lng");
  const postalCode = params.get("postalCode")?.trim() || undefined;

  const lat =
    latRaw !== null && latRaw !== "" && !Number.isNaN(Number(latRaw))
      ? Number(latRaw)
      : undefined;
  const lng =
    lngRaw !== null && lngRaw !== "" && !Number.isNaN(Number(lngRaw))
      ? Number(lngRaw)
      : undefined;

  return { lat, lng, postalCode };
}

export function App() {
  const [isCustomerQrLocked] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    return Boolean(
      params.get("tenant") ||
      params.get("t") ||
      params.get("view") === "customer",
    );
  });

  const [surface, setSurface] = useState<Surface>(getInitialSurface);
  const [tenants, setTenants] = useState<TenantDto[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<string | null>(
    () => {
      const params = new URLSearchParams(window.location.search);
      return params.get("tenant") ?? params.get("t");
    },
  );

  const [includeInactiveInOps, setIncludeInactiveInOps] = useState(true);
  const [customerLocation, setCustomerLocation] =
    useState<CustomerLocationFilter>(getInitialCustomerLocation);

  const [catalog, setCatalog] = useState<CatalogItemDto[]>([]);
  const [tokens, setTokens] = useState<TokenDto[]>([]);
  const [lastToken, setLastToken] = useState<TokenDto | null>(null);
  const [wrapUp, setWrapUp] = useState<DailyWrapUpDto | null>(null);
  const [busy, setBusy] = useState(false);

  const activeTenant = useMemo(() => {
    if (!tenants.length) return null;

    if (selectedTenantId) {
      const matched = tenants.find(
        (t) => t.id === selectedTenantId || t.slug === selectedTenantId,
      );
      if (matched) return matched;
    }

    return tenants.find((t) => t.isActive) ?? tenants[0];
  }, [tenants, selectedTenantId]);

  const navigateSurface = (next: Surface) => {
    if (isCustomerQrLocked && next !== "customer") return;
    setSurface(next);
    window.sessionStorage.setItem("tokenflow_surface", next);
  };

  // 1. Ops loader: fetches active + inactive tenants when includeInactiveInOps is true
  const loadTenantsForOps = useCallback(async () => {
    setBusy(true);
    try {
      const list = await tokenFlowApi.listTenants({
        includeInactive: includeInactiveInOps,
      });
      setTenants(list);
    } finally {
      setBusy(false);
    }
  }, [includeInactiveInOps]);

  // 2. Customer loader: fetches active tenants only, optionally filtered by lat/lng/postalCode
  const loadTenantsForCustomer = useCallback(
    async (overrides?: CustomerLocationFilter) => {
      const merged: CustomerLocationFilter = {
        lat:
          overrides?.lat !== undefined ? overrides.lat : customerLocation.lat,
        lng:
          overrides?.lng !== undefined ? overrides.lng : customerLocation.lng,
        postalCode:
          overrides?.postalCode !== undefined
            ? overrides.postalCode
            : customerLocation.postalCode,
      };

      setBusy(true);
      try {
        const list = await tokenFlowApi.listTenants({
          includeInactive: false,
          lat: merged.lat,
          lng: merged.lng,
          postalCode: merged.postalCode,
        });
        setTenants(list);
      } finally {
        setBusy(false);
      }
    },
    [customerLocation.lat, customerLocation.lng, customerLocation.postalCode],
  );

  useEffect(() => {
    if (surface === "ops") {
      void loadTenantsForOps();
    } else {
      void loadTenantsForCustomer();
    }
  }, [surface, loadTenantsForOps, loadTenantsForCustomer]);

  useEffect(() => {
    if (!activeTenant) {
      setCatalog([]);
      setTokens([]);
      return;
    }

    const queueId = activeTenant.defaultQueueId ?? activeTenant.id;
    void Promise.all([
      tokenFlowApi.getCatalog(activeTenant.id, true),
      tokenFlowApi.listQueueTokens(queueId),
    ])
      .then(([catalogItems, queueTokens]) => {
        setCatalog(catalogItems);
        setTokens(queueTokens);
      })
      .catch(() => {
        // Keep existing UI state on transient fetch failures
      });
  }, [activeTenant]);

  const handleToggleTenantActive = async (
    tenantId: string,
    isActive: boolean,
  ) => {
    setBusy(true);
    try {
      const updated = await tokenFlowApi.setTenantActive(tenantId, isActive);
      setTenants((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t)),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTokenFromQr = async (payload: {
    customerName: string;
    customerPhoneE164?: string;
    metadata: Record<string, string>;
    items: TokenItemInput[];
  }) => {
    if (!activeTenant || !activeTenant.isActive) return;

    const queueId = activeTenant.defaultQueueId ?? activeTenant.id;
    setBusy(true);
    try {
      const created = await tokenFlowApi.createToken(queueId, {
        tenantId: activeTenant.id,
        queueId,
        customerName: payload.customerName,
        customerPhoneE164: payload.customerPhoneE164,
        metadata: payload.metadata,
        items: payload.items,
      });

      setLastToken(created);
      const refreshed = await tokenFlowApi.listQueueTokens(queueId);
      setTokens(refreshed);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTokenStatus = async (
    tokenId: string,
    status: TokenStatus,
  ) => {
    if (!activeTenant) return;

    setBusy(true);
    try {
      const updated = await tokenFlowApi.updateTokenStatus(
        activeTenant.id,
        tokenId,
        { status },
      );
      setTokens((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      if (lastToken?.id === updated.id) {
        setLastToken(updated);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleEnrollTenant = async (payload: EnrollTenantRequest) => {
    setBusy(true);
    try {
      const created = await tokenFlowApi.enrollTenant(payload);
      setTenants((prev) => [created, ...prev]);
      setSelectedTenantId(created.id);
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePlan = async (tenantId: string, plan: SubscriptionPlan) => {
    setBusy(true);
    try {
      const updated = await tokenFlowApi.updatePlan(tenantId, plan);
      setTenants((prev) =>
        prev.map((t) => (t.id === updated.id ? updated : t)),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRunWrapUp = async () => {
    if (!activeTenant) return;

    setBusy(true);
    try {
      const serviceDate = new Date().toISOString().slice(0, 10);
      const summary = await tokenFlowApi.upsertWrapUp(activeTenant.id, {
        serviceDate,
      });
      setWrapUp(summary);
    } finally {
      setBusy(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setCustomerLocation((prev) => ({ ...prev, ...next }));
        void loadTenantsForCustomer(next);
      },
      () => {
        // Ignore denied permission; postal code or default list remains active
      },
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex items-center justify-between border-b border-slate-800 bg-slate-900/80 px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold text-emerald-400">TokenFlow</h1>
          <p className="text-xs text-slate-400">
            {activeTenant
              ? `${activeTenant.name} · ${activeTenant.mode}`
              : "Zero-login queue & order flow"}
          </p>
        </div>

        {!isCustomerQrLocked && (
          <nav className="flex gap-2">
            <button
              type="button"
              onClick={() => navigateSurface("customer")}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                surface === "customer"
                  ? "bg-emerald-500 font-medium text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              Customer QR
            </button>
            <button
              type="button"
              onClick={() => navigateSurface("vendor")}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                surface === "vendor"
                  ? "bg-sky-500 font-medium text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              Tenant Portal
            </button>
            <button
              type="button"
              onClick={() => navigateSurface("tv")}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                surface === "tv"
                  ? "bg-indigo-500 font-medium text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              TV Board
            </button>
            {surface === "ops" && (
              <button
                type="button"
                onClick={() => navigateSurface("ops")}
                className="rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-slate-950"
              >
                Super Admin
              </button>
            )}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-6xl space-y-4 p-6">
        {surface === "customer" && !selectedTenantId && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <input
              type="text"
              value={customerLocation.postalCode ?? ""}
              onChange={(e) =>
                setCustomerLocation((prev) => ({
                  ...prev,
                  postalCode: e.target.value,
                }))
              }
              placeholder="Postal / PIN code (optional)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
            />
            <button
              type="button"
              onClick={() => void loadTenantsForCustomer()}
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm text-slate-200 hover:bg-slate-700"
            >
              Apply PIN
            </button>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-sm text-emerald-300 hover:bg-emerald-500/30"
            >
              Use nearby GPS
            </button>
          </div>
        )}

        {surface === "ops" ? (
          <SuperAdminView
            tenants={tenants}
            activeTenant={activeTenant}
            busy={busy}
            includeInactive={includeInactiveInOps}
            onToggleIncludeInactive={setIncludeInactiveInOps}
            onSelectTenant={setSelectedTenantId}
            onEnrollTenant={handleEnrollTenant}
            onUpdatePlan={handleUpdatePlan}
            onToggleTenantActive={handleToggleTenantActive}
          />
        ) : !activeTenant ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-300">
            No active tenants available right now. Open Super Admin to onboard
            or activate a tenant.
          </div>
        ) : surface === "customer" ? (
          <CustomerQrView
            tenant={activeTenant}
            catalog={catalog}
            busy={busy}
            lastToken={lastToken}
            onCreateToken={handleCreateTokenFromQr}
          />
        ) : surface === "vendor" ? (
          <TenantPortalView
            tenant={activeTenant}
            tokens={tokens}
            wrapUp={wrapUp}
            busy={busy}
            onUpdateStatus={handleUpdateTokenStatus}
            onRunWrapUp={handleRunWrapUp}
          />
        ) : (
          <TvBoardView tenantName={activeTenant.name} tokens={tokens} />
        )}
      </main>
    </div>
  );
}
