import { useMemo, useState, type FormEvent } from "react";
import { TokenSlipCard } from "../../components/TokenSlipCard";
import { isOrderMode } from "../../utils/roleLabels";
import type {
  CatalogItemDto,
  TenantDto,
  TokenDto,
  TokenItemInput,
} from "../../types/api";

interface CustomerQrViewProps {
  tenant: TenantDto;
  catalog: CatalogItemDto[];
  busy: boolean;
  lastToken: TokenDto | null;
  customerTokens?: TokenDto[];
  onCreateToken: (payload: {
    customerName: string;
    customerPhoneE164?: string;
    metadata: Record<string, string>;
    items: TokenItemInput[];
  }) => Promise<void> | void;
  onClearLastToken?: () => void;
}

export function CustomerQrView({
  tenant,
  catalog,
  busy,
  lastToken,
  customerTokens,
  onCreateToken,
  onClearLastToken,
}: CustomerQrViewProps) {
  const isOrderQueue = useMemo(() => isOrderMode(tenant.mode), [tenant.mode]);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderType, setOrderType] = useState(
    isOrderQueue ? "Dine-in" : "Walk-in",
  );
  const [generalNotes, setGeneralNotes] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});
  const [validationError, setValidationError] = useState<string | null>(null);
  const [slipsExpanded, setSlipsExpanded] = useState(false);

  const activeCatalog = useMemo(
    () => catalog.filter((c) => c.isActive),
    [catalog],
  );

  const visibleSlips = useMemo(() => {
    const list =
      customerTokens && customerTokens.length > 0
        ? customerTokens
        : lastToken
          ? [lastToken]
          : [];
    return list.filter((t) => t.status !== "DONE" && t.status !== "CANCELLED");
  }, [customerTokens, lastToken]);

  const selectedItems = useMemo<TokenItemInput[]>(() => {
    return activeCatalog
      .filter((item) => (quantities[item.id] ?? 0) > 0)
      .map((item) => ({
        catalogItemId: item.id,
        itemName: item.name,
        quantity: quantities[item.id],
        unitPriceMinor: item.unitPriceMinor,
        notes: itemNotes[item.id]?.trim() || undefined,
      }));
  }, [activeCatalog, quantities, itemNotes]);

  const cartTotalMinor = useMemo(
    () =>
      selectedItems.reduce(
        (sum, i) => sum + i.unitPriceMinor * Math.max(1, i.quantity),
        0,
      ),
    [selectedItems],
  );

  const updateQty = (itemId: string, delta: number) => {
    setValidationError(null);
    setQuantities((prev) => {
      const next = Math.max(0, (prev[itemId] ?? 0) + delta);
      return { ...prev, [itemId]: next };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !tenant.isActive) return;

    if (isOrderQueue && selectedItems.length === 0) {
      setValidationError(
        "Please select at least one menu item before generating a token.",
      );
      return;
    }

    setValidationError(null);

    const metadata: Record<string, string> = { type: orderType };
    if (generalNotes.trim()) metadata.notes = generalNotes.trim();

    await onCreateToken({
      customerName: customerName.trim(),
      customerPhoneE164: customerPhone.trim() || undefined,
      metadata,
      items: selectedItems,
    });

    setQuantities({});
    setItemNotes({});
    setGeneralNotes("");
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-xl">
              {isOrderQueue ? "🍽️" : "🩺"}
            </span>
            <div>
              <h2 className="text-lg font-semibold text-white sm:text-xl">
                {tenant.name}
              </h2>
              <p className="text-xs text-slate-400">
                {tenant.handoffTarget ??
                  (isOrderQueue ? "Pickup Counter" : "Reception Desk")}
                {tenant.city ? ` · ${tenant.city}` : ""}
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              tenant.isActive
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-rose-500/20 text-rose-300"
            }`}
          >
            {tenant.isActive ? "Open" : "Closed"}
          </span>
        </div>
      </div>

      {/* Compact / Collapsible Active Slips so mobile users can order without excessive scrolling */}
      {visibleSlips.length > 0 && (
        <div className="space-y-3 rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-emerald-300">
                Active Tokens ({visibleSlips.length})
              </h3>
              <p className="text-xs text-slate-400">
                Latest:{" "}
                <strong className="font-mono text-emerald-300">
                  {visibleSlips[0].tokenCode}
                </strong>{" "}
                · Show at {tenant.handoffTarget ?? "counter"}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSlipsExpanded((v) => !v)}
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-200"
              >
                {slipsExpanded ? "Compact View" : "Expand All Slips"}
              </button>
              {onClearLastToken && (
                <button
                  type="button"
                  onClick={onClearLastToken}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {slipsExpanded ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleSlips.map((slip) => (
                <TokenSlipCard
                  key={slip.id}
                  tenantName={tenant.name}
                  handoffLabel={tenant.handoffTarget}
                  token={slip}
                />
              ))}
            </div>
          ) : (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {visibleSlips.map((slip) => (
                <div key={slip.id} className="w-64 shrink-0">
                  <TokenSlipCard
                    tenantName={tenant.name}
                    handoffLabel={tenant.handoffTarget}
                    token={slip}
                    compact
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!tenant.isActive ? (
        <div className="mx-auto max-w-2xl rounded-2xl border border-rose-500/30 bg-rose-950/20 p-6 text-center text-sm text-rose-200">
          This {isOrderQueue ? "restaurant/shop" : "clinic"} is currently
          closed.
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="mx-auto w-full max-w-2xl space-y-3.5 rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5"
        >
          <h3 className="text-sm font-semibold text-slate-200">
            {isOrderQueue ? "Place Your Order" : "Get Your Token"}
          </h3>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Your Name *"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="Phone / WhatsApp (optional)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100"
            />
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <select
              value={orderType}
              onChange={(e) => setOrderType(e.target.value)}
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100"
            >
              {isOrderQueue ? (
                <>
                  <option value="Dine-in">Dine-in</option>
                  <option value="Takeaway">Takeaway / Parcel</option>
                </>
              ) : (
                <>
                  <option value="Walk-in">Walk-in</option>
                  <option value="Follow-up">Follow-up</option>
                  <option value="Report Check">Report Check</option>
                </>
              )}
            </select>
            <input
              type="text"
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder="Special notes (optional)"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100"
            />
          </div>

          {activeCatalog.length > 0 && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>
                  {isOrderQueue ? "Select Menu Items *" : "Select Service"}
                </span>
                {cartTotalMinor > 0 && (
                  <span className="font-semibold text-emerald-400">
                    Total: ₹{(cartTotalMinor / 100).toFixed(2)}
                  </span>
                )}
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {activeCatalog.map((item) => {
                  const qty = quantities[item.id] ?? 0;
                  return (
                    <div
                      key={item.id}
                      className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950 p-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-white">
                            {item.name}
                          </p>
                          <p className="text-xs text-slate-400">
                            {item.unitPriceMinor > 0
                              ? `₹${(item.unitPriceMinor / 100).toFixed(2)}`
                              : "Standard"}
                            {item.category ? ` · ${item.category}` : ""}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, -1)}
                            className="h-8 w-8 rounded-lg bg-slate-800 text-sm font-bold text-slate-200 hover:bg-slate-700"
                          >
                            −
                          </button>
                          <span className="w-6 text-center text-sm font-semibold text-white">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateQty(item.id, 1)}
                            className="h-8 w-8 rounded-lg bg-emerald-500/20 text-sm font-bold text-emerald-300 hover:bg-emerald-500/30"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      {qty > 0 && isOrderQueue && (
                        <input
                          type="text"
                          value={itemNotes[item.id] ?? ""}
                          onChange={(e) =>
                            setItemNotes((prev) => ({
                              ...prev,
                              [item.id]: e.target.value,
                            }))
                          }
                          placeholder="Item note (e.g., less spicy)"
                          className="w-full rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-200"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {validationError && (
            <p className="rounded-lg border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
              {validationError}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || (isOrderQueue && selectedItems.length === 0)}
            className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy
              ? "Generating Token..."
              : isOrderQueue && cartTotalMinor > 0
                ? `Generate Token · ₹${(cartTotalMinor / 100).toFixed(2)}`
                : "Generate Token"}
          </button>
        </form>
      )}
    </div>
  );
}
