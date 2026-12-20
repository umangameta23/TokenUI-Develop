import type {
  CatalogItemDto,
  CreateTokenRequest,
  DailyWrapUpDto,
  EnrollTenantRequest,
  SubscriptionPlan,
  TenantDto,
  TokenDto,
  UpdateTokenStatusRequest,
  UpsertCatalogItemRequest,
} from "../types/api";

export const API_BASE =
  import.meta.env.VITE_API_BASE_URL ?? "https://localhost:7033";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }

  return res.json() as Promise<T>;
}

export const tokenFlowApi = {
  listTenants: (params?: {
    postalCode?: string;
    city?: string;
    mode?: "queue_only" | "order_queue";
    includeInactive?: boolean;
  }) => {
    const q = new URLSearchParams();
    if (params?.postalCode) q.set("postalCode", params.postalCode);
    if (params?.city) q.set("city", params.city);
    if (params?.mode) q.set("mode", params.mode);
    if (params?.includeInactive !== undefined) {
      q.set("includeInactive", String(params.includeInactive));
    }
    const suffix = q.toString() ? `?${q.toString()}` : "";
    return request<TenantDto[]>(`/api/tenants${suffix}`);
  },

  enrollTenant: (body: EnrollTenantRequest) =>
    request<TenantDto>("/api/tenants", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateTenantPlan: (tenantId: string, plan: SubscriptionPlan) =>
    request<TenantDto>(`/api/tenants/${tenantId}/subscription`, {
      method: "PATCH",
      body: JSON.stringify({ plan }),
    }),

  getCatalog: (tenantId: string, activeOnly = true) =>
    request<CatalogItemDto[]>(
      `/api/tenants/${tenantId}/catalog?activeOnly=${activeOnly}`,
    ),

  addCatalogItem: (tenantId: string, body: UpsertCatalogItemRequest) =>
    request<CatalogItemDto>(`/api/tenants/${tenantId}/catalog`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  listQueueTokens: (queueId: string) =>
    request<TokenDto[]>(`/api/queues/${queueId}/tokens`),

  createToken: (queueId: string, body: CreateTokenRequest) =>
    request<TokenDto>(`/api/queues/${queueId}/tokens`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateTokenStatus: (
    tenantId: string,
    tokenId: string,
    body: UpdateTokenStatusRequest,
  ) =>
    request<TokenDto>(`/api/tenants/${tenantId}/tokens/${tokenId}/status`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  getWrapUp: (tenantId: string, serviceDate: string) =>
    request<DailyWrapUpDto>(
      `/api/tenants/${tenantId}/wrapup?serviceDate=${encodeURIComponent(serviceDate)}`,
    ),

  upsertWrapUp: (tenantId: string, body: { serviceDate: string }) =>
    request<DailyWrapUpDto>(`/api/tenants/${tenantId}/wrapup`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
};
