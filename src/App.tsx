import { useCallback, useEffect, useMemo, useState } from "react";
import { tokenFlowApi } from "./api/tokenFlowClient";
import { PortalLoginModal } from "./components/PortalLoginModal";
import { CustomerQrView } from "./features/customer-qr/CustomerQrView";
import { SuperAdminView } from "./features/super-admin/SuperAdminView";
import { TenantPortalView } from "./features/tenant-portal/TenantPortalView";
import { TvBoardView } from "./features/tv-board/TvBoardView";
import { normalizeTokenPayload, useTokenHub } from "./hooks/useTokenHub";
import { formatPortalRole } from "./utils/roleLabels";
import type {
  AuthSession,
  CatalogItemDto,
  DailyWrapUpDto,
  EnrollTenantRequest,
  PaymentMethod,
  SubscriptionPlan,
  TenantDto,
  TokenDto,
  TokenItemInput,
  TokenStatus,
} from "./types/api";

type Surface = "customer" | "vendor" | "ops" | "tv";

const AUTH_STORAGE_KEY = "tokenflow_auth_session";
const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(
    /\/+$/,
    "",
  ) || "http://localhost:5009";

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

function getLocalServiceDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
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

function loadSavedAuthSession(): AuthSession | null {
  try {
    const raw = window.sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession & { UserId?: string | null };
    if (
      !parsed.expiresAt ||
      new Date(parsed.expiresAt).getTime() <= Date.now()
    ) {
      window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    return {
      ...parsed,
      userId: parsed.userId ?? parsed.UserId ?? null,
    };
  } catch {
    return null;
  }
}

function normalizeTokenUpdate(
  raw: Record<string, unknown>,
  existing?: TokenDto,
): TokenDto {
  const patch = normalizeTokenPayload(raw);
  const id = patch.id || existing?.id || "";
  const isPaid =
    patch.isPaid !== undefined ? patch.isPaid : (existing?.isPaid ?? false);
  const isValidated =
    patch.isValidated !== undefined
      ? patch.isValidated
      : (existing?.isValidated ?? false);

  return {
    ...(existing as TokenDto),
    ...patch,
    id,
    tenantId: patch.tenantId ?? existing?.tenantId ?? "",
    queueId: patch.queueId ?? existing?.queueId ?? "",
    tokenCode: patch.tokenCode ?? existing?.tokenCode ?? "",
    status: patch.status || existing?.status || "WAITING",
    isPaid,
    paymentStatus:
      patch.paymentStatus ??
      existing?.paymentStatus ??
      (isPaid ? "PAID" : "PENDING"),
    isValidated,
    verificationStatus:
      patch.verificationStatus ??
      existing?.verificationStatus ??
      (isValidated ? "VERIFIED" : "PENDING"),
    validatedAt:
      patch.validatedAt !== undefined
        ? patch.validatedAt
        : (existing?.validatedAt ?? null),
    paymentMethod: (patch.paymentMethod !== undefined
      ? patch.paymentMethod
      : (existing?.paymentMethod ?? null)) as TokenDto["paymentMethod"],
    counterId:
      patch.counterId !== undefined
        ? patch.counterId
        : (existing?.counterId ?? null),
    assignedUserId:
      patch.assignedUserId !== undefined
        ? patch.assignedUserId
        : (existing?.assignedUserId ?? null),
    assignedByUserId:
      patch.assignedByUserId !== undefined
        ? patch.assignedByUserId
        : (existing?.assignedByUserId ?? null),
    assignedByName:
      patch.assignedByName !== undefined
        ? patch.assignedByName
        : (existing?.assignedByName ?? null),
    assignedAt:
      patch.assignedAt !== undefined
        ? patch.assignedAt
        : (existing?.assignedAt ?? null),
    totalMinor:
      patch.totalMinor !== undefined
        ? patch.totalMinor
        : (existing?.totalMinor ?? 0),
    serviceDate: patch.serviceDate || existing?.serviceDate || "",
    customerName: existing?.customerName ?? "",
    createdAt: existing?.createdAt ?? new Date().toISOString(),
  };
}

function normalizeTenant(raw: TenantDto & Record<string, unknown>): TenantDto {
  const isActiveRaw = raw.isActive ?? raw.IsActive;
  const isOpenRaw = raw.isOpen ?? raw.IsOpen ?? raw.is_open;
  const latRaw = raw.latitude ?? raw.Latitude ?? raw.lat ?? raw.Lat;
  const lngRaw = raw.longitude ?? raw.Longitude ?? raw.lng ?? raw.Lng;

  return {
    ...raw,
    id: String(raw.id ?? raw.Id ?? ""),
    name: String(raw.name ?? raw.Name ?? ""),
    slug: String(raw.slug ?? raw.Slug ?? ""),
    city: (raw.city ?? raw.City ?? null) as string | null,
    postalCode: (raw.postalCode ?? raw.PostalCode ?? null) as string | null,
    latitude: latRaw !== undefined && latRaw !== null ? Number(latRaw) : null,
    longitude: lngRaw !== undefined && lngRaw !== null ? Number(lngRaw) : null,
    isActive: isActiveRaw === undefined ? true : Boolean(isActiveRaw),
    isOpen: isOpenRaw === undefined ? true : Boolean(isOpenRaw),
  };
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

  const [authSession, setAuthSession] = useState<AuthSession | null>(
    loadSavedAuthSession,
  );
  const [pendingLoginSurface, setPendingLoginSurface] = useState<
    "vendor" | "ops" | null
  >(null);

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
  const [customerTokens, setCustomerTokens] = useState<TokenDto[]>([]);
  const [wrapUp, setWrapUp] = useState<DailyWrapUpDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [recentlyUpdatedTenantId, setRecentlyUpdatedTenantId] = useState<
    string | null
  >(null);

  const activeNavTab: Surface = pendingLoginSurface ?? surface;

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

    if (surface === "vendor" || surface === "ops") {
      return tenants[0];
    }

    return tenants.find((t) => t.isActive) ?? tenants[0];
  }, [tenants, selectedTenantId, surface]);

  const useScopedTokens =
    Boolean(authSession) &&
    authSession?.role !== "SUPER_ADMIN" &&
    authSession?.role !== "TENANT_ADMIN";

  const refreshActiveTenantTokens = useCallback(async () => {
    if (!activeTenant) return;

    const storageKey = `tokenflow_customer_tokens_${activeTenant.id}`;
    const savedRaw = window.localStorage.getItem(storageKey);
    let savedIds = new Set<string>();
    if (savedRaw) {
      try {
        const savedList = JSON.parse(savedRaw) as TokenDto[];
        savedIds = new Set(savedList.map((t) => t.id));
      } catch {
        savedIds = new Set<string>();
      }
    }

    try {
      const [tenantTokens, customerFeed] = await Promise.all([
        tokenFlowApi.getTokens(activeTenant.id, useScopedTokens),
        useScopedTokens
          ? tokenFlowApi.getTokens(activeTenant.id, false)
          : Promise.resolve<TokenDto[]>([]),
      ]);

      setTokens(tenantTokens);

      const sourceForCustomer = useScopedTokens ? customerFeed : tenantTokens;
      const liveCustomerTokens = sourceForCustomer.filter(
        (t) => savedIds.has(t.id) && t.status !== "CANCELLED",
      );
      setCustomerTokens(liveCustomerTokens);
      setLastToken(liveCustomerTokens[0] ?? null);
      window.localStorage.setItem(
        storageKey,
        JSON.stringify(liveCustomerTokens),
      );
    } catch {
      // Keep current list on transient failures
    }
  }, [activeTenant, useScopedTokens]);

  const refreshCatalog = useCallback(async (tenantId: string) => {
    const items = await tokenFlowApi.getCatalog(tenantId, false);
    setCatalog(items);
  }, []);

  const syncCustomerTokens = useCallback(
    (tenantId: string, updater: (prev: TokenDto[]) => TokenDto[]) => {
      setCustomerTokens((prev) => {
        const next = updater(prev).filter((t) => t.status !== "CANCELLED");
        window.localStorage.setItem(
          `tokenflow_customer_tokens_${tenantId}`,
          JSON.stringify(next),
        );
        setLastToken(next[0] ?? null);
        return next;
      });
    },
    [],
  );

  const handleHubTokenUpdated = useCallback(
    (patch: Partial<TokenDto> & { id: string }) => {
      if (!patch.id) return;

      setTokens((prev) =>
        prev.map((t) =>
          t.id === patch.id
            ? normalizeTokenUpdate(patch as Record<string, unknown>, t)
            : t,
        ),
      );

      if (activeTenant) {
        syncCustomerTokens(activeTenant.id, (prev) =>
          prev.map((t) =>
            t.id === patch.id
              ? normalizeTokenUpdate(patch as Record<string, unknown>, t)
              : t,
          ),
        );
      }
    },
    [activeTenant, syncCustomerTokens],
  );

  useTokenHub({
    tenantId: activeTenant?.id,
    onRefresh: () => {
      void refreshActiveTenantTokens();
    },
    onTokenUpdated: handleHubTokenUpdated,
    pollIntervalMs: 8000,
  });

  const hasAccessToSurface = useCallback(
    (target: Surface, session: AuthSession | null) => {
      if (target === "customer" || target === "tv") return true;
      if (!session) return false;
      if (target === "ops") return session.role === "SUPER_ADMIN";
      if (target === "vendor") {
        return (
          session.role === "SUPER_ADMIN" ||
          session.role === "TENANT_ADMIN" ||
          session.role === "FRONT_DESK" ||
          session.role === "COUNTER_OPERATOR" ||
          session.role === "FULFILLMENT"
        );
      }
      return false;
    },
    [],
  );

  const navigateSurface = useCallback(
    (next: Surface) => {
      if (isCustomerQrLocked && next !== "customer") return;
      if (!hasAccessToSurface(next, authSession)) {
        setPendingLoginSurface(next === "ops" ? "ops" : "vendor");
        return;
      }
      setPendingLoginSurface(null);
      setSurface(next);
      window.sessionStorage.setItem("tokenflow_surface", next);
    },
    [authSession, hasAccessToSurface, isCustomerQrLocked],
  );

  const handleAuthenticated = useCallback(
    (session: AuthSession & { UserId?: string | null }) => {
      const normalizedSession: AuthSession = {
        ...session,
        userId: session.userId ?? session.UserId ?? null,
      };
      setAuthSession(normalizedSession);
      window.sessionStorage.setItem(
        AUTH_STORAGE_KEY,
        JSON.stringify(normalizedSession),
      );

      if (normalizedSession.tenantId) {
        setSelectedTenantId(normalizedSession.tenantId);
      }

      const target: Surface =
        pendingLoginSurface ??
        (normalizedSession.role === "SUPER_ADMIN" ? "ops" : "vendor");
      setPendingLoginSurface(null);
      setSurface(target);
      window.sessionStorage.setItem("tokenflow_surface", target);
      showToast(
        `Signed in as ${formatPortalRole(normalizedSession.role, activeTenant?.mode)}.`,
        "success",
      );
    },
    [activeTenant?.mode, pendingLoginSurface, showToast],
  );

  const handleLogout = useCallback(() => {
    setAuthSession(null);
    setPendingLoginSurface(null);
    window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
    if (surface === "ops" || surface === "vendor") {
      setSurface("customer");
      window.sessionStorage.setItem("tokenflow_surface", "customer");
    }
    showToast("Signed out.", "success");
  }, [surface, showToast]);

  const handleSelectTenant = useCallback((tenantId: string | null) => {
    setSelectedTenantId(tenantId);
    setLastToken(null);
    setCustomerTokens([]);
    setWrapUp(null);
  }, []);

  const handleClearLastToken = useCallback(() => {
    if (activeTenant) {
      window.localStorage.removeItem(
        `tokenflow_customer_tokens_${activeTenant.id}`,
      );
    }
    setLastToken(null);
    setCustomerTokens([]);
  }, [activeTenant]);

  const loadTenantsForOps = useCallback(async () => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const list = await tokenFlowApi.listTenants({
        includeInactive: includeInactiveInOps,
      });
      setTenants(
        list.map((t) =>
          normalizeTenant(t as TenantDto & Record<string, unknown>),
        ),
      );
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
          includeInactive: surface === "vendor",
          lat: merged.lat,
          lng: merged.lng,
          postalCode: merged.postalCode,
        });
        setTenants(
          list.map((t) =>
            normalizeTenant(t as TenantDto & Record<string, unknown>),
          ),
        );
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
      surface,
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
      setWrapUp(null);
      setLastToken(null);
      setCustomerTokens([]);
      return;
    }

    const localDate = getLocalServiceDate();
    const savedWrap = window.localStorage.getItem(
      `tokenflow_wrapup_${activeTenant.id}_${localDate}`,
    );
    if (savedWrap) {
      try {
        setWrapUp(JSON.parse(savedWrap) as DailyWrapUpDto);
      } catch {
        setWrapUp(null);
      }
    } else {
      setWrapUp(null);
    }

    const storageKey = `tokenflow_customer_tokens_${activeTenant.id}`;
    const savedRaw = window.localStorage.getItem(storageKey);
    let savedList: TokenDto[] = [];
    if (savedRaw) {
      try {
        savedList = JSON.parse(savedRaw) as TokenDto[];
        const openSaved = savedList.filter((t) => t.status !== "CANCELLED");
        setCustomerTokens(openSaved);
        setLastToken(openSaved[0] ?? null);
      } catch {
        setCustomerTokens([]);
        setLastToken(null);
      }
    } else {
      setCustomerTokens([]);
      setLastToken(null);
    }

    void Promise.all([
      tokenFlowApi.getCatalog(activeTenant.id, false),
      tokenFlowApi.getTokens(activeTenant.id, useScopedTokens),
      useScopedTokens
        ? tokenFlowApi.getTokens(activeTenant.id, false)
        : Promise.resolve<TokenDto[]>([]),
    ])
      .then(([catalogItems, tenantTokens, customerFeed]) => {
        setCatalog(catalogItems);
        setTokens(tenantTokens);

        const savedIds = new Set(savedList.map((t) => t.id));
        const sourceForCustomer = useScopedTokens ? customerFeed : tenantTokens;
        const liveCustomerTokens = sourceForCustomer.filter(
          (t) => savedIds.has(t.id) && t.status !== "CANCELLED",
        );
        setCustomerTokens(liveCustomerTokens);
        setLastToken(liveCustomerTokens[0] ?? null);
        window.localStorage.setItem(
          storageKey,
          JSON.stringify(liveCustomerTokens),
        );
      })
      .catch(() => {
        // Keep existing UI state on transient fetch failures
      });
  }, [activeTenant, useScopedTokens, authSession?.role, authSession?.tenantId]);

  const handleToggleTenantActive = async (
    tenantId: string,
    isActive: boolean,
  ) => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const updated = await tokenFlowApi.setTenantActive(tenantId, isActive);
      const normalized = normalizeTenant(
        updated as TenantDto & Record<string, unknown>,
      );
      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenantId ? { ...t, ...normalized, isActive } : t,
        ),
      );
      highlightTenant(tenantId);
      showToast(
        `Tenant account ${isActive ? "activated" : "deactivated"}.`,
        "success",
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update tenant status.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTenantOpen = async (tenantId: string, isOpen: boolean) => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const updated = await tokenFlowApi.setTenantOpen(tenantId, isOpen);
      const normalized = normalizeTenant(
        updated as TenantDto & Record<string, unknown>,
      );
      setTenants((prev) =>
        prev.map((t) =>
          t.id === tenantId ? { ...t, ...normalized, isOpen } : t,
        ),
      );
      highlightTenant(tenantId);
      showToast(
        `Store marked as ${isOpen ? "Open" : "Closed"} for the day.`,
        "success",
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update open status.";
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
    if (
      !activeTenant ||
      !activeTenant.isActive ||
      activeTenant.isOpen === false
    ) {
      return;
    }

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

      syncCustomerTokens(activeTenant.id, (prev) => [
        created,
        ...prev.filter((t) => t.id !== created.id),
      ]);
      const refreshed = await tokenFlowApi.getTokens(
        activeTenant.id,
        useScopedTokens,
      );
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
    counterId?: string | null,
  ) => {
    if (!activeTenant) return;

    setBusy(true);
    setErrorMessage(null);
    try {
      const updated = await tokenFlowApi.updateTokenStatus(
        activeTenant.id,
        tokenId,
        { status, counterId: counterId ?? null },
      );
      setTokens((prev) =>
        prev.map((t) =>
          t.id === updated.id
            ? normalizeTokenUpdate(
                updated as unknown as Record<string, unknown>,
                t,
              )
            : t,
        ),
      );
      syncCustomerTokens(activeTenant.id, (prev) =>
        prev.map((t) =>
          t.id === updated.id
            ? normalizeTokenUpdate(
                updated as unknown as Record<string, unknown>,
                t,
              )
            : t,
        ),
      );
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

  const handleTogglePayment = async (tokenId: string, isPaid: boolean) => {
    if (!activeTenant) return;

    setBusy(true);
    setErrorMessage(null);
    try {
      const updated = await tokenFlowApi.setTokenPayment(
        activeTenant.id,
        tokenId,
        isPaid,
      );
      setTokens((prev) =>
        prev.map((t) =>
          t.id === updated.id
            ? normalizeTokenUpdate(
                updated as unknown as Record<string, unknown>,
                t,
              )
            : t,
        ),
      );
      syncCustomerTokens(activeTenant.id, (prev) =>
        prev.map((t) =>
          t.id === updated.id
            ? normalizeTokenUpdate(
                updated as unknown as Record<string, unknown>,
                t,
              )
            : t,
        ),
      );
      showToast(
        isPaid ? "Payment marked as PAID." : "Payment marked as UNPAID.",
        "success",
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update payment status.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleValidateToken = async (
    tokenId: string,
    payload: {
      isValidated: boolean;
      markPaid?: boolean;
      paymentMethod?: PaymentMethod;
      counterId?: string | null;
      assignedUserId?: string | null;
    },
  ) => {
    if (!activeTenant) return;

    setBusy(true);
    setErrorMessage(null);
    try {
      const res = await tokenFlowApi.validateToken(activeTenant.id, tokenId, {
        isValidated: payload.isValidated,
        markPaid: payload.markPaid,
        paymentMethod: payload.paymentMethod,
        counterId: payload.counterId ?? null,
        assignedUserId: payload.assignedUserId ?? null,
      });

      setTokens((prev) => {
        const existing = prev.find((t) => t.id === tokenId);
        const merged = normalizeTokenUpdate(
          res as unknown as Record<string, unknown>,
          existing,
        );
        return prev.map((t) => (t.id === merged.id ? merged : t));
      });

      syncCustomerTokens(activeTenant.id, (prev) =>
        prev.map((t) =>
          t.id === tokenId
            ? normalizeTokenUpdate(res as unknown as Record<string, unknown>, t)
            : t,
        ),
      );

      const code = res.tokenCode ?? "Token";
      showToast(
        `${code} verified${
          payload.markPaid
            ? ` & paid (${payload.paymentMethod ?? "OFFLINE"})`
            : ""
        }.`,
        "success",
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to validate token.";
      setErrorMessage(msg);
      showToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleResetTokens = async () => {
    if (!activeTenant) return;

    setBusy(true);
    setErrorMessage(null);
    try {
      const serviceDate = getLocalServiceDate();
      await tokenFlowApi.resetTokenSequence(activeTenant.id, serviceDate);
      const refreshed = await tokenFlowApi.getTokens(
        activeTenant.id,
        useScopedTokens,
      );
      setTokens(refreshed);
      handleClearLastToken();
      showToast("Token sequence reset to 001.", "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to reset token sequence.";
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

  const handleUpdateCatalogItem = async (
    itemId: string,
    payload: {
      name: string;
      category?: string;
      unitPriceMinor: number;
      isActive?: boolean;
    },
  ) => {
    if (!activeTenant) return;

    setBusy(true);
    setErrorMessage(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (authSession?.token) {
        headers.Authorization = `Bearer ${authSession.token}`;
      }

      const res = await fetch(
        `${API_BASE}/api/tenants/${activeTenant.id}/catalog/${itemId}`,
        {
          method: "PUT",
          headers,
          body: JSON.stringify(payload),
        },
      );

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(
          body || `Failed to update catalog item (${res.status}).`,
        );
      }

      await refreshCatalog(activeTenant.id);
      showToast(`Updated "${payload.name}" in catalog.`, "success");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update catalog item.";
      setErrorMessage(msg);
      showToast(msg, "error");
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleEnrollTenant = async (
    payload: EnrollTenantRequest,
  ): Promise<TenantDto | undefined> => {
    setBusy(true);
    setErrorMessage(null);
    try {
      const createdRaw = await tokenFlowApi.enrollTenant(payload);
      const created = normalizeTenant(
        createdRaw as TenantDto & Record<string, unknown>,
      );

      setTenants((prev) => [
        created,
        ...prev.filter((t) => t.id !== created.id),
      ]);
      handleSelectTenant(created.id);
      highlightTenant(created.id);

      try {
        const refreshed = await tokenFlowApi.listTenants({
          includeInactive: true,
        });
        setTenants(
          refreshed.map((t) =>
            normalizeTenant(t as TenantDto & Record<string, unknown>),
          ),
        );
      } catch {
        // Keep the normalized optimistic entry on transient refresh failure
      }

      showToast(`Onboarded "${created.name}".`, "success");
      return created;
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to enroll tenant.";
      setErrorMessage(msg);
      showToast(msg, "error");
      return undefined;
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

  const computeLocalWrapUp = useCallback(
    (
      tenantId: string,
      serviceDate: string,
      tenantTokens: TokenDto[],
      purgedCustomerData: boolean,
    ): DailyWrapUpDto => {
      const dayTokens = tenantTokens.filter(
        (t) => t.serviceDate === serviceDate,
      );
      const completedTokens = dayTokens.filter(
        (t) => t.status === "DONE",
      ).length;
      const cancelledTokens = dayTokens.filter(
        (t) => t.status === "CANCELLED",
      ).length;
      const totalAmountMinor = dayTokens
        .filter((t) => t.status !== "CANCELLED")
        .reduce((sum, t) => sum + (t.totalMinor ?? t.subtotalMinor ?? 0), 0);

      return {
        tenantId,
        serviceDate,
        totalTokens: dayTokens.length,
        completedTokens,
        cancelledTokens,
        totalAmountMinor,
        isArchivedForTenant: purgedCustomerData,
        purgedCustomerData,
        wrappedAt: new Date().toISOString(),
      };
    },
    [],
  );

  const handleRunWrapUp = async (options: {
    purgeCustomerData: boolean;
    exportRows: Array<{
      tokenCode: string;
      status: string;
      isPaid: boolean;
      totalRupees: string;
      serviceDate: string;
    }>;
  }) => {
    if (!activeTenant) return;

    setBusy(true);
    setErrorMessage(null);

    const localDate = getLocalServiceDate();
    const storageKey = `tokenflow_wrapup_${activeTenant.id}_${localDate}`;

    try {
      const summary = await tokenFlowApi.upsertWrapUp(activeTenant.id, {
        serviceDate: localDate,
        purgeCustomerData: options.purgeCustomerData,
        exportRows: options.exportRows,
      });
      setWrapUp(summary);
      window.localStorage.setItem(storageKey, JSON.stringify(summary));
      if (options.purgeCustomerData) {
        setTokens([]);
        handleClearLastToken();
      }
      showToast(
        options.purgeCustomerData
          ? `Wrap-up saved & customer data wiped for ${localDate}.`
          : `Daily wrap-up saved for ${localDate}.`,
        "success",
      );
    } catch {
      const fallback = computeLocalWrapUp(
        activeTenant.id,
        localDate,
        tokens,
        options.purgeCustomerData,
      );
      setWrapUp(fallback);
      window.localStorage.setItem(storageKey, JSON.stringify(fallback));
      if (options.purgeCustomerData) {
        setTokens([]);
        handleClearLastToken();
      }
      showToast(
        `Wrap-up computed locally for ${localDate}${
          options.purgeCustomerData ? " & customer slips cleared" : ""
        }.`,
        "success",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: CustomerLocationFilter = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          postalCode: undefined,
        };
        setCustomerLocation(next);
        void loadTenantsForCustomer(next);
      },
      () => {
        // Ignore denied permission; postal code or default list remains active
      },
    );
  };

  const cancelLogin = useCallback(() => {
    setPendingLoginSurface(null);
    if (surface === "ops" || surface === "vendor") {
      setSurface("customer");
      window.sessionStorage.setItem("tokenflow_surface", "customer");
    }
  }, [surface]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/80 px-6 py-4">
        <div>
          <h1 className="text-lg font-semibold text-emerald-400">TokenFlow</h1>
          <p className="text-xs text-slate-400">
            {activeTenant && (selectedTenantId || surface !== "customer")
              ? `${activeTenant.name} · ${activeTenant.mode}`
              : "Zero-login queue & order flow"}
            {authSession
              ? ` · ${formatPortalRole(authSession.role, activeTenant?.mode)}`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCustomerQrLocked && (
            <nav className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => navigateSurface("customer")}
                className={`rounded-lg px-3 py-1.5 text-sm ${
                  activeNavTab === "customer"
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
                  activeNavTab === "vendor"
                    ? "bg-sky-500 font-medium text-slate-950"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                Tenant Portal
              </button>
              <button
                type="button"
                onClick={() => navigateSurface("ops")}
                className={`rounded-lg px-3 py-1.5 text-sm ${
                  activeNavTab === "ops"
                    ? "bg-amber-500 font-medium text-slate-950"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                Super Admin
              </button>
            </nav>
          )}

          {authSession && (
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Sign Out
            </button>
          )}
        </div>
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

        {pendingLoginSurface ? (
          <PortalLoginModal
            targetSurface={pendingLoginSurface}
            tenants={tenants}
            selectedTenantId={activeTenant?.id ?? selectedTenantId}
            onAuthenticated={handleAuthenticated}
            onCancel={cancelLogin}
          />
        ) : surface === "ops" ? (
          authSession?.role === "SUPER_ADMIN" ? (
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
              onTenantUpdated={loadTenantsForOps}
              authToken={authSession?.token}
            />
          ) : (
            <PortalLoginModal
              targetSurface="ops"
              tenants={tenants}
              selectedTenantId={activeTenant?.id ?? selectedTenantId}
              onAuthenticated={handleAuthenticated}
              onCancel={cancelLogin}
            />
          )
        ) : surface === "vendor" ? (
          hasAccessToSurface("vendor", authSession) && activeTenant ? (
            <TenantPortalView
              tenant={{
                ...activeTenant,
                isActive: activeTenant.isOpen ?? activeTenant.isActive,
              }}
              currentRole={authSession?.role ?? "TENANT_ADMIN"}
              currentUserId={authSession?.userId ?? null}
              assignedCounterIds={authSession?.assignedCounterIds ?? []}
              tokens={tokens}
              catalog={catalog}
              wrapUp={wrapUp}
              busy={busy}
              onUpdateStatus={handleUpdateTokenStatus}
              onTogglePayment={handleTogglePayment}
              onValidateToken={handleValidateToken}
              onResetTokens={handleResetTokens}
              onRunWrapUp={handleRunWrapUp}
              onAddCatalogItem={handleAddCatalogItem}
              onUpdateCatalogItem={handleUpdateCatalogItem}
              onToggleOpenStatus={(isOpen) =>
                handleToggleTenantOpen(activeTenant.id, isOpen)
              }
            />
          ) : (
            <PortalLoginModal
              targetSurface="vendor"
              tenants={tenants}
              selectedTenantId={activeTenant?.id ?? selectedTenantId}
              onAuthenticated={handleAuthenticated}
              onCancel={cancelLogin}
            />
          )
        ) : surface === "customer" && !selectedTenantId ? (
          <div className="space-y-4">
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
                  const isOpenToday = t.isOpen !== false;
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
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            isOpenToday
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          {isOpenToday ? "Open" : "Closed"}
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
              tenant={{
                ...activeTenant,
                isActive:
                  activeTenant.isActive && activeTenant.isOpen !== false,
              }}
              catalog={catalog}
              busy={busy}
              lastToken={lastToken}
              customerTokens={customerTokens}
              onCreateToken={handleCreateTokenFromQr}
              onClearLastToken={handleClearLastToken}
              queueTokens={tokens}
            />
          </div>
        ) : (
          <TvBoardView
            tenantName={activeTenant?.name ?? "TokenFlow"}
            tokens={tokens}
          />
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
