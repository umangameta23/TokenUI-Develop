import type {
  AuthSession,
  CatalogItemDto,
  CreateTokenRequest,
  DailyWrapUpDto,
  EnrollTenantRequest,
  PaymentMethod,
  PortalRole,
  ServiceCounterDto,
  StaffMemberDto,
  SubscriptionPlan,
  TenantDto,
  TokenDto,
  TokenStatus,
  UpsertCatalogItemRequest,
  UpdateTokenStatusRequest,
  ValidateTokenRequest,
  WrapUpExportRow,
  WrapUpRequest,
} from "../types/api";

const AUTH_STORAGE_KEY = "tokenflow_auth_session";

function getBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
}

function getStoredAuthToken(): string | null {
  try {
    const raw = window.sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as AuthSession;
    if (!session.token) return null;
    if (
      session.expiresAt &&
      new Date(session.expiresAt).getTime() <= Date.now()
    ) {
      return null;
    }
    return session.token;
  } catch {
    return null;
  }
}

class TokenFlowApiClient {
  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const baseUrl = getBaseUrl();
    const token = getStoredAuthToken();

    const headers = new Headers(init?.headers);
    if (!headers.has("Content-Type") && init?.body) {
      headers.set("Content-Type", "application/json");
    }
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
    });

    const rawText = await res.text().catch(() => "");

    if (!res.ok) {
      let message = rawText || `Request failed (${res.status}) for ${path}`;
      try {
        const parsed = JSON.parse(rawText) as {
          message?: string;
          error?: string;
        };
        message = parsed.message || parsed.error || message;
      } catch {
        // Keep raw text
      }
      throw new Error(message);
    }

    if (res.status === 204 || !rawText) {
      return undefined as T;
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (
      !contentType.includes("application/json") &&
      rawText.trimStart().startsWith("<")
    ) {
      throw new Error(
        `Expected JSON from ${baseUrl || window.location.origin}${path}, but received HTML.`,
      );
    }

    return JSON.parse(rawText) as T;
  }

  login(payload: {
    role: PortalRole;
    tenantId?: string | null;
    username: string;
    password: string;
  }): Promise<AuthSession> {
    return this.request<AuthSession>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        role: payload.role,
        tenantId: payload.tenantId ?? null,
        username: payload.username,
        password: payload.password,
      }),
    });
  }

  registerSuperAdmin(payload: {
    username: string;
    displayName: string;
    password: string;
    bootstrapKey?: string;
  }): Promise<AuthSession> {
    return this.request<AuthSession>("/api/auth/register-super-admin", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  listTenants(params?: {
    includeInactive?: boolean;
    lat?: number;
    lng?: number;
    postalCode?: string;
  }): Promise<TenantDto[]> {
    const qs = new URLSearchParams();
    if (params?.includeInactive !== undefined) {
      qs.set("includeInactive", String(params.includeInactive));
    }
    if (params?.lat !== undefined) qs.set("lat", String(params.lat));
    if (params?.lng !== undefined) qs.set("lng", String(params.lng));
    if (params?.postalCode) qs.set("postalCode", params.postalCode);

    const query = qs.toString();
    return this.request<TenantDto[]>(
      `/api/tenants${query ? `?${query}` : ""}`,
      { cache: "no-store" },
    );
  }

  enrollTenant(payload: EnrollTenantRequest): Promise<TenantDto> {
    return this.request<TenantDto>("/api/tenants", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  setTenantActive(tenantId: string, isActive: boolean): Promise<TenantDto> {
    return this.request<TenantDto>(`/api/tenants/${tenantId}/active`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    });
  }

  updatePlan(tenantId: string, plan: SubscriptionPlan): Promise<TenantDto> {
    return this.request<TenantDto>(`/api/tenants/${tenantId}/plan`, {
      method: "PATCH",
      body: JSON.stringify({ plan }),
    });
  }

  listCounters(tenantId: string): Promise<ServiceCounterDto[]> {
    return this.request<ServiceCounterDto[]>(
      `/api/tenants/${tenantId}/counters`,
    );
  }

  upsertCounter(
    tenantId: string,
    payload: {
      name: string;
      code: string;
      isActive?: boolean;
      sortOrder?: number;
    },
  ): Promise<ServiceCounterDto> {
    return this.request<ServiceCounterDto>(
      `/api/tenants/${tenantId}/counters`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    );
  }

  listStaff(tenantId: string): Promise<StaffMemberDto[]> {
    return this.request<StaffMemberDto[]>(`/api/tenants/${tenantId}/staff`);
  }

  upsertStaff(
    tenantId: string,
    payload: {
      name: string;
      username: string;
      password: string;
      role: "FRONT_DESK" | "COUNTER_OPERATOR";
      assignedCounterIds?: string[];
      isActive?: boolean;
    },
  ): Promise<StaffMemberDto> {
    return this.request<StaffMemberDto>(`/api/tenants/${tenantId}/staff`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  deleteStaff(tenantId: string, staffId: string): Promise<void> {
    return this.request<void>(`/api/tenants/${tenantId}/staff/${staffId}`, {
      method: "DELETE",
    });
  }

  getCatalog(tenantId: string, activeOnly = false): Promise<CatalogItemDto[]> {
    return this.request<CatalogItemDto[]>(
      `/api/tenants/${tenantId}/catalog?activeOnly=${activeOnly}`,
    );
  }

  addCatalogItem(
    tenantId: string,
    payload: UpsertCatalogItemRequest,
  ): Promise<CatalogItemDto> {
    return this.request<CatalogItemDto>(`/api/tenants/${tenantId}/catalog`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  getTokens(tenantId: string, scoped = false): Promise<TokenDto[]> {
    const path = scoped
      ? `/api/tenants/${tenantId}/tokens/scoped`
      : `/api/tenants/${tenantId}/tokens`;
    return this.request<TokenDto[]>(path);
  }

  createToken(queueId: string, payload: CreateTokenRequest): Promise<TokenDto> {
    return this.request<TokenDto>(`/api/queues/${queueId}/tokens`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  updateTokenStatus(
    tenantId: string,
    tokenId: string,
    payload: UpdateTokenStatusRequest,
  ): Promise<TokenDto> {
    return this.request<TokenDto>(
      `/api/tenants/${tenantId}/tokens/${tokenId}/status`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      },
    );
  }

  setTokenPayment(
    tenantId: string,
    tokenId: string,
    isPaid: boolean,
  ): Promise<TokenDto> {
    return this.request<TokenDto>(
      `/api/tenants/${tenantId}/tokens/${tokenId}/payment`,
      {
        method: "PATCH",
        body: JSON.stringify({ isPaid }),
      },
    );
  }

  validateToken(
    tenantId: string,
    tokenId: string,
    payload: ValidateTokenRequest & { assignedUserId?: string | null },
  ): Promise<TokenDto> {
    const body: Record<string, unknown> = {
      isValidated: payload.isValidated,
      counterId: payload.counterId ?? null,
      assignedUserId: payload.assignedUserId ?? null,
    };
    if (payload.markPaid !== undefined) {
      body.markPaid = payload.markPaid;
    }
    if (payload.paymentMethod !== undefined) {
      body.paymentMethod = payload.paymentMethod;
    }

    return this.request<TokenDto>(
      `/api/tenants/${tenantId}/tokens/${tokenId}/validate`,
      {
        method: "POST",
        body: JSON.stringify(body),
      },
    );
  }

  resetTokenSequence(tenantId: string, serviceDate: string): Promise<void> {
    return this.request<void>(`/api/tenants/${tenantId}/tokens/reset`, {
      method: "POST",
      body: JSON.stringify({ serviceDate }),
    });
  }

  setTenantOpen(tenantId: string, isOpen: boolean): Promise<TenantDto> {
    return this.request<TenantDto>(`/api/tenants/${tenantId}/open`, {
      method: "PATCH",
      body: JSON.stringify({ isOpen }),
    });
  }

  async upsertWrapUp(
    tenantId: string,
    payload: WrapUpRequest,
  ): Promise<DailyWrapUpDto> {
    const res = await this.request<
      | DailyWrapUpDto
      | {
          wrapUp?: DailyWrapUpDto;
          WrapUp?: DailyWrapUpDto;
          purgedCustomerData?: boolean;
          PurgedCustomerData?: boolean;
        }
    >(`/api/tenants/${tenantId}/wrap-up`, {
      method: "POST",
      body: JSON.stringify(payload),
    });

    const raw =
      (res as { wrapUp?: DailyWrapUpDto; WrapUp?: DailyWrapUpDto }).wrapUp ??
      (res as { wrapUp?: DailyWrapUpDto; WrapUp?: DailyWrapUpDto }).WrapUp ??
      (res as DailyWrapUpDto);

    const purged =
      (res as { purgedCustomerData?: boolean; PurgedCustomerData?: boolean })
        .purgedCustomerData ??
      (res as { purgedCustomerData?: boolean; PurgedCustomerData?: boolean })
        .PurgedCustomerData ??
      raw.purgedCustomerData;

    return {
      ...raw,
      purgedCustomerData: purged,
    };
  }
}

export const tokenFlowApi = new TokenFlowApiClient();
export type { PaymentMethod, TokenStatus, WrapUpExportRow, WrapUpRequest };
