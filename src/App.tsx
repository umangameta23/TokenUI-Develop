import { useCallback, useEffect, useMemo, useState } from "react";
import { tokenFlowApi } from "./api/tokenFlowClient";
import { createTokenHubConnection } from "./realtime/tokenHub";
import { SuperAdminView } from "./features/super-admin/SuperAdminView";
import { TenantPortalView } from "./features/tenant-portal/TenantPortalView";
import { CustomerQrView } from "./features/customer-qr/CustomerQrView";
import { TvBoardView } from "./features/tv-board/TvBoardView";
import type {
  BusinessMode,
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
const SLUG_CACHE_KEY = "tokenflow_slug_map_v1";

function parseRoute() {
  const hash = window.location.hash.replace(/^#/, "");
  const qrMatch = hash.match(/^\/q\/([a-z0-9-]+)/i);
  if (qrMatch) {
    return {
      surface: "customer" as Surface,
      lockedCustomerQr: true,
      slug: qrMatch[1].toLowerCase(),
    };
  }
  if (hash === "/vendor")
    return {
      surface: "vendor" as Surface,
      lockedCustomerQr: false,
      slug: null,
    };
  if (hash === "/ops")
    return { surface: "ops" as Surface, lockedCustomerQr: false, slug: null };
  if (hash === "/tv")
    return { surface: "tv" as Surface, lockedCustomerQr: false, slug: null };
  return {
    surface: "customer" as Surface,
    lockedCustomerQr: false,
    slug: null,
  };
}

export function App() {
  const route = useMemo(() => parseRoute(), []);
  const [surface, setSurface] = useState<Surface>(route.surface);
  const [tenants, setTenants] = useState<TenantDto[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<string>("");
  const [locationQuery, setLocationQuery] = useState("411057");
  const [modeFilter, setModeFilter] = useState<"all" | BusinessMode>("all");
  const [catalog, setCatalog] = useState<CatalogItemDto[]>([]);
  const [tokens, setTokens] = useState<TokenDto[]>([]);
  const [activeToken, setActiveToken] = useState<TokenDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [includeInactiveInOps, setIncludeInactiveInOps] = useState(false);
  const [lastToken, setLastToken] = useState<TokenDto | null>(null);
  const [wrapUp, setWrapUp] = useState<DailyWrapUpDto | null>(null);

  const activeTenant = useMemo(
    () => tenants.find((t) => t.id === selectedTenantId) ?? tenants[0] ?? null,
    [tenants, selectedTenantId],
  );

  const loadTenants = useCallback(async () => {
    try {
      const rows = await tokenFlowApi.listTenants({
        postalCode: locationQuery.trim() || undefined,
        mode: modeFilter === "all" ? undefined : modeFilter,
        includeInactive: surface === "ops" ? includeInactiveInOps : false,
      });
      setTenants(rows);

      const slugMap: Record<string, string> = {};
      for (const row of rows) slugMap[row.slug.toLowerCase()] = row.id;
      localStorage.setItem(SLUG_CACHE_KEY, JSON.stringify(slugMap));

      if (route.slug) {
        const cached = JSON.parse(
          localStorage.getItem(SLUG_CACHE_KEY) || "{}",
        ) as Record<string, string>;
        const matched = rows.find((t) => t.slug.toLowerCase() === route.slug);
        if (matched) setSelectedTenantId(matched.id);
        else if (cached[route.slug]) setSelectedTenantId(cached[route.slug]);
      } else if (
        rows.length > 0 &&
        !rows.some((t) => t.id === selectedTenantId)
      ) {
        setSelectedTenantId(rows[0].id);
      }
    } catch (err) {
      setBanner(
        err instanceof Error ? err.message : "Unable to load tenants from API.",
      );
    }
  }, [
    locationQuery,
    modeFilter,
    surface,
    includeInactiveInOps,
    route.slug,
    selectedTenantId,
  ]);

  useEffect(() => {
    void loadTenants();
  }, [loadTenants]);

  const loadCatalog = useCallback(async () => {
    if (!activeTenant?.id) return;
    try {
      const items = await tokenFlowApi.getCatalog(activeTenant.id, true);
      setCatalog(items);
    } catch {
      setCatalog([]);
    }
  }, [activeTenant?.id]);

  useEffect(() => {
    if (!activeTenant?.id) return;
    let cancelled = false;

    (async () => {
      try {
        const [items, queueTokens] = await Promise.all([
          tokenFlowApi.getCatalog(activeTenant.id, true),
          activeTenant.defaultQueueId
            ? tokenFlowApi.listQueueTokens(activeTenant.defaultQueueId)
            : Promise.resolve([]),
        ]);
        if (cancelled) return;
        setCatalog(items);
        setTokens(queueTokens);
      } catch {
        if (!cancelled) {
          setCatalog([]);
          setTokens([]);
        }
      }
    })();

    const conn = createTokenHubConnection(
      activeTenant.id,
      (created) =>
        setTokens((prev) =>
          prev.some((x) => x.id === created.id) ? prev : [created, ...prev],
        ),
      (updated) => {
        setTokens((prev) =>
          prev.map((x) => (x.id === updated.id ? updated : x)),
        );
        setActiveToken((curr) => (curr?.id === updated.id ? updated : curr));
      },
    );

    return () => {
      cancelled = true;
      void conn.stop();
    };
  }, [activeTenant?.id, activeTenant?.defaultQueueId]);

  const handleEnrollTenant = async (req: EnrollTenantRequest) => {
    setBusy(true);
    try {
      const created = await tokenFlowApi.enrollTenant(req);
      await loadTenants();
      setSelectedTenantId(created.id);
      setBanner(`Onboarded ${created.name} • QR: #/q/${created.slug}`);
    } catch (err) {
      setBanner(
        err instanceof Error ? err.message : "Tenant enrollment failed.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUpdatePlan = async (tenantId: string, plan: SubscriptionPlan) => {
    try {
      await tokenFlowApi.updateTenantPlan(tenantId, plan);
      await loadTenants();
    } catch (err) {
      setBanner(err instanceof Error ? err.message : "Plan update failed.");
    }
  };

  const upsertToken = (token: TokenDto) => {
    setActiveToken(token);
    setTokens((prev) =>
      prev.some((x) => x.id === token.id)
        ? prev.map((x) => (x.id === token.id ? token : x))
        : [token, ...prev],
    );
  };

  const navigateSurface = (next: Surface) => {
    setSurface(next);
    if (next === "vendor") window.location.hash = "#/vendor";
    else if (next === "ops") window.location.hash = "#/ops";
    else if (next === "tv") window.location.hash = "#/tv";
    else if (activeTenant) window.location.hash = `#/q/${activeTenant.slug}`;
  };

  const handleCreateTokenFromQr = async (payload: {
    customerName: string;
    customerPhoneE164?: string;
    metadata: Record<string, string>;
    items: TokenItemInput[];
  }) => {
    if (!activeTenant) return;

    const queueId = activeTenant.defaultQueueId;
    if (!queueId) return;

    const created = await tokenFlowApi.createToken(queueId, {
      tenantId: activeTenant.id,
      queueId,
      customerName: payload.customerName,
      customerPhoneE164: payload.customerPhoneE164,
      metadata: payload.metadata,
      items: payload.items,
    });

    if (created) {
      setLastToken(created);
      const refreshed = await tokenFlowApi.listQueueTokens(queueId);
      setTokens(refreshed);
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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {!route.lockedCustomerQr && (
        <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-900/95 backdrop-blur">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div>
              <span className="font-black text-white">TokenFlow</span>
              {activeTenant && (
                <span className="ml-2 rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                  {activeTenant.name} • {activeTenant.mode} •{" "}
                  {activeTenant.plan}
                </span>
              )}
            </div>
            <nav className="flex flex-wrap gap-2">
              {(
                [
                  ["customer", "Customer QR"],
                  ["vendor", "Tenant Admin"],
                  ["ops", "Super Admin"],
                  ["tv", "TV Display"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => navigateSurface(key)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
                    surface === key
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>
          </div>
        </header>
      )}

      {banner && (
        <div className="mx-auto mt-4 max-w-7xl px-4">
          <div className="flex items-center justify-between rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-2.5 text-sm text-amber-200">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-bold"
            >
              Close
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6">
        {!activeTenant ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-300">
            Loading tenants from API or waiting for first tenant enrollment...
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
        ) : surface === "ops" ? (
          <SuperAdminView
            tenants={tenants}
            activeTenant={activeTenant}
            busy={busy}
            includeInactive={includeInactiveInOps}
            onToggleIncludeInactive={setIncludeInactiveInOps}
            onSelectTenant={setSelectedTenantId}
            onEnrollTenant={handleEnrollTenant}
            onUpdatePlan={handleUpdatePlan}
          />
        ) : (
          <TvBoardView tenantName={activeTenant.name} tokens={tokens} />
        )}
      </main>
    </div>
  );
}

export default App;
