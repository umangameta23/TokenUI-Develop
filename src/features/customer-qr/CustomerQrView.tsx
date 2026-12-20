import { useMemo, useState } from "react";
import type {
  CatalogItemDto,
  TenantDto,
  TokenDto,
  TokenItemInput,
} from "../../types/api";

interface Props {
  tenant: TenantDto;
  catalog: CatalogItemDto[];
  busy: boolean;
  lastToken: TokenDto | null;
  onCreateToken: (payload: {
    customerName: string;
    customerPhoneE164?: string;
    metadata: Record<string, string>;
    items: TokenItemInput[];
  }) => Promise<void>;
}

export function CustomerQrView({
  tenant,
  catalog,
  busy,
  lastToken,
  onCreateToken,
}: Props) {
  const isOrderQueue = tenant.mode === "order_queue";

  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  const updateQty = (itemId: string, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[itemId] ?? 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[itemId];
        return copy;
      }
      return { ...prev, [itemId]: next };
    });
  };

  const selectedItems = useMemo(() => {
    if (!isOrderQueue) return [];
    return catalog
      .filter((item) => (quantities[item.id] ?? 0) > 0)
      .map((item) => ({
        item,
        quantity: quantities[item.id],
      }));
  }, [catalog, quantities, isOrderQueue]);

  const totalMinor = useMemo(
    () =>
      selectedItems.reduce(
        (sum, entry) => sum + entry.item.unitPriceMinor * entry.quantity,
        0,
      ),
    [selectedItems],
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) return;
    if (isOrderQueue && selectedItems.length === 0) return;

    const items: TokenItemInput[] = selectedItems.map(({ item, quantity }) => ({
      catalogItemId: item.id,
      itemName: item.name,
      quantity,
      unitPriceMinor: item.unitPriceMinor,
    }));

    await onCreateToken({
      customerName: customerName.trim(),
      customerPhoneE164: phone.trim() || undefined,
      metadata: notes.trim() ? { notes: notes.trim() } : {},
      items,
    });

    setNotes("");
    setQuantities({});
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {/* Tenant Header */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-black text-white">{tenant.name}</h1>
            <p className="mt-0.5 text-xs text-slate-400">
              {[tenant.locality, tenant.city, tenant.postalCode]
                .filter(Boolean)
                .join(" • ")}
            </p>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              isOrderQueue
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-sky-500/20 text-sky-300"
            }`}
          >
            {isOrderQueue ? "Order Queue" : "Token Queue"}
          </span>
        </div>
        {tenant.handoffTarget && (
          <p className="mt-2 text-xs text-slate-300">
            Station / Desk:{" "}
            <span className="font-semibold text-white">
              {tenant.handoffTarget}
            </span>
          </p>
        )}
      </div>

      {/* Generated Token Confirmation */}
      {lastToken && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/40 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Your Token
              </p>
              <p className="mt-1 text-4xl font-black tracking-tight text-white">
                {lastToken.tokenCode}
              </p>
            </div>
            <span className="rounded-xl border border-emerald-500/30 bg-slate-950 px-3 py-1.5 text-xs font-bold text-emerald-300">
              {lastToken.status}
            </span>
          </div>

          <p className="mt-3 text-sm text-slate-200">
            {isOrderQueue
              ? "Show this token at the counter to confirm your order and pickup."
              : "Please wait for the receptionist to validate your arrival and call your number."}
          </p>

          {isOrderQueue && (lastToken.items?.length ?? 0) > 0 && (
            <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
              {(lastToken.items ?? []).map((it, idx) => (
                <div
                  key={`${it.itemName}-${idx}`}
                  className="flex justify-between text-xs text-slate-200"
                >
                  <span>
                    {it.quantity}× {it.itemName}
                  </span>
                  <span className="font-semibold text-emerald-300">
                    ₹{((it.unitPriceMinor * it.quantity) / 100).toFixed(2)}
                  </span>
                </div>
              ))}
              <div className="flex justify-between border-t border-slate-800 pt-2 text-sm font-bold text-white">
                <span>Total</span>
                <span>₹{(lastToken.totalMinor / 100).toFixed(2)}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              {isOrderQueue ? "Customer Name *" : "Patient / Visitor Name *"}
            </label>
            <input
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder={
                isOrderQueue ? "Enter your name" : "Enter patient name"
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Mobile Number (optional)
            </label>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91XXXXXXXXXX"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-300">
            {isOrderQueue
              ? "Order Note (optional)"
              : "Visit Reason / Note (optional)"}
          </label>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={
              isOrderQueue
                ? "e.g., Less spicy, separate bag"
                : "e.g., Follow-up, General checkup"
            }
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
        </div>

        {isOrderQueue ? (
          /* Large scrollable item box for Order Queue */
          <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-950 p-4">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Select Items ({catalog.length})
              </p>
              {selectedItems.length > 0 && (
                <span className="text-xs font-bold text-white">
                  {selectedItems.reduce((s, i) => s + i.quantity, 0)} selected •
                  ₹{(totalMinor / 100).toFixed(2)}
                </span>
              )}
            </div>

            {catalog.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-400">
                No active items found for this vendor yet.
              </p>
            ) : (
              <div className="max-h-[26rem] space-y-2.5 overflow-y-auto pr-1">
                {catalog.map((item) => {
                  const qty = quantities[item.id] ?? 0;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                        qty > 0
                          ? "border-emerald-500/60 bg-emerald-950/25"
                          : "border-slate-800 bg-slate-900"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-base font-bold text-white">
                          {item.name}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                          {item.category && <span>{item.category}</span>}
                          {item.skuCode && (
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                              {item.skuCode}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-bold text-emerald-300">
                          ₹{(item.unitPriceMinor / 100).toFixed(2)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateQty(item.id, -1)}
                          disabled={qty === 0}
                          className="h-9 w-9 rounded-lg border border-slate-700 bg-slate-800 text-lg font-bold text-white hover:bg-slate-700 disabled:opacity-40"
                        >
                          −
                        </button>
                        <span className="w-6 text-center text-sm font-bold text-white">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(item.id, 1)}
                          className="h-9 w-9 rounded-lg bg-emerald-500 text-lg font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* Minimal Check-in Card for Token Queue (Clinics / Desks) */
          <div className="rounded-2xl border border-sky-500/30 bg-sky-950/20 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-sky-400">
              Clinic / Token Check-in
            </p>
            <p className="mt-1 text-sm text-slate-200">
              Generate your token now. Once generated, the receptionist will
              confirm your arrival and your number will be called on the display
              board.
            </p>
          </div>
        )}

        <button
          type="submit"
          disabled={
            busy ||
            !customerName.trim() ||
            (isOrderQueue && selectedItems.length === 0)
          }
          className="w-full rounded-xl bg-emerald-400 py-3 text-sm font-black text-slate-950 hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy
            ? "Generating Token..."
            : isOrderQueue
              ? `Place Order & Generate Token${
                  totalMinor > 0 ? ` (₹${(totalMinor / 100).toFixed(2)})` : ""
                }`
              : "Generate Token"}
        </button>
      </form>
    </div>
  );
}
