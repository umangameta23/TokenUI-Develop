import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import { tokenFlowApi } from "../../api/tokenFlowClient";
import { QrCodeCard } from "../../components/QrCodeCard";
import { TokenSlipCard } from "../../components/TokenSlipCard";
import { buildCustomerQrUrl } from "../../utils/qrUrl";
import { isOrderMode } from "../../utils/roleLabels";
import { formatDisplayTokenCode } from "../../utils/tokenCode";
import { downloadWrapUpExcel } from "../../utils/wrapUpExcel";
import type {
  CatalogItemDto,
  DailyWrapUpDto,
  PaymentMethod,
  PortalRole,
  ServiceCounterDto,
  StaffMemberDto,
  TenantDto,
  TokenDto,
  TokenStatus,
} from "../../types/api";

interface ValidateTokenPayload {
  isValidated: boolean;
  markPaid?: boolean;
  paymentMethod?: PaymentMethod;
  counterId?: string | null;
  assignedUserId?: string | null;
}

interface CatalogUpdatePayload {
  name: string;
  category?: string;
  unitPriceMinor: number;
  isActive?: boolean;
}

interface TenantPortalViewProps {
  tenant: TenantDto;
  currentRole?: PortalRole;
  currentUserId?: string | null;
  assignedCounterIds?: string[];
  tokens: TokenDto[];
  catalog: CatalogItemDto[];
  wrapUp: DailyWrapUpDto | null;
  busy: boolean;
  onUpdateStatus: (
    tokenId: string,
    status: TokenStatus,
    counterId?: string | null,
  ) => Promise<void> | void;
  onTogglePayment: (tokenId: string, isPaid: boolean) => Promise<void> | void;
  onValidateToken: (
    tokenId: string,
    payload: ValidateTokenPayload,
  ) => Promise<void> | void;
  onResetTokens: () => Promise<void> | void;
  onRunWrapUp: (options: {
    purgeCustomerData: boolean;
    exportRows: Array<{
      tokenCode: string;
      status: string;
      isPaid: boolean;
      totalRupees: string;
      serviceDate: string;
    }>;
  }) => Promise<void> | void;
  onAddCatalogItem: (payload: {
    name: string;
    category?: string;
    unitPriceMinor: number;
    skuCode?: string;
  }) => Promise<void> | void;
  onUpdateCatalogItem?: (
    itemId: string,
    payload: CatalogUpdatePayload,
  ) => Promise<void> | void;
  onToggleCatalogItemActive?: (
    itemId: string,
    isActive: boolean,
  ) => Promise<void> | void;
  onBulkImportCatalog?: (
    items: Array<{
      name: string;
      category?: string;
      unitPriceMinor: number;
      skuCode?: string;
      isActive?: boolean;
    }>,
  ) => Promise<void> | void;
  onToggleOpenStatus: (isActive: boolean) => Promise<void> | void;
}

type TokenFilter = "active" | "done" | "all";
type PortalTab = "reception" | "counters" | "staff";

type StaffDisplayMember = StaffMemberDto & { name?: string };

function normalizeRole(role?: PortalRole): PortalRole {
  return role === "FULFILLMENT" ? "COUNTER_OPERATOR" : (role ?? "TENANT_ADMIN");
}

function getStaffLabel(member: StaffDisplayMember): string {
  return member.name || member.username;
}

