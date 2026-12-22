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

interface ToastState {
  id: number;
  message: string;
  tone: "success" | "error";
}

function getInitialSurface(): Surface {
  const params = new URLSearchParams(window.location.search);
  const view = params.get("view");
  if (params.get("tenant") || params.get("t") || view === "customer") {
    return "customer";
  }
  if (view === "tv") return "tv";
  if (view === "ops" || view === "admin") return "ops";
  if (view === "vendor" || view === "portal") return "vendor";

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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [recentlyUpdatedTenantId, setRecentlyUpdatedTenantId] = useState<
    string | null
  >(null);

  const showToast = useCallback(
    (message: string, tone: "success" | "error" = "success") => {
      const id = Date.now();
      setToast({ id, message, tone });
      window.setTimeout(() => {
        setToast((curr) => (curr?.id === id ? null : curr));
      }, 3500);
    },
    [],
  );

  const highlightTenant = useCallback((tenantId: string) => {
    setRecentlyUpdatedTenantId(tenantId);
    window.setTimeout(() => {
      setRecentlyUpdatedTenantId((curr) => (curr === tenantId ? null : curr));
    }, 2500);
  }, []);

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

  const navigateSurface = useCallback(
    (next: Surface) => {
      if (isCustomerQrLocked && next !== "customer") return;
      setSurface(next);
      window.sessionStorage.setItem("tokenflow_surface", next);
    },
    [isCustomerQrLocked],
  );

  const handleSelectTenant = useCallback((tenantId: string | null) => {
    setSelectedTenantId(tenantId);
    setLastToken(null);
    setWrapUp(null);
  }, []);

  const loadTenantsForOps = useCallback(async () => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const list = await tokenFlowApi.listTenants({
        includeInactive: includeInactiveInOps,
      });
      setTenants(list);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to load tenants.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  }, [includeInactiveInOps, showToast]);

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
      setErrorMessage(null);
      try {
        const list = await tokenFlowApi.listTenants({
          includeInactive: false,
          lat: merged.lat,
          lng: merged.lng,
          postalCode: merged.postalCode,
        });
        setTenants(list);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to load tenants.";
        setErrorMessage(msg);
        showToast(msg, "error");
      } finally {
        setBusy(false);
      }
    },
    [
      customerLocation.lat,
      customerLocation.lng,
      customerLocation.postalCode,
      showToast,
    ],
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

    void Promise.all([
      tokenFlowApi.getCatalog(activeTenant.id, false),
      tokenFlowApi.getTokens(activeTenant.id),
    ])
      .then(([catalogItems, tenantTokens]) => {
        setCatalog(catalogItems);
        setTokens(tenantTokens);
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
    setErrorMessage(null);
    try {
      const updated = await tokenFlowApi.setTenantActive(tenantId, isActive);
      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenantId ? { ...t, ...updated, isActive } : t,
        ),
      );
      highlightTenant(tenantId);
      showToast(
        `Store status updated to ${isActive ? "Open" : "Closed"}.`,
        "success",
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update store status.";
      setErrorMessage(msg);
      showToast(msg, "error");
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
    setErrorMessage(null);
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
      const refreshed = await tokenFlowApi.getTokens(activeTenant.id);
      setTokens(refreshed);
      showToast(
        `Token ${created.tokenCode ?? "created"} generated.`,
        "success",
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to create token.";
      setErrorMessage(msg);
      showToast(msg, "error");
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
    setErrorMessage(null);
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
      showToast(`Token marked as ${status}.`, "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update token status.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleAddCatalogItem = async (payload: {
    name: string;
    category?: string;
    unitPriceMinor: number;
    skuCode?: string;
  }) => {
    if (!activeTenant) return;

    setBusy(true);
    setErrorMessage(null);
    try {
      const created = await tokenFlowApi.addCatalogItem(activeTenant.id, {
        name: payload.name,
        category: payload.category,
        unitPriceMinor: payload.unitPriceMinor,
        skuCode: payload.skuCode,
        isActive: true,
        sortOrder: catalog.length + 1,
      });
      setCatalog((prev) => [...prev, created]);
      showToast(`Added "${created.name}" to catalog.`, "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to add catalog item.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleEnrollTenant = async (payload: EnrollTenantRequest) => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const created = await tokenFlowApi.enrollTenant(payload);
      setTenants((prev) => [created, ...prev]);
      handleSelectTenant(created.id);
      highlightTenant(created.id);
      showToast(`Onboarded "${created.name}".`, "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to enroll tenant.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePlan = async (tenantId: string, plan: SubscriptionPlan) => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const updated = await tokenFlowApi.updatePlan(tenantId, plan);
      setTenants((prev) =>
        prev.map((t) => (t.id === tenantId ? { ...t, ...updated, plan } : t)),
      );
      highlightTenant(tenantId);
      showToast(`Plan updated to ${plan}.`, "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update plan.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleRunWrapUp = async () => {
    if (!activeTenant) return;

    setBusy(true);
    setErrorMessage(null);
    try {
      const serviceDate = new Date().toISOString().slice(0, 10);
      const summary = await tokenFlowApi.upsertWrapUp(activeTenant.id, {
        serviceDate,
      });
      setWrapUp(summary);
      showToast(`Daily wrap-up saved for ${serviceDate}.`, "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to run daily wrap-up.";
      setErrorMessage(msg);
      showToast(msg, "error");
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
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/80 px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold text-emerald-400">TokenFlow</h1>
          <p className="text-xs text-slate-400">
            {activeTenant && (selectedTenantId || surface !== "customer")
              ? `${activeTenant.name} · ${activeTenant.mode}`
              : "Zero-login queue & order flow"}
          </p>
        </div>

        {!isCustomerQrLocked && (
          <nav className="flex flex-wrap gap-2">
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
            <button
              type="button"
              onClick={() => navigateSurface("ops")}
              className={`rounded-lg px-3 py-1.5 text-sm ${
                surface === "ops"
                  ? "bg-amber-500 font-medium text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              Super Admin
            </button>
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-6xl space-y-4 p-6">
        {errorMessage && (
          <div className="flex items-center justify-between rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-2.5 text-sm text-rose-200">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs underline"
            >
              Dismiss
            </button>
          </div>
        )}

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
            recentlyUpdatedTenantId={recentlyUpdatedTenantId}
            onToggleIncludeInactive={setIncludeInactiveInOps}
            onSelectTenant={handleSelectTenant}
            onEnrollTenant={handleEnrollTenant}
            onUpdatePlan={handleUpdatePlan}
            onToggleTenantActive={handleToggleTenantActive}
          />
        ) : surface === "customer" && !selectedTenantId ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">
                Available Nearby ({tenants.length})
              </h2>
              {customerLocation.lat != null && customerLocation.lng != null && (
                <span className="text-xs text-emerald-300">
                  Using GPS ({customerLocation.lat.toFixed(3)},{" "}
                  {customerLocation.lng.toFixed(3)})
                </span>
              )}
            </div>

            {tenants.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-300">
                No open shops or clinics found for this location right now.
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {tenants.map((t) => {
                  const isOrder =
                    String(t.mode ?? "").toLowerCase() === "order_queue" ||
                    String(t.mode ?? "").toLowerCase() === "orderqueue";
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => handleSelectTenant(t.id)}
                      className="flex flex-col items-start gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-5 text-left transition-colors hover:border-emerald-500/60 hover:bg-slate-900/90"
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-semibold text-white">
                          {t.name}
                        </span>
                        <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                          Open
                        </span>
                      </div>
                      <p className="text-xs text-slate-400">
                        {[t.city, t.postalCode].filter(Boolean).join(" · ") ||
                          t.slug}
                      </p>
                      <span className="mt-1 rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-300">
                        {isOrder ? "Order Queue" : "Token Queue"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        ) : !activeTenant ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-300">
            No active tenants available right now. Open Super Admin to onboard
            or activate a tenant.
          </div>
        ) : surface === "customer" ? (
          <div className="space-y-3">
            {!isCustomerQrLocked && (
              <button
                type="button"
                onClick={() => handleSelectTenant(null)}
                className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
              >
                ← Back to nearby shops
              </button>
            )}
            <CustomerQrView
              tenant={activeTenant}
              catalog={catalog}
              busy={busy}
              lastToken={lastToken}
              onCreateToken={handleCreateTokenFromQr}
            />
          </div>
        ) : surface === "vendor" ? (
          <TenantPortalView
            tenant={activeTenant}
            tokens={tokens}
            catalog={catalog}
            wrapUp={wrapUp}
            busy={busy}
            onUpdateStatus={handleUpdateTokenStatus}
            onRunWrapUp={handleRunWrapUp}
            onAddCatalogItem={handleAddCatalogItem}
            onToggleOpenStatus={(isActive) =>
              handleToggleTenantActive(activeTenant.id, isActive)
            }
          />
        ) : (
          <TvBoardView tenantName={activeTenant.name} tokens={tokens} />
        )}
      </main>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed right-5 bottom-5 z-50 rounded-xl border px-4 py-3 text-sm font-medium shadow-xl transition-all ${
            toast.tone === "success"
              ? "border-emerald-500/50 bg-emerald-950/95 text-emerald-200"
              : "border-rose-500/50 bg-rose-950/95 text-rose-200"
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
