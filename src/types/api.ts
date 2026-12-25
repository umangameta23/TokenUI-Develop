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

export type PaymentMethod = "CASH" | "UPI" | "CARD" | "OFFLINE";

export type PortalRole =
  | "SUPER_ADMIN"
  | "TENANT_ADMIN"
  | "FRONT_DESK"
  | "COUNTER_OPERATOR"
  | "FULFILLMENT";

export interface AuthSession {
  token: string;
  userId?: string | null;
  role: PortalRole;
  tenantId?: string | null;
  displayName: string;
  canExport?: boolean;
  assignedCounterIds?: string[];
  expiresAt?: string;
  mustChangePassword?: boolean;
}

export interface ServiceCounterDto {
  id: string;
  tenantId: string;
  name: string;
  code: string;
  isActive: boolean;
  sortOrder: number;
}

export interface StaffMemberDto {
  id: string;
  tenantId: string;
  name: string;
  username: string;
  role: "FRONT_DESK" | "COUNTER_OPERATOR" | "FULFILLMENT";
  canExport: boolean;
  isActive: boolean;
  assignedCounterIds?: string[];
}

export type TenantStaffMember = StaffMemberDto;

export interface TokenDto {
  id: string;
  tenantId: string;
  queueId: string;
  counterId?: string | null;
  stationId?: string | null;
  assignedUserId?: string | null;
  assignedByUserId?: string | null;
  assignedByName?: string | null;
  assignedAt?: string | null;
  tokenCode: string;
  status: TokenStatus | string;
  isPaid?: boolean;
  paymentStatus?: "PAID" | "PENDING" | string;
  isValidated?: boolean;
  verificationStatus?: "VERIFIED" | "PENDING" | string;
  validatedAt?: string | null;
  paymentMethod?: PaymentMethod | string | null;
  customerName: string;
  customerPhoneE164?: string | null;
  metadata?: Record<string, unknown>;
  items?: TokenItemInput[];
  subtotalMinor?: number;
  totalMinor: number;
  serviceDate: string;
  createdAt: string;
  slug?: string;
  name?: string;
  mode?: "order_queue" | "queue_only";
  plan?: string;
  defaultQueueId?: string | null;
  isActive?: boolean;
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
  canExport?: boolean;
  defaultQueueId?: string | null;
  isActive: boolean;
  createdAt: string;
  isOpen?: boolean;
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
  canExport?: boolean;
  adminUsername?: string;
  adminPassword?: string;
  defaultQueueName?: string;
  prefix?: string;
  whatsAppAddon?: boolean;
  adminEmail?: string;
  adminMobile?: string;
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

export interface UpdateTokenStatusRequest {
  status: TokenStatus;
  stationId?: string | null;
  counterId?: string | null;
}

export interface ValidateTokenRequest {
  isValidated: boolean;
  markPaid?: boolean;
  paymentMethod?: PaymentMethod;
  counterId?: string | null;
}

export interface TokenItemInput {
  catalogItemId?: string | null;
  itemName: string;
  quantity: number;
  unitPriceMinor: number;
  notes?: string | null;
}

export interface CreateTokenRequest {
  tenantId: string;
  queueId: string;
  counterId?: string | null;
  stationId?: string | null;
  customerName: string;
  customerPhoneE164?: string;
  metadata?: Record<string, string>;
  items: TokenItemInput[];
}

export interface WrapUpExportRow {
  tokenCode: string;
  status: string;
  isPaid: boolean;
  totalRupees: string;
  serviceDate: string;
}

export interface WrapUpRequest {
  serviceDate: string;
  saveToHistory?: boolean;
  purgeCustomerData?: boolean;
  exportRows?: WrapUpExportRow[];
}

export interface DailyWrapUpDto {
  tenantId: string;
  serviceDate: string;
  totalTokens: number;
  completedTokens: number;
  cancelledTokens: number;
  totalAmountMinor: number;
  isArchivedForTenant: boolean;
  purgedCustomerData?: boolean;
  wrappedAt: string;
}

export interface ResetSequenceResponse {
  tenantId: string;
  serviceDate: string;
  nextSequence: number;
}
