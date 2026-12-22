import { useMemo, useState, type FormEvent } from "react";
import { QrCodeCard } from "../../components/QrCodeCard";
import { buildCustomerQrUrl } from "../../utils/qrUrl";
import type {
  CatalogItemDto,
  DailyWrapUpDto,
  TenantDto,
  TokenDto,
  TokenStatus,
} from "../../types/api";

interface TenantPortalViewProps {
  tenant: TenantDto;
  tokens: TokenDto[];
  catalog: CatalogItemDto[];
  wrapUp: DailyWrapUpDto | null;
  busy: boolean;
  onUpdateStatus: (
    tokenId: string,
    status: TokenStatus,
  ) => Promise<void> | void;
  onRunWrapUp: () => Promise<void> | void;
  onAddCatalogItem: (payload: {
    name: string;
    category?: string;
    unitPriceMinor: number;
    skuCode?: string;
  }) => Promise<void> | void;
  onToggleOpenStatus: (isActive: boolean) => Promise<void> | void;
}

type TokenFilter = "active" | "done" | "all";

export function TenantPortalView({
  tenant,
  tokens,
  catalog,
  wrapUp,
  busy,
  onUpdateStatus,
  onRunWrapUp,
  onAddCatalogItem,
  onToggleOpenStatus,
}: TenantPortalViewProps) {
  const isOrderQueue = useMemo(() => {
    const mode = String(tenant.mode ?? "").toLowerCase();
    return mode === "order_queue" || mode === "orderqueue";
  }, [tenant.mode]);

  const [filter, setFilter] = useState<TokenFilter>("active");
  const [showCounterQr, setShowCounterQr] = useState(false);
  const [itemName, setItemName] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [itemPriceRupees, setItemPriceRupees] = useState(
    isOrderQueue ? "" : "0",
  );

  const qrValue = useMemo(
    () => buildCustomerQrUrl(tenant.slug || tenant.id),
    [tenant.slug, tenant.id],
  );

  const waitingCount = tokens.filter((t) => t.status === "WAITING").length;
  const activeCount = tokens.filter(
    (t) => t.status === "CALLED" || t.status === "SERVING",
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-semibold text-white">{tenant.name}</h2>
            <span className="rounded-full bg-sky-500/20 px-3 py-0.5 text-xs font-medium text-sky-300">
              {isOrderQueue ? "Order Queue" : "Token Queue"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Handoff / Desk:{" "}
            <strong className="text-slate-200">
              {tenant.handoffTarget ?? "Reception Desk"}
            </strong>{" "}
            · {waitingCount} waiting · {activeCount} active · {doneCount} done
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void onToggleOpenStatus(!tenant.isActive)}
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 ${
              tenant.isActive
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30"
                : "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
            }`}
          >
            {tenant.isActive
              ? "● Open (Click to Close)"
              : "● Closed (Click to Open)"}
          </button>
          <button
            type="button"
            onClick={() => setShowCounterQr((v) => !v)}
            className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800"
          >
            {showCounterQr ? "Hide Counter QR" : "Counter QR"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void onRunWrapUp()}
            className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            Run Daily Wrap-Up
          </button>
        </div>
      </div>

      {showCounterQr && (
        <div className="flex justify-center rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <QrCodeCard
            value={qrValue}
            label={tenant.name}
            subtitle="Print or download for counter check-in"
            size={200}
          />
        </div>
      )}

      <form
        onSubmit={handleAddItem}
        className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-200">
            {isOrderQueue
              ? "Add Today's Menu / Item"
              : "Add Visit Type / Service"}
          </h3>
          <span className="text-xs text-slate-400">
            {catalog.length} item{catalog.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="grid gap-2 md:grid-cols-5">
          <input
            type="text"
            required
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder={
              isOrderQueue
                ? "e.g., Fresh Tomato (1kg) or Masala Dosa"
                : "e.g., Follow-up, New Consultation, Report Check"
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 md:col-span-2"
          />
          <input
            type="text"
            value={itemCategory}
            onChange={(e) => setItemCategory(e.target.value)}
            placeholder={
              isOrderQueue ? "Category (optional)" : "Type (optional)"
            }
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          />
          <input
            type="number"
            min="0"
            step="0.01"
            value={itemPriceRupees}
            onChange={(e) => setItemPriceRupees(e.target.value)}
            placeholder="Price (₹)"
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            + Add
          </button>
        </div>

        {catalog.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {catalog.map((item) => (
              <span
                key={item.id}
                className="rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs text-slate-300"
              >
                {item.name}
                {item.unitPriceMinor > 0
                  ? ` · ₹${(item.unitPriceMinor / 100).toFixed(2)}`
                  : ""}
              </span>
            ))}
          </div>
        )}
      </form>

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
                : "bg-slate-800 text-slate-300 hover:bg-slate-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filteredTokens.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
          No {filter === "all" ? "" : filter} tokens right now.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTokens.map((token) => (
            <div
              key={token.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-base font-bold text-emerald-400">
                    {token.tokenCode}
                  </span>
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs text-slate-200">
                    {token.status}
                  </span>
                  <span className="text-sm font-medium text-white">
                    {token.customerName}
                  </span>
                </div>
                {token.items && token.items.length > 0 && (
                  <p className="text-xs text-slate-400">
                    {token.items
                      .map((i) =>
                        i.unitPriceMinor > 0
                          ? `${i.itemName} × ${i.quantity} (₹${((i.unitPriceMinor * i.quantity) / 100).toFixed(2)})`
                          : `${i.itemName} × ${i.quantity}`,
                      )
                      .join(", ")}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(token.id, "CALLED")}
                  className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/30 disabled:opacity-50"
                >
                  Call
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(token.id, "SERVING")}
                  className="rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/30 disabled:opacity-50"
                >
                  Serving
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(token.id, "DONE")}
                  className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/30 disabled:opacity-50"
                >
                  Done
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onUpdateStatus(token.id, "CANCELLED")}
                  className="rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/30 disabled:opacity-50"
                >
                  Cancel
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {wrapUp && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 text-sm text-emerald-200">
          Wrap-up ({wrapUp.serviceDate}): {wrapUp.completedTokens} completed,{" "}
          {wrapUp.cancelledTokens} cancelled, total ₹
          {(wrapUp.totalAmountMinor / 100).toFixed(2)}.
        </div>
      )}
    </div>
  );
}
