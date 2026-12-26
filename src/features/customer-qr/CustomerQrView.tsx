import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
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
  queueTokens?: TokenDto[];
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

const STEPS = [
  { key: "requested", label: "Requested" },
  { key: "verified", label: "Verified" },
  { key: "paid", label: "Paid" },
  { key: "done", label: "Done" },
] as const;

function getStepIndex(token: TokenDto): number {
  const status = String(token.status ?? "").toUpperCase();
  if (status === "DONE") return 3;
  if (token.isPaid || status === "IN_PREP" || status === "PROCESSING") return 2;
  if (token.isValidated || status === "VERIFIED" || status === "CONFIRMED") {
    return 1;
  }
  return 0;
}

export function CustomerQrView({
  tenant,
  catalog,
  queueTokens = [],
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
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [slipsExpanded, setSlipsExpanded] = useState(false);

  const previousStatusesRef = useRef<Record<string, string>>({});

  const activeCatalog = useMemo(
    () => catalog.filter((c) => c.isActive),
    [catalog],
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const item of activeCatalog) {
      if (item.category?.trim()) set.add(item.category.trim());
    }
    return ["ALL", ...Array.from(set)];
  }, [activeCatalog]);

  const filteredCatalog = useMemo(() => {
    if (selectedCategory === "ALL") return activeCatalog;
    return activeCatalog.filter(
      (item) => (item.category?.trim() || "") === selectedCategory,
    );
  }, [activeCatalog, selectedCategory]);

  const visibleSlips = useMemo(() => {
    const list =
      customerTokens && customerTokens.length > 0
        ? customerTokens
        : lastToken
          ? [lastToken]
          : [];
    return list.filter((t) => t.status !== "DONE" && t.status !== "CANCELLED");
  }, [customerTokens, lastToken]);

  const primarySlip = visibleSlips[0] ?? null;

  const aheadCount = useMemo(() => {
    if (!primarySlip || queueTokens.length === 0) return null;
    const myTime = new Date(primarySlip.createdAt ?? 0).getTime();
    return queueTokens.filter((t) => {
      if (t.id === primarySlip.id) return false;
      if (t.status === "DONE" || t.status === "CANCELLED") return false;
      return new Date(t.createdAt ?? 0).getTime() < myTime;
    }).length;
  }, [primarySlip, queueTokens]);

  useEffect(() => {
    for (const slip of visibleSlips) {
      const prevStatus = previousStatusesRef.current[slip.id];
      const nextStatus = String(slip.status ?? "").toUpperCase();
      if (
        prevStatus &&
        prevStatus !== nextStatus &&
        (nextStatus === "CALLED" || nextStatus === "SERVING")
      ) {
        try {
          navigator.vibrate?.([120, 60, 120]);
        } catch {
          // Vibration API unsupported
        }
      }
      previousStatusesRef.current[slip.id] = nextStatus;
    }
  }, [visibleSlips]);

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

  const selectedCount = useMemo(
    () => selectedItems.reduce((sum, i) => sum + Math.max(1, i.quantity), 0),
    [selectedItems],
  );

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

  const activeStepIndex = primarySlip ? getStepIndex(primarySlip) : 0;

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
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              tenant.isActive
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-rose-500/20 text-rose-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                tenant.isActive ? "animate-pulse bg-emerald-400" : "bg-rose-400"
              }`}
            />
            {tenant.isActive ? "Open" : "Closed"}
          </span>
        </div>
      </div>

      {/* Active Slips + Live Progress Stepper */}
      {visibleSlips.length > 0 && primarySlip && (
        <div className="space-y-3.5 rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-emerald-300">
                  Active Tokens ({visibleSlips.length})
                </h3>
                {aheadCount !== null && (
                  <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[11px] font-medium text-sky-300 ring-1 ring-sky-500/30">
                    {aheadCount === 0
                      ? "You're next!"
                      : `${aheadCount} ahead of you`}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Latest:{" "}
                <strong className="font-mono text-emerald-300">
                  {primarySlip.tokenCode}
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

          {/* Interactive Stepper */}
          <div className="rounded-xl border border-slate-800/90 bg-slate-950/70 p-3">
            <div className="grid grid-cols-4 gap-2">
              {STEPS.map((step, idx) => {
                const completed = idx < activeStepIndex;
                const current = idx === activeStepIndex;
                const status = String(primarySlip.status ?? "").toUpperCase();
                const isProcessing =
                  idx === 3 &&
                  (status === "IN_PREP" || status === "PROCESSING");

                return (
                  <div key={step.key} className="space-y-1.5 text-center">
                    <div className="flex items-center justify-center">
                      <span
                        className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold transition-all ${
                          current || isProcessing
                            ? "animate-pulse bg-emerald-400 text-slate-950 ring-4 ring-emerald-500/25"
                            : completed
                              ? "bg-emerald-500/25 text-emerald-300"
                              : "bg-slate-800 text-slate-500"
                        }`}
                      >
                        {completed ? "✓" : idx + 1}
                      </span>
                    </div>
                    <p
                      className={`text-[10px] font-medium ${
                        current || isProcessing
                          ? "text-emerald-300"
                          : completed
                            ? "text-slate-300"
                            : "text-slate-500"
                      }`}
                    >
                      {isProcessing ? "In Progress" : step.label}
                    </p>
                  </div>
                );
              })}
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
                <div key={slip.id} className="w-72 shrink-0">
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
          {tenant.name} is currently closed.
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
                <option value="Walk-in">Walk-in</option>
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
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                <span>
                  {isOrderQueue ? "Select Menu Items *" : "Select Service"}
                </span>
                {cartTotalMinor > 0 && (
                  <span className="font-semibold text-emerald-400">
                    {selectedCount} item{selectedCount === 1 ? "" : "s"} · ₹
                    {(cartTotalMinor / 100).toFixed(2)}
                  </span>
                )}
              </div>

              {categories.length > 2 && (
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSelectedCategory(cat)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        selectedCategory === cat
                          ? "bg-emerald-500 text-slate-950"
                          : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}

              <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                {filteredCatalog.map((item) => {
                  const qty = quantities[item.id] ?? 0;
                  return (
                    <div
                      key={item.id}
                      className={`space-y-1.5 rounded-xl border p-3 transition-colors ${
                        qty > 0
                          ? "border-emerald-500/50 bg-slate-950"
                          : "border-slate-800 bg-slate-950"
                      }`}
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