function formatInrAmount(amountMinor: number): string {
  const rupees = amountMinor / 100;
  return Number.isInteger(rupees)
    ? `₹${rupees.toLocaleString("en-IN")}`
    : `₹${rupees.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
}

function formatAssignedAt(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function TenantPortalView({
  currentUserId = null,
  tenant,
  currentRole = "TENANT_ADMIN",
  assignedCounterIds = [],
  tokens,
  catalog,
  wrapUp,
  busy,
  onUpdateStatus,
  onTogglePayment,
  onValidateToken,
  onResetTokens,
  onRunWrapUp,
  onAddCatalogItem,
  onUpdateCatalogItem,
  onToggleCatalogItemActive,
  onBulkImportCatalog,
  onToggleOpenStatus,
}: TenantPortalViewProps) {
  const role = normalizeRole(currentRole);
  const isSuperAdmin = role === "SUPER_ADMIN";
  const isOrderQueue = useMemo(() => isOrderMode(tenant.mode), [tenant.mode]);
  const isAdmin = role === "TENANT_ADMIN";
  const isReceptionist = role === "FRONT_DESK";
  const isCounterOperator = role === "COUNTER_OPERATOR";
  const canAssignStaff = isAdmin || isReceptionist;
  const canExport = tenant.canExport ?? true;

  const [activeTab, setActiveTab] = useState<PortalTab>(
    isCounterOperator ? "counters" : "reception",
  );
  const [filter, setFilter] = useState<TokenFilter>("active");
  const [showCounterQr, setShowCounterQr] = useState(false);
  const [slipToken, setSlipToken] = useState<TokenDto | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI");
  const [showWrapUpModal, setShowWrapUpModal] = useState(false);

  // Backend-persisted counters & staff
  const [counters, setCounters] = useState<ServiceCounterDto[]>([]);
  const [selectedCounterId, setSelectedCounterId] = useState<string>("");
  const [selectedAssigneeByToken, setSelectedAssigneeByToken] = useState<
    Record<string, string>
  >({});
  const [counterName, setCounterName] = useState("");
  const [counterCode, setCounterCode] = useState("");

  const [staffList, setStaffList] = useState<StaffDisplayMember[]>([]);
  const [staffLoadError, setStaffLoadError] = useState<string | null>(null);
  const [staffName, setStaffName] = useState("");
  const [staffUsername, setStaffUsername] = useState("");
  const [staffPassword, setStaffPassword] = useState("");
  const [staffRole, setStaffRole] = useState<"FRONT_DESK" | "COUNTER_OPERATOR">(
    "FRONT_DESK",
  );
  const [staffCounterIds, setStaffCounterIds] = useState<string[]>([]);
  const [staffFeedback, setStaffFeedback] = useState<{
    tone: "ok" | "err";
    text: string;
  } | null>(null);

  // Catalog + inline edit + bulk JSON import
  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [itemPriceRupees, setItemPriceRupees] = useState(
    isOrderQueue ? "" : "0",
  );
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editCategory, setEditCategory] = useState("");
  const [editPriceRupees, setEditPriceRupees] = useState("0");
  const [catalogEdits, setCatalogEdits] = useState<
    Record<string, CatalogUpdatePayload>
  >({});
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkJson, setBulkJson] = useState("");
  const [bulkError, setBulkError] = useState<string | null>(null);

  useEffect(() => {
    if (isCounterOperator) {
      setActiveTab("counters");
    }
  }, [isCounterOperator]);

  const loadCountersAndStaff = useCallback(async () => {
    if (isSuperAdmin) {
      setCounters([]);
      setStaffList([]);
      setStaffLoadError(null);
      return;
    }

    try {
      const counterRows = await tokenFlowApi.listCounters(tenant.id);
      setCounters(counterRows);
      if (assignedCounterIds.length > 0) {
        setSelectedCounterId((prev) => prev || assignedCounterIds[0]);
      } else if (counterRows[0]) {
        setSelectedCounterId((prev) => prev || counterRows[0].id);
      }
    } catch {
      setCounters([]);
    }

    if (!canAssignStaff) {
      setStaffList([]);
      setStaffLoadError(null);
      return;
    }

    try {
      const staffRows = await tokenFlowApi.listStaff(tenant.id);
      setStaffList(staffRows as StaffDisplayMember[]);
      setStaffLoadError(null);
    } catch (err) {
      setStaffList([]);
      setStaffLoadError(
        err instanceof Error
          ? err.message
          : "Unable to load counter operators for assignment.",
      );
    }
  }, [assignedCounterIds, canAssignStaff, isSuperAdmin, tenant.id]);

  useEffect(() => {
    void loadCountersAndStaff();
  }, [loadCountersAndStaff]);

  const assignableStaff = useMemo(
    () =>
      staffList.filter(
        (m) =>
          m.isActive !== false &&
          (m.role === "COUNTER_OPERATOR" || m.role === "FULFILLMENT"),
      ),
    [staffList],
  );

  const counterNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of counters) map.set(c.id, c.name);
    return map;
  }, [counters]);

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of staffList) map.set(s.id, getStaffLabel(s));
    return map;
  }, [staffList]);

  const qrValue = useMemo(
    () => buildCustomerQrUrl(tenant.slug || tenant.id),
    [tenant.slug, tenant.id],
  );

  const resolvedCatalog = useMemo(
    () =>
      catalog.map((item) => {
        const override = catalogEdits[item.id];
        if (!override) return item;
        return {
          ...item,
          name: override.name,
          category: override.category,
          unitPriceMinor: override.unitPriceMinor,
          isActive: override.isActive ?? item.isActive,
        };
      }),
    [catalog, catalogEdits],
  );

  const orderedTokens = useMemo(
    () =>
      [...tokens].sort((a, b) => {
        const diff =
          new Date(b.createdAt ?? 0).getTime() -
          new Date(a.createdAt ?? 0).getTime();
        return diff !== 0
          ? diff
          : String(b.tokenCode).localeCompare(String(a.tokenCode));
      }),
    [tokens],
  );

  const waitingCount = orderedTokens.filter(
    (t) => t.status === "WAITING",
  ).length;
  const paidReadyCount = orderedTokens.filter(
    (t) => t.isPaid && t.status !== "DONE" && t.status !== "CANCELLED",
  ).length;
  const activeCount = orderedTokens.filter(
    (t) =>
      t.status === "CALLED" ||
      t.status === "SERVING" ||
      t.status === "IN_PREP" ||
      t.status === "CONFIRMED" ||
      t.status === "VERIFIED",
  ).length;
  const doneCount = orderedTokens.filter(
    (t) => t.status === "DONE" || t.status === "CANCELLED",
  ).length;
  const paidRevenueMinor = orderedTokens
    .filter((t) => t.isPaid && t.status !== "CANCELLED")
    .reduce((sum, t) => sum + (t.totalMinor ?? t.subtotalMinor ?? 0), 0);

  const filteredTokens = useMemo(() => {
    const scoped = orderedTokens.filter((t) => {
      if (isCounterOperator) {
        if (
          t.assignedUserId &&
          currentUserId &&
          t.assignedUserId !== currentUserId
        ) {
          return false;
        }
        if (!t.isPaid) {
          return false;
        }
        if (!t.assignedUserId && assignedCounterIds.length > 0 && t.counterId) {
          return assignedCounterIds.includes(t.counterId);
        }
        return true;
      }

      if (activeTab === "counters" && !t.isPaid) {
        return false;
      }
      return true;
    });

    if (filter === "done") {
      return scoped.filter(
        (t) => t.status === "DONE" || t.status === "CANCELLED",
      );
    }
    if (filter === "all") return scoped;
    return scoped.filter(
      (t) => t.status !== "DONE" && t.status !== "CANCELLED",
    );
  }, [
    activeTab,
    assignedCounterIds,
    currentUserId,
    filter,
    isCounterOperator,
    orderedTokens,
  ]);

  if (isSuperAdmin) {
    return (
      <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-6 text-sm text-amber-200">
        Super Admin accounts do not access live tenant queues, customer orders,
        or payment controls. Manage tenants from the Super Admin view.
      </div>
    );
  }

  const handleSaveCounter = async (e: FormEvent) => {
    e.preventDefault();
    if (!counterName.trim() || !counterCode.trim()) return;
    setStaffFeedback(null);
    try {
      await tokenFlowApi.upsertCounter(tenant.id, {
        name: counterName.trim(),
        code: counterCode.trim().toUpperCase(),
        isActive: true,
        sortOrder: counters.length + 1,
      });
      setCounterName("");
      setCounterCode("");
      await loadCountersAndStaff();
      setStaffFeedback({ tone: "ok", text: "Service counter saved." });
    } catch (err) {
      setStaffFeedback({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to save counter.",
      });
    }
  };

  const handleSaveStaff = async (e: FormEvent) => {
    e.preventDefault();
    if (
      !staffName.trim() ||
      !staffUsername.trim() ||
      staffPassword.length < 4
    ) {
      setStaffFeedback({
        tone: "err",
        text: "Provide name, username, and password (min 4 chars).",
      });
      return;
    }
    setStaffFeedback(null);
    try {
      await tokenFlowApi.upsertStaff(tenant.id, {
        name: staffName.trim(),
        username: staffUsername.trim(),
        password: staffPassword,
        role: staffRole,
        assignedCounterIds:
          staffRole === "COUNTER_OPERATOR" ? staffCounterIds : [],
        isActive: true,
      });
      setStaffName("");
      setStaffUsername("");
      setStaffPassword("");
      setStaffCounterIds([]);
      await loadCountersAndStaff();
      setStaffFeedback({
        tone: "ok",
        text: "Staff login & counter assignments saved.",
      });
    } catch (err) {
      setStaffFeedback({
        tone: "err",
        text: err instanceof Error ? err.message : "Failed to save staff.",
      });
    }
  };

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    await onAddCatalogItem({
      name: itemName.trim(),
      category: itemCategory.trim() || undefined,
      unitPriceMinor: Math.max(
        0,
        Math.round(Number(itemPriceRupees || 0) * 100),
      ),
    });
    setItemName("");
    setItemCategory("");
    setItemPriceRupees(isOrderQueue ? "" : "0");
  };

  const startEditItem = (item: CatalogItemDto) => {
    setEditingItemId(item.id);
    setEditName(item.name);
    setEditCategory(item.category ?? "");
    setEditPriceRupees((item.unitPriceMinor / 100).toFixed(2));
  };

  const saveEditItem = async (item: CatalogItemDto) => {
    if (!editName.trim()) return;
    const nextMinor = Math.max(
      0,
      Math.round(Number(editPriceRupees || 0) * 100),
    );
    const payload: CatalogUpdatePayload = {
      name: editName.trim(),
      category: editCategory.trim() || undefined,
      unitPriceMinor: nextMinor,
      isActive: catalogEdits[item.id]?.isActive ?? item.isActive,
    };

    setCatalogEdits((prev) => ({
      ...prev,
      [item.id]: payload,
    }));
    setEditingItemId(null);

    if (onUpdateCatalogItem) {
      await onUpdateCatalogItem(item.id, payload);
    }
  };

  const handleToggleItemActive = async (item: CatalogItemDto) => {
    const current = resolvedCatalog.find((c) => c.id === item.id) ?? item;
    const nextActive = !current.isActive;

    setCatalogEdits((prev) => ({
      ...prev,
      [item.id]: {
        name: current.name,
        category: current.category ?? undefined,
        unitPriceMinor: current.unitPriceMinor,
        isActive: nextActive,
      },
    }));

    if (onToggleCatalogItemActive) {
      await onToggleCatalogItemActive(item.id, nextActive);
    }
  };

  const handleBulkJsonImport = async (e: FormEvent) => {
    e.preventDefault();
    setBulkError(null);
    try {
      const parsed = JSON.parse(bulkJson) as Array<{
        name?: string;
        category?: string;
        unitPriceMinor?: number;
        priceRupees?: number;
        skuCode?: string;
        isActive?: boolean;
      }>;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setBulkError("Provide a non-empty JSON array of items.");
        return;
      }

      const normalized = parsed
        .filter((row) => row && typeof row.name === "string" && row.name.trim())
        .map((row) => ({
          name: row.name!.trim(),
          category: row.category?.trim() || undefined,
          unitPriceMinor:
            typeof row.unitPriceMinor === "number"
              ? Math.max(0, Math.round(row.unitPriceMinor))
              : Math.max(0, Math.round(Number(row.priceRupees ?? 0) * 100)),
          skuCode: row.skuCode?.trim() || undefined,
          isActive: row.isActive ?? true,
        }));

      if (normalized.length === 0) {
        setBulkError("Each item needs a valid 'name' field.");
        return;
      }

      if (onBulkImportCatalog) {
        await onBulkImportCatalog(normalized);
      } else {
        for (const item of normalized) {
          await onAddCatalogItem(item);
        }
      }

      setBulkJson("");
      setShowBulkImport(false);
    } catch {
      setBulkError("Invalid JSON format.");
    }
  };

  const triggerWrapUp = async (purgeCustomerData: boolean) => {
    const serviceDate = new Date().toISOString().slice(0, 10);
    const exportRows = orderedTokens.map((t) => ({
      tokenCode: formatDisplayTokenCode(t.tokenCode, t.id),
      status: String(t.status),
      isPaid: Boolean(t.isPaid),
      totalRupees: ((t.totalMinor ?? t.subtotalMinor ?? 0) / 100).toFixed(2),
      serviceDate: t.serviceDate,
    }));

    if (canExport) {
      downloadWrapUpExcel({
        tenantName: tenant.name,
        tenantSlug: tenant.slug || tenant.id,
        serviceDate,
        tokens: orderedTokens,
        wrapUp,
      });
    }

    setShowWrapUpModal(false);
    await onRunWrapUp({ purgeCustomerData, exportRows });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xl">{isOrderQueue ? "🍽️" : "🩺"}</span>
            <h2 className="text-xl font-semibold text-white">{tenant.name}</h2>
            <span className="rounded-full bg-sky-500/20 px-3 py-0.5 text-xs font-medium text-sky-300">
              {isOrderQueue ? "Order Queue" : "Token Queue"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Flow: Customer QR → Reception Verify &amp; Assign → Mark Paid →
            Counter Done
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onToggleOpenStatus(!tenant.isActive)}
              className={`rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 ${
                tenant.isActive
                  ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                  : "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40"
              }`}
            >
              {tenant.isActive ? "● Open" : "● Closed"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowCounterQr((v) => !v)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-200"
          >
            {showCounterQr ? "Hide QR" : "Counter QR"}
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Reset today's token sequence to 001?")) {
                    void onResetTokens();
                  }
                }}
                className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2.5 text-sm font-semibold text-amber-200"
              >
                Reset Tokens
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowWrapUpModal(true)}
                className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
              >
                Daily Wrap-Up
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-[11px] text-slate-400">Waiting</p>
          <p className="mt-0.5 text-lg font-bold text-amber-300">
            {waitingCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-[11px] text-slate-400">Paid &amp; Ready</p>
          <p className="mt-0.5 text-lg font-bold text-emerald-300">
            {paidReadyCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-[11px] text-slate-400">In Progress</p>
          <p className="mt-0.5 text-lg font-bold text-sky-300">{activeCount}</p>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <p className="text-[11px] text-slate-400">Done Today</p>
          <p className="mt-0.5 text-lg font-bold text-white">{doneCount}</p>
        </div>
        <div className="col-span-2 rounded-xl border border-slate-800 bg-slate-900/80 p-3 sm:col-span-1">
          <p className="text-[11px] text-slate-400">Paid Revenue</p>
          <p className="mt-0.5 text-lg font-bold text-emerald-400">
            {formatInrAmount(paidRevenueMinor)}
          </p>
        </div>
      </div>

      {/* Tabs + Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div className="flex flex-wrap gap-2">
          {canAssignStaff && (
            <button
              type="button"
              onClick={() => setActiveTab("reception")}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                activeTab === "reception"
                  ? "bg-sky-500 text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              Reception (
              {
                orderedTokens.filter(
                  (t) => t.status !== "DONE" && t.status !== "CANCELLED",
                ).length
              }
              )
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("counters")}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
              activeTab === "counters"
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            Service Counters ({paidReadyCount})
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab("staff")}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                activeTab === "staff"
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              Staff &amp; Counters ({counters.length}/{staffList.length})
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
          {counters.length > 0 && (
            <select
              value={selectedCounterId}
              onChange={(e) => setSelectedCounterId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
            >
              {counters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          )}
          {activeTab === "reception" && (
            <label className="flex items-center gap-1.5">
              <span>Payment Mode:</span>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as PaymentMethod)
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
                <option value="OFFLINE">Offline</option>
              </select>
            </label>
          )}
        </div>
      </div>

      {showCounterQr && (
        <div className="flex justify-center rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <QrCodeCard value={qrValue} label={tenant.name} size={200} />
        </div>
      )}

      {slipToken && (
        <div className="space-y-2 rounded-2xl border border-slate-800 bg-slate-900/90 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase text-slate-400">
              Slip Preview
            </span>
            <button
              type="button"
              onClick={() => setSlipToken(null)}
              className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300"
            >
              Close
            </button>
          </div>
          <TokenSlipCard
            tenantName={tenant.name}
            handoffLabel={tenant.handoffTarget}
            token={slipToken}
          />
        </div>
      )}

      {activeTab === "staff" && isAdmin ? (
        <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          {staffFeedback && (
            <p
              className={`rounded-lg border px-3 py-2 text-xs ${
                staffFeedback.tone === "ok"
                  ? "border-emerald-500/40 bg-emerald-950/40 text-emerald-200"
                  : "border-rose-500/40 bg-rose-950/40 text-rose-200"
              }`}
            >
              {staffFeedback.text}
            </p>
          )}

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">
              Service Counters / Departments
            </h3>
            <form
              onSubmit={handleSaveCounter}
              className="grid gap-2 md:grid-cols-3"
            >
              <input
                type="text"
                required
                value={counterName}
                onChange={(e) => setCounterName(e.target.value)}
                placeholder="Counter / Dept Name"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                required
                value={counterCode}
                onChange={(e) => setCounterCode(e.target.value)}
                placeholder="Code (e.g. C1)"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-950"
              >
                Save Counter
              </button>
            </form>
            <div className="flex flex-wrap gap-2">
              {counters.map((c) => (
                <span
                  key={c.id}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1 text-xs text-slate-200"
                >
                  {c.name} · <strong className="font-mono">{c.code}</strong>
                </span>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-800 pt-4">
            <h3 className="text-sm font-semibold text-white">
              Staff Logins (Receptionist &amp; Counter / Doctor / Kitchen)
            </h3>
            <form
              onSubmit={handleSaveStaff}
              className="grid gap-2 md:grid-cols-5"
            >
              <select
                value={staffRole}
                onChange={(e) =>
                  setStaffRole(
                    e.target.value as "FRONT_DESK" | "COUNTER_OPERATOR",
                  )
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="FRONT_DESK">Receptionist</option>
                <option value="COUNTER_OPERATOR">Counter Operator</option>
              </select>
              <input
                type="text"
                required
                value={staffName}
                onChange={(e) => setStaffName(e.target.value)}
                placeholder="Display Name"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                required
                value={staffUsername}
                onChange={(e) => setStaffUsername(e.target.value)}
                placeholder="Username"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <input
                type="password"
                required
                value={staffPassword}
                onChange={(e) => setStaffPassword(e.target.value)}
                placeholder="Password"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
              <button
                type="submit"
                className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950"
              >
                Save Staff
              </button>
            </form>

            {staffRole === "COUNTER_OPERATOR" && counters.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {counters.map((c) => {
                  const checked = staffCounterIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setStaffCounterIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== c.id)
                            : [...prev, c.id],
                        )
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs ${
                        checked
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-200"
                          : "border-slate-700 bg-slate-950 text-slate-300"
                      }`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid gap-2 md:grid-cols-2">
              {staffList.map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200"
                >
                  <strong className="text-white">{getStaffLabel(m)}</strong> ·{" "}
                  {m.role} ·{" "}
                  <span className="text-emerald-400">@{m.username}</span>
                  {m.assignedCounterIds && m.assignedCounterIds.length > 0 && (
                    <span className="ml-2 text-slate-400">
                      (
                      {m.assignedCounterIds
                        .map((id) => counterNameById.get(id) ?? id)
                        .join(", ")}
                      )
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          {activeTab === "reception" && isAdmin && (
            <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
              <form onSubmit={handleAddItem} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-200">
                    {isOrderQueue
                      ? "Menu / Catalog Items"
                      : "Service / Visit Types"}
                  </h3>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400">
                      {resolvedCatalog.length} items
                    </span>
                    {isOrderQueue && (
                      <button
                        type="button"
                        onClick={() => setShowBulkImport((v) => !v)}
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-emerald-300 hover:bg-slate-800"
                      >
                        {showBulkImport ? "Hide Bulk JSON" : "Bulk JSON Import"}
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid gap-2 md:grid-cols-5">
                  <input
                    type="text"
                    required
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    placeholder="Item or service name"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white md:col-span-2"
                  />
                  <input
                    type="text"
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value)}
                    placeholder="Category"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={itemPriceRupees}
                    onChange={(e) => setItemPriceRupees(e.target.value)}
                    placeholder="Price (₹)"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950"
                  >
                    + Add
                  </button>
                </div>
              </form>

              {showBulkImport && (
                <form
                  onSubmit={handleBulkJsonImport}
                  className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-3"
                >
                  <textarea
                    rows={4}
                    value={bulkJson}
                    onChange={(e) => setBulkJson(e.target.value)}
                    placeholder='[{"name":"Poha","category":"Breakfast","priceRupees":30,"isActive":true}]'
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 p-2.5 font-mono text-xs text-slate-100"
                  />
                  {bulkError && (
                    <p className="text-xs text-rose-300">{bulkError}</p>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                  >
                    Import JSON Menu
                  </button>
                </form>
              )}

              {resolvedCatalog.length > 0 && (
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  <div className="flex flex-wrap gap-2">
                    {resolvedCatalog.map((item) => (
                      <div
                        key={item.id}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                          item.isActive
                            ? "border-slate-800 bg-slate-950 text-slate-200"
                            : "border-slate-800/60 bg-slate-950/50 text-slate-500"
                        }`}
                      >
                        <span>
                          {item.name} · ₹
                          {(item.unitPriceMinor / 100).toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditItem(item)}
                          className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-sky-300 hover:bg-slate-700"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleItemActive(item)}
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            item.isActive
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-slate-800 text-slate-400"
                          }`}
                        >
                          {item.isActive ? "Active" : "Inactive"}
                        </button>
                      </div>
                    ))}
                  </div>

                  {editingItemId && (
                    <div className="grid gap-2 rounded-xl border border-sky-500/40 bg-slate-950 p-3 md:grid-cols-5">
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="Name"
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white md:col-span-2"
                      />
                      <input
                        type="text"
                        value={editCategory}
                        onChange={(e) => setEditCategory(e.target.value)}
                        placeholder="Category"
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={editPriceRupees}
                        onChange={(e) => setEditPriceRupees(e.target.value)}
                        placeholder="Price (₹)"
                        className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                      />
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            const target = resolvedCatalog.find(
                              (c) => c.id === editingItemId,
                            );
                            if (target) void saveEditItem(target);
                          }}
                          className="flex-1 rounded-lg bg-sky-500 px-2.5 py-1.5 text-xs font-semibold text-slate-950"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingItemId(null)}
                          className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="flex gap-2">
            {(
              [
                ["active", "Active"],
                ["done", "Done"],
                ["all", "All"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                  filter === key
                    ? "bg-emerald-500 text-slate-950"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {filteredTokens.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400">
              {activeTab === "counters" || isCounterOperator
                ? "No PAID orders ready for counter processing yet."
                : "No tokens match this filter."}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredTokens.map((token) => {
                const payableMinor =
                  token.totalMinor ?? token.subtotalMinor ?? 0;
                const verificationStatus = token.isValidated
                  ? "Verified"
                  : "Pending";
                const paymentStatus = token.isPaid ? "Paid" : "Pending";
                const assigneeId =
                  selectedAssigneeByToken[token.id] ??
                  token.assignedUserId ??
                  "";
                const assignedByLabel =
                  token.assignedByName ??
                  (token.assignedByUserId
                    ? staffNameById.get(token.assignedByUserId)
                    : null);
                const assignedAtLabel = formatAssignedAt(token.assignedAt);
                const canCancel =
                  token.status !== "DONE" && token.status !== "CANCELLED";

                return (
                  <div
                    key={token.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-lg font-bold text-emerald-400">
                            {formatDisplayTokenCode(token.tokenCode, token.id)}
                          </span>
                          <span className="rounded bg-slate-800 px-2 py-0.5 text-xs text-slate-200">
                            {token.status}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-xs ${
                              token.isValidated
                                ? "bg-sky-500/20 text-sky-200"
                                : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            Verify: {verificationStatus}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 text-xs ${
                              token.isPaid
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-amber-500/20 text-amber-300"
                            }`}
                          >
                            Payment: {paymentStatus}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSlipToken(token)}
                          className="shrink-0 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs"
                        >
                          View Slip
                        </button>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-white">
                          {token.customerName}
                        </p>
                        <div className="text-right">
                          <span className="text-[11px] uppercase tracking-wide text-slate-400">
                            Payable:{" "}
                          </span>
                          <span className="text-sm font-semibold text-white">
                            {formatInrAmount(payableMinor)}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-0.5 text-xs text-slate-400">
                        {token.counterId &&
                          counterNameById.get(token.counterId) && (
                            <p>
                              Counter: {counterNameById.get(token.counterId)}
                            </p>
                          )}
                        {(token.assignedUserId || assignedByLabel) && (
                          <p>
                            {token.assignedUserId
                              ? `Staff: ${staffNameById.get(token.assignedUserId) ?? token.assignedUserId}`
                              : null}
                            {assignedByLabel
                              ? `${token.assignedUserId ? " · " : ""}Assigned by ${assignedByLabel}`
                              : null}
                            {assignedAtLabel ? ` at ${assignedAtLabel}` : null}
                          </p>
                        )}
                      </div>

                      {activeTab === "reception" && !token.isPaid && (
                        <p className="text-xs text-amber-300">
                          Hidden from counters until marked Paid.
                        </p>
                      )}
                    </div>

                    {activeTab === "reception" && canAssignStaff ? (
                      <div className="space-y-2">
                        {assignableStaff.length > 0 ? (
                          <select
                            value={assigneeId}
                            onChange={(e) =>
                              setSelectedAssigneeByToken((prev) => ({
                                ...prev,
                                [token.id]: e.target.value,
                              }))
                            }
                            aria-label="Assign staff member"
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100"
                          >
                            <option value="">
                              Assign Staff (optional / counter queue)
                            </option>
                            {assignableStaff.map((s) => (
                              <option key={s.id} value={s.id}>
                                {getStaffLabel(s)} (@{s.username})
                              </option>
                            ))}
                          </select>
                        ) : (
                          staffLoadError && (
                            <p className="text-[11px] text-amber-300">
                              Staff dropdown unavailable ({staffLoadError}).
                            </p>
                          )
                        )}

                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onValidateToken(token.id, {
                                isValidated: true,
                                counterId: selectedCounterId || null,
                                assignedUserId: assigneeId || null,
                              })
                            }
                            className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                          >
                            Verify &amp; Assign
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onTogglePayment(token.id, !token.isPaid)
                            }
                            className={`rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                              token.isPaid
                                ? "border border-slate-700 bg-slate-950 text-slate-200"
                                : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                            }`}
                          >
                            {token.isPaid
                              ? "Unmark Paid"
                              : `Mark as Paid (${paymentMethod})`}
                          </button>
                          {canCancel && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    `Cancel token ${formatDisplayTokenCode(token.tokenCode, token.id)}?`,
                                  )
                                ) {
                                  void onUpdateStatus(
                                    token.id,
                                    "CANCELLED",
                                    token.counterId ?? null,
                                  );
                                }
                              }}
                              className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {isOrderQueue && (
                          <button
                            type="button"
                            disabled={busy || !token.isPaid}
                            onClick={() =>
                              void onUpdateStatus(
                                token.id,
                                "IN_PREP",
                                token.counterId ?? (selectedCounterId || null),
                              )
                            }
                            className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs text-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Start Processing
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy || !token.isPaid}
                          onClick={() =>
                            void onUpdateStatus(
                              token.id,
                              "DONE",
                              token.counterId ?? (selectedCounterId || null),
                            )
                          }
                          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Complete
                        </button>
                        {canCancel && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Cancel token ${formatDisplayTokenCode(token.tokenCode, token.id)}?`,
                                )
                              ) {
                                void onUpdateStatus(
                                  token.id,
                                  "CANCELLED",
                                  token.counterId ?? null,
                                );
                              }
                            }}
                            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {wrapUp && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-sm text-emerald-200">
          <span>
            Wrap-up ({wrapUp.serviceDate}): {wrapUp.completedTokens} completed,{" "}
            {wrapUp.cancelledTokens} cancelled, total ₹
            {(wrapUp.totalAmountMinor / 100).toFixed(2)}
            {wrapUp.purgedCustomerData ? " · Customer data wiped" : ""}.
          </span>
          {canExport && (
            <button
              type="button"
              onClick={() =>
                downloadWrapUpExcel({
                  tenantName: tenant.name,
                  tenantSlug: tenant.slug || tenant.id,
                  serviceDate: wrapUp.serviceDate,
                  tokens: orderedTokens,
                  wrapUp,
                })
              }
              className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200"
            >
              Download .XLS
            </button>
          )}
        </div>
      )}

      {showWrapUpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6">
            <h3 className="text-base font-semibold text-white">
              Daily Wrap-Up — Customer Data
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              Export today&apos;s report as <strong>.xls</strong> first, then
              choose whether to keep or wipe customer token data.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowWrapUpModal(false)}
                className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void triggerWrapUp(false)}
                className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200"
              >
                Export .XLS (Keep Data)
              </button>
              <button
                type="button"
                onClick={() => void triggerWrapUp(true)}
                className="rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white"
              >
                Export .XLS &amp; Wipe Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
