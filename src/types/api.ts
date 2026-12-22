export type SubscriptionPlan = "FREE" | "BASIC" | "PRO";
export type BusinessMode = "queue_only" | "order_queue";
export type TokenStatus =
  | "WAITING"
  | "CONFIRMED"
  | "IN_PREP"
  | "CALLED"
  | "SERVING"
  | "DONE"
  | "CANCELLED";

export interface TokenDto {
  id: string;
  tenantId: string;
  queueId: string;
  stationId?: string | null;
  tokenCode: string;
  status: TokenStatus | string;
  customerName: string;
  customerPhoneE164?: string | null;
  metadata?: Record<string, unknown>;
  items?: TokenItemInput[];
  subtotalMinor?: number;
  totalMinor: number;
  serviceDate: string;
  createdAt: string;
  slug?: string;
  name: string;
  mode: "order_queue" | "queue_only";
  plan: string;
  defaultQueueId?: string | null;
  isActive: boolean;
}

export interface TenantDto {
  id: string;
  slug: string;
  name: string;
  mode: BusinessMode;
  plan: SubscriptionPlan;
  handoffTarget?: string | null;
  locality?: string | null;
  city?: string | null;
  postalCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  defaultQueueId?: string | null;
  isActive: boolean;
  createdAt: string;
}

export interface EnrollTenantRequest {
  name: string;
  slug?: string;
  mode: BusinessMode;
  plan: SubscriptionPlan;
  handoffTarget?: string;
  locality?: string;
  city?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  defaultQueueName?: string;
  prefix?: string;
  whatsAppAddon?: boolean;
}

export interface CatalogItemDto {
  id: string;
  tenantId: string;
  skuCode?: string | null;
  name: string;
  category?: string | null;
  unitPriceMinor: number;
  isActive: boolean;
  sortOrder: number;
}

export interface UpsertCatalogItemRequest {
  skuCode?: string | null;
  name: string;
  category?: string | null;
  unitPriceMinor: number;
  isActive?: boolean;
  sortOrder?: number;
}

export interface CreateTokenItemRequest {
  catalogItemId?: string | null;
  name: string;
  quantity: number;
  unitPriceMinor: number;
}

export interface UpdateTokenStatusRequest {
  status: TokenStatus;
  stationId?: string | null;
}

export interface TokenItemInput {
  catalogItemId?: string | null;
  itemName: string;
  quantity: number;
  unitPriceMinor: number;
}

export interface CreateTokenRequest {
  tenantId: string;
  queueId: string;
  stationId?: string | null;
  customerName: string;
  customerPhoneE164?: string;
  metadata?: Record<string, string>;
  items: TokenItemInput[];
}

export interface DailyWrapUpDto {
  tenantId: string;
  serviceDate: string;
  totalTokens: number;
  completedTokens: number;
  cancelledTokens: number;
  totalAmountMinor: number;
  isArchivedForTenant: boolean;
  wrappedAt: string;
}
