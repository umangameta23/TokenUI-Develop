import { useMemo, useState, type FormEvent } from "react";
import { QrCodeCard } from "../../components/QrCodeCard";
import { TokenSlipCard } from "../../components/TokenSlipCard";
import { buildCustomerQrUrl } from "../../utils/qrUrl";
import { getRoleLabels, isOrderMode } from "../../utils/roleLabels";
import { downloadWrapUpExcel } from "../../utils/wrapUpExcel";
import type {
  CatalogItemDto,
  DailyWrapUpDto,
  PaymentMethod,
  PortalRole,
  TenantDto,
  TenantStaffMember,
  TokenDto,
  TokenStatus,
} from "../../types/api";

interface TenantPortalViewProps {
  tenant: TenantDto;
  currentRole?: PortalRole;
  tokens: TokenDto[];
  catalog: CatalogItemDto[];
  wrapUp: DailyWrapUpDto | null;
  busy: boolean;
  onUpdateStatus: (
    tokenId: string,
    status: TokenStatus,
  ) => Promise<void> | void;
  onTogglePayment: (tokenId: string, isPaid: boolean) => Promise<void> | void;
  onValidateToken: (
    tokenId: string,
    payload: {
      isValidated: boolean;
      markPaid?: boolean;
      paymentMethod?: PaymentMethod;
    },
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
  onToggleOpenStatus: (isActive: boolean) => Promise<void> | void;
}

type TokenFilter = "active" | "done" | "all";
type DeskRoleTab = "counter" | "kitchen" | "staff";

export function TenantPortalView({
  tenant,
  currentRole = "TENANT_ADMIN",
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
  onToggleOpenStatus,
}: TenantPortalViewProps) {
  const isOrderQueue = useMemo(() => isOrderMode(tenant.mode), [tenant.mode]);
  const labels = useMemo(() => getRoleLabels(tenant.mode), [tenant.mode]);

  const isAdmin =
    currentRole === "TENANT_ADMIN" || currentRole === "SUPER_ADMIN";
  const canExport = tenant.canExport ?? true;

  const [roleTab, setRoleTab] = useState<DeskRoleTab>(
    currentRole === "FULFILLMENT" ? "kitchen" : "counter",
  );
  const [filter, setFilter] = useState<TokenFilter>("active");
  const [showCounterQr, setShowCounterQr] = useState(false);
  const [slipToken, setSlipToken] = useState<TokenDto | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI");
  const [showWrapUpModal, setShowWrapUpModal] = useState(false);

  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [itemPriceRupees, setItemPriceRupees] = useState(
    isOrderQueue ? "" : "0",
  );

  // 2-member tenant-scoped access list (persisted per tenant in localStorage)
  const staffStorageKey = `tokenflow_staff_${tenant.id}`;
  const [staffList, setStaffList] = useState<TenantStaffMember[]>(() => {
    try {
      const raw = window.localStorage.getItem(staffStorageKey);
      return raw ? (JSON.parse(raw) as TenantStaffMember[]) : [];
    } catch {
      return [];
    }
  });
  const [staffName, setStaffName] = useState("");
  const [staffUsername, setStaffUsername] = useState("");
  const [staffRole, setStaffRole] = useState<"FRONT_DESK" | "FULFILLMENT">(
    "FRONT_DESK",
  );

  const qrValue = useMemo(
    () => buildCustomerQrUrl(tenant.slug || tenant.id),
    [tenant.slug, tenant.id],
  );

  const waitingCount = tokens.filter((t) => t.status === "WAITING").length;
  const activeCount = tokens.filter(
    (t) =>
      t.status === "CALLED" ||
      t.status === "SERVING" ||
      t.status === "IN_PREP" ||
      t.status === "CONFIRMED",
  ).length;
  const doneCount = tokens.filter(
    (t) => t.status === "DONE" || t.status === "CANCELLED",
  ).length;

  const filteredTokens = useMemo(() => {
    if (filter === "done") {
      return tokens.filter(
        (t) => t.status === "DONE" || t.status === "CANCELLED",
      );
    }
    if (filter === "all") return tokens;
    return tokens.filter(
      (t) => t.status !== "DONE" && t.status !== "CANCELLED",
    );
  }, [tokens, filter]);

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    const priceMinor = Math.max(
      0,
      Math.round(Number(itemPriceRupees || 0) * 100),
    );
    await onAddCatalogItem({
      name: itemName.trim(),
      category: itemCategory.trim() || undefined,
      unitPriceMinor: priceMinor,
    });
    setItemName("");
    setItemCategory("");
    setItemPriceRupees(isOrderQueue ? "" : "0");
  };

  const handleAddStaff = (e: FormEvent) => {
    e.preventDefault();
    if (!staffName.trim() || !staffUsername.trim()) return;
    const filtered = staffList.filter((s) => s.role !== staffRole);
    const next: TenantStaffMember[] = [
      ...filtered,
      {
        id: `${staffRole}-${Date.now()}`,
        tenantId: tenant.id,
        name: staffName.trim(),
        username: staffUsername.trim(),
        role: staffRole,
        canExport: false,
        isActive: true,
      },
    ];
    setStaffList(next);
    window.localStorage.setItem(staffStorageKey, JSON.stringify(next));
    setStaffName("");
    setStaffUsername("");
  };

