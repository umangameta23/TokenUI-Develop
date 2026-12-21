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

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(
  /\/$/,
  "",
);

export interface ListTenantsParams {
  includeInactive?: boolean;
  lat?: number;
  lng?: number;
  postalCode?: string;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(
      errorText || `Request failed with status ${response.status}`,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const tokenFlowApi = {
  // Shared tenant list:
  // - Super Admin (ops): { includeInactive: true }
  // - Customer (QR/nearby): { includeInactive: false, lat, lng, postalCode }
  listTenants: (params: ListTenantsParams = {}) => {
    const qs = new URLSearchParams();
    if (params.includeInactive) qs.set("includeInactive", "true");
    if (params.lat !== undefined) qs.set("lat", String(params.lat));
    if (params.lng !== undefined) qs.set("lng", String(params.lng));
    if (params.postalCode?.trim())
      qs.set("postalCode", params.postalCode.trim());

    const query = qs.toString();
    return request<TenantDto[]>(`/api/tenants${query ? `?${query}` : ""}`);
  },

  setTenantActive: (tenantId: string, isActive: boolean) =>
    request<TenantDto>(`/api/tenants/${tenantId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ isActive }),
    }),

  getCatalog: (tenantId: string, activeOnly = true) =>
    request<CatalogItemDto[]>(
      `/api/tenants/${tenantId}/catalog?activeOnly=${activeOnly ? "true" : "false"}`,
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

  enrollTenant: (body: EnrollTenantRequest) =>
    request<TenantDto>("/api/tenants", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updatePlan: (tenantId: string, plan: SubscriptionPlan) =>
    request<TenantDto>(`/api/tenants/${tenantId}/plan`, {
      method: "PATCH",
      body: JSON.stringify({ plan }),
    }),
};
