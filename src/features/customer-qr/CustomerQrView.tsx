import { useMemo, useState, type FormEvent } from "react";
import { QrCodeCard } from "../../components/QrCodeCard";
import { buildCustomerQrUrl } from "../../utils/qrUrl";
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
  onCreateToken: (payload: {
    customerName: string;
    customerPhoneE164?: string;
    metadata: Record<string, string>;
    items: TokenItemInput[];
  }) => Promise<void> | void;
}

export function CustomerQrView({
  tenant,
  catalog,
  busy,
  lastToken,
  onCreateToken,
}: CustomerQrViewProps) {
  const isOrderQueue = useMemo(() => {
    const mode = String(tenant.mode ?? "").toLowerCase();
    return mode === "order_queue" || mode === "orderqueue";
  }, [tenant.mode]);

  const copy = useMemo(
    () =>
      isOrderQueue
        ? {
            badge: "Order Queue",
            nameLabel: "Customer Name *",
            namePlaceholder: "Enter your name",
            phoneLabel: "Mobile Number (optional)",
            noteLabel: "Order Note / Preference (optional)",
            notePlaceholder: "e.g., Less spicy, no onions, parcel",
            bannerTitle: "ORDER / TOKEN CHECK-IN",
            bannerBody:
              "Generate your order token now. Your order will be prepared in queue and your token number will appear on the display board.",
            cta: "Generate Order Token",
          }
        : {
            badge: "Token Queue",
            nameLabel: "Visitor Name *",
            namePlaceholder: "Enter your name",
            phoneLabel: "Mobile Number (optional)",
            noteLabel: "Reason / Note (optional)",
            notePlaceholder: "e.g., Follow-up, new consultation, report check",
            bannerTitle: "TOKEN CHECK-IN",
            bannerBody:
              "Select your visit type or service if listed, generate your token, and watch the display board for your turn.",
            cta: "Generate Token",
          },
    [isOrderQueue],
  );

  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [showQrModal, setShowQrModal] = useState(false);

  const qrValue = useMemo(
    () => buildCustomerQrUrl(tenant.slug || tenant.id),
    [tenant.slug, tenant.id],
  );

  const activeCatalog = useMemo(
    () => catalog.filter((item) => item.isActive),
    [catalog],
  );

  const selectedItems: TokenItemInput[] = useMemo(() => {
    if (activeCatalog.length === 0) return [];
    return activeCatalog.flatMap((item) => {
      const qty = quantities[item.id] ?? 0;
      if (qty <= 0) return [];
      return [
        {
          skuCode: item.skuCode ?? undefined,
          itemName: item.name,
          quantity: qty,
          unitPriceMinor: item.unitPriceMinor,
        },
      ];
    });
  }, [activeCatalog, quantities]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) return;

    await onCreateToken({
      customerName: customerName.trim(),
      customerPhoneE164: phone.trim() || undefined,
      metadata: note.trim() ? { notes: note.trim() } : {},
      items: selectedItems,
    });

    setNote("");
    setQuantities({});
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex items-center gap-3.5">
          <QrCodeCard value={qrValue} label={tenant.name} size={56} compact />
          <div>
            <h2 className="text-xl font-semibold text-white">{tenant.name}</h2>
            <p className="text-sm text-slate-400">
              {[tenant.city, tenant.postalCode].filter(Boolean).join(" · ") ||
                tenant.slug}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowQrModal((v) => !v)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            {showQrModal ? "Hide QR" : "Show QR"}
          </button>
          <span className="rounded-full bg-sky-500/20 px-3 py-1 text-xs font-medium text-sky-300">
            {copy.badge}
          </span>
        </div>
      </div>

      {showQrModal && (
        <div className="flex justify-center rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <QrCodeCard
            value={qrValue}
            label={tenant.name}
            subtitle="Scan at counter to open check-in"
            size={180}
          />
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5"
      >
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1.5 text-sm">
            <span className="text-slate-300">{copy.nameLabel}</span>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder={copy.namePlaceholder}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-slate-100"
            />
          </label>

          <label className="space-y-1.5 text-sm">
            <span className="text-slate-300">{copy.phoneLabel}</span>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91XXXXXXXXXX"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-slate-100"
            />
          </label>
        </div>

        <label className="block space-y-1.5 text-sm">
          <span className="text-slate-300">{copy.noteLabel}</span>
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={copy.notePlaceholder}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-slate-100"
          />
        </label>

        {activeCatalog.length > 0 && (
          <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <p className="text-xs font-semibold tracking-wide text-amber-300 uppercase">
              {isOrderQueue
                ? "Menu / Today's Items"
                : "Select Visit Type / Service"}
            </p>
            <div className="divide-y divide-slate-800">
              {activeCatalog.map((item) => {
                const qty = quantities[item.id] ?? 0;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-100">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-400">
                        {item.unitPriceMinor > 0
                          ? `₹${(item.unitPriceMinor / 100).toFixed(2)}`
                          : "Check-in option"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [item.id]: Math.max(0, (prev[item.id] ?? 0) - 1),
                          }))
                        }
                        className="h-8 w-8 rounded-lg bg-slate-800 text-slate-200"
                      >
                        -
                      </button>
                      <span className="w-6 text-center text-sm">{qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [item.id]: (prev[item.id] ?? 0) + 1,
                          }))
                        }
                        className="h-8 w-8 rounded-lg bg-slate-800 text-slate-200"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-4">
          <p className="text-xs font-semibold tracking-wide text-sky-300 uppercase">
            {copy.bannerTitle}
          </p>
          <p className="mt-1 text-sm text-slate-300">{copy.bannerBody}</p>
        </div>

        <button
          type="submit"
          disabled={busy || !tenant.isActive}
          className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {busy ? "Generating..." : copy.cta}
        </button>
      </form>

      {lastToken && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-4 text-sm text-emerald-200">
          Token issued:{" "}
          <strong className="font-mono">{lastToken.tokenCode}</strong> (
          {lastToken.status})
        </div>
      )}
    </div>
  );
}