  const triggerWrapUp = async (purgeCustomerData: boolean) => {
    const serviceDate = new Date().toISOString().slice(0, 10);
    const exportRows = tokens.map((t) => ({
      tokenCode: t.tokenCode,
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
        tokens,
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
            <h2 className="text-xl font-semibold text-white">{tenant.name}</h2>
            <span className="rounded-full bg-sky-500/20 px-3 py-0.5 text-xs font-medium text-sky-300">
              {isOrderQueue ? "Order Queue" : "Token Queue"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Desk:{" "}
            <strong className="text-slate-200">
              {tenant.handoffTarget ?? labels.defaultHandoff}
            </strong>{" "}
            · {waitingCount} waiting · {activeCount} active · {doneCount} done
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

      {/* Role Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
        <div className="flex flex-wrap gap-2">
          {currentRole !== "FULFILLMENT" && (
            <button
              type="button"
              onClick={() => setRoleTab("counter")}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                roleTab === "counter"
                  ? "bg-sky-500 text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              {labels.frontDeskLabel}
            </button>
          )}
          <button
            type="button"
            onClick={() => setRoleTab("kitchen")}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
              roleTab === "kitchen"
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-800 text-slate-300"
            }`}
          >
            {labels.fulfillmentLabel}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setRoleTab("staff")}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-medium ${
                roleTab === "staff"
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 text-slate-300"
              }`}
            >
              Staff Access (2)
            </button>
          )}
        </div>

        {roleTab === "counter" && (
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <span>Offline Mode:</span>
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

      {roleTab === "staff" && isAdmin ? (
        <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <h3 className="text-sm font-semibold text-white">
            Assign 2 Member Logins ({labels.frontDeskLabel} &amp;{" "}
            {labels.fulfillmentLabel})
          </h3>
          <form onSubmit={handleAddStaff} className="grid gap-2 md:grid-cols-4">
            <select
              value={staffRole}
              onChange={(e) =>
                setStaffRole(e.target.value as "FRONT_DESK" | "FULFILLMENT")
              }
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="FRONT_DESK">
                Member 1: {labels.frontDeskLabel}
              </option>
              <option value="FULFILLMENT">
                Member 2: {labels.fulfillmentLabel}
              </option>
            </select>
            <input
              type="text"
              required
              value={staffName}
              onChange={(e) => setStaffName(e.target.value)}
              placeholder="Staff Name"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              type="text"
              required
              value={staffUsername}
              onChange={(e) => setStaffUsername(e.target.value)}
              placeholder="Login Username"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <button
              type="submit"
              className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950"
            >
              Save Member
            </button>
          </form>

          <div className="grid gap-2 md:grid-cols-2">
            {staffList.map((m) => (
              <div
                key={m.id}
                className="rounded-xl border border-slate-800 bg-slate-950 p-3 text-xs text-slate-200"
              >
                <strong className="text-white">{m.name}</strong> ·{" "}
                {m.role === "FRONT_DESK"
                  ? labels.frontDeskLabel
                  : labels.fulfillmentLabel}{" "}
                · <span className="text-emerald-400">@{m.username}</span>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          {roleTab === "counter" && isAdmin && (
            <form
              onSubmit={handleAddItem}
              className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-200">
                  {isOrderQueue ? "Add Menu Item" : "Add Visit Type"}
                </h3>
                <span className="text-xs text-slate-400">
                  {catalog.length} items
                </span>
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

              {catalog.length > 0 && (
                <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
                  {catalog.map((item) => (
                    <span
                      key={item.id}
                      className="rounded-xl border border-slate-800 bg-slate-950 px-3 py-1.5 text-xs text-slate-200"
                    >
                      {item.name} · ₹{(item.unitPriceMinor / 100).toFixed(2)}
                    </span>
                  ))}
                </div>
              )}
            </form>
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

          <div className="grid gap-3 md:grid-cols-2">
            {filteredTokens.map((token) => (
              <div
                key={token.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-lg font-bold text-emerald-400">
                        {token.tokenCode}
                      </span>
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-xs">
                        {token.status}
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-xs ${
                          token.isPaid
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {token.isPaid ? "PAID" : "UNPAID"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSlipToken(token)}
                      className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs"
                    >
                      View Slip
                    </button>
                  </div>
                  <p className="text-sm font-medium text-white">
                    {token.customerName}
                  </p>
                </div>

                {roleTab === "counter" ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onValidateToken(token.id, {
                          isValidated: true,
                          markPaid: true,
                          paymentMethod,
                        })
                      }
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                    >
                      Verify &amp; Collect ({paymentMethod})
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onTogglePayment(token.id, !token.isPaid)
                      }
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs"
                    >
                      {token.isPaid ? "Unmark Paid" : "Mark Paid"}
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onUpdateStatus(token.id, "IN_PREP")}
                      className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs text-amber-300"
                    >
                      In Prep
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onUpdateStatus(token.id, "DONE")}
                      className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950"
                    >
                      {labels.fulfillmentActionDone}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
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
                  tokens,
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

      {/* Daily Wrap-Up Keep vs. Wipe Confirmation Modal */}
      {showWrapUpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6">
            <h3 className="text-base font-semibold text-white">
              Daily Wrap-Up — Customer Data
            </h3>
            <p className="text-xs leading-relaxed text-slate-300">
              We will generate an Excel (<strong>.xls</strong>) report with
              today&apos;s item-wise sales first. Do you want to keep customer
              token data in the database or wipe it?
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
                className="rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950"
              >
                Export .XLS &amp; Keep Data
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
