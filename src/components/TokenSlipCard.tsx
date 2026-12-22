import { useState } from "react";
import type { TokenDto } from "../types/api";

interface TokenSlipCardProps {
  tenantName: string;
  handoffLabel?: string | null;
  token: TokenDto;
  compact?: boolean;
}

function formatRupees(minor: number): string {
  return `₹${(minor / 100).toFixed(2)}`;
}

function formatTokenTime(createdAt?: string): string {
  if (!createdAt) return "";
  const dt = new Date(createdAt);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

export function TokenSlipCard({
  tenantName,
  handoffLabel,
  token,
  compact = false,
}: TokenSlipCardProps) {
  const [copied, setCopied] = useState(false);
  const [showEcoNote, setShowEcoNote] = useState(false);

  const items = token.items ?? [];
  const subtotalMinor =
    token.subtotalMinor ??
    items.reduce(
      (sum, i) => sum + i.unitPriceMinor * Math.max(1, i.quantity),
      0,
    );
  const totalMinor = token.totalMinor ?? subtotalMinor;
  const formattedTime = formatTokenTime(token.createdAt);

  const metaEntries = Object.entries(token.metadata ?? {}).filter(
    ([, v]) => v !== undefined && v !== null && String(v).trim() !== "",
  );

  const buildPlainReceipt = () => {
    const lines = [
      `${tenantName} — KOT / TOKEN SLIP`,
      `Date: ${token.serviceDate}${formattedTime ? ` · ${formattedTime}` : ""}`,
      `Token: ${token.tokenCode} | Status: ${token.status}`,
      `Payment: ${token.isPaid ? "PAID" : "UNPAID"}${token.paymentMethod ? ` (${token.paymentMethod})` : ""} | Counter: ${token.isValidated ? "VERIFIED" : "PENDING"}`,
      `Customer: ${token.customerName}`,
      ...items.map(
        (i) =>
          `- ${i.quantity}x ${i.itemName} (${formatRupees(i.unitPriceMinor * i.quantity)})${i.notes ? ` [${i.notes}]` : ""}`,
      ),
      `Total: ${formatRupees(totalMinor)}`,
      `Thank you for going paperless! Every digital slip helps save trees and reduce waste.`,
    ];
    return lines.join("\n");
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainReceipt());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard permission unavailable
    }
  };

  return (
    <div className="w-full rounded-xl border border-dashed border-slate-600 bg-slate-950 p-3.5 font-mono text-slate-100 shadow-lg transition-colors hover:border-emerald-500/60">
      {/* Header */}
      <div className="border-b border-dashed border-slate-700 pb-2 text-center">
        <p className="text-[10px] uppercase tracking-widest text-emerald-400">
          Digital KOT &amp; Token Slip
        </p>
        <h3 className="mt-0.5 font-sans text-sm font-bold text-white">
          {tenantName}
        </h3>
        <p className="text-[10px] text-slate-400">
          {handoffLabel ?? "Counter / Dispatch"} · {token.serviceDate}
          {formattedTime ? ` · ${formattedTime}` : ""}
        </p>
      </div>

      {/* Token & Badges */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-dashed border-slate-700 py-2">
        <div>
          <span className="text-[10px] text-slate-400">TOKEN</span>
          <div className="text-xl font-black tracking-tight text-emerald-400">
            {token.tokenCode}
          </div>
        </div>

        <div className="flex flex-wrap justify-end gap-1 font-sans text-[10px] font-semibold">
          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-slate-200">
            {token.status}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 ${
              token.isPaid
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-amber-500/20 text-amber-300"
            }`}
          >
            {token.isPaid
              ? `PAID${token.paymentMethod ? ` · ${token.paymentMethod}` : ""}`
              : "UNPAID"}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 ${
              token.isValidated
                ? "bg-sky-500/20 text-sky-300"
                : "bg-slate-800 text-slate-400"
            }`}
          >
            {token.isValidated ? "VERIFIED" : "UNVERIFIED"}
          </span>
        </div>
      </div>

      {/* Guest & Meta */}
      <div className="space-y-0.5 border-b border-dashed border-slate-700 py-2 text-[11px]">
        <div className="flex justify-between">
          <span className="text-slate-400">Guest</span>
          <span className="font-medium text-white">{token.customerName}</span>
        </div>
        {formattedTime && (
          <div className="flex justify-between">
            <span className="text-slate-400">Time</span>
            <span className="text-slate-200">{formattedTime}</span>
          </div>
        )}
        {metaEntries.map(([key, val]) => (
          <div key={key} className="flex justify-between">
            <span className="capitalize text-slate-400">{key}</span>
            <span className="text-slate-200">{String(val)}</span>
          </div>
        ))}
      </div>

      {/* Items */}
      {items.length > 0 && (
        <div className="space-y-1.5 border-b border-dashed border-slate-700 py-2 text-[11px]">
          <div className="grid grid-cols-12 text-[9px] uppercase text-slate-500">
            <span className="col-span-2">Qty</span>
            <span className="col-span-7">Item</span>
            <span className="col-span-3 text-right">Amt</span>
          </div>
          {items.map((item, idx) => (
            <div key={`${item.itemName}-${idx}`} className="space-y-0.5">
              <div className="grid grid-cols-12 items-baseline">
                <span className="col-span-2 font-semibold text-emerald-300">
                  {item.quantity}x
                </span>
                <span className="col-span-7 truncate text-slate-100">
                  {item.itemName}
                </span>
                <span className="col-span-3 text-right text-slate-200">
                  {formatRupees(item.unitPriceMinor * item.quantity)}
                </span>
              </div>
              {item.notes && (
                <p className="pl-6 text-[10px] italic text-amber-300/90">
                  Note: {item.notes}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Total */}
      <div className="flex items-center justify-between py-2 text-xs font-bold">
        <span className="text-slate-300">TOTAL</span>
        <span className="text-sm text-emerald-400">
          {formatRupees(totalMinor)}
        </span>
      </div>

      {/* Actions & Interactive Paperless Footer */}
      <div className="space-y-1.5 border-t border-dashed border-slate-800 pt-2 font-sans">
        <div className="flex items-center justify-between gap-2">
          {!compact ? (
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-medium text-slate-200 transition-colors hover:border-emerald-500/50 hover:bg-slate-800"
            >
              {copied ? "✓ Copied" : "Copy Slip"}
            </button>
          ) : (
            <span className="text-[10px] text-slate-400">
              Show at {handoffLabel ?? "counter"}
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowEcoNote((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
            title="Tap to see our paperless message"
          >
            <span>🌿</span>
            <span>Save Paper · Save Trees</span>
          </button>
        </div>

        {showEcoNote && (
          <p className="rounded-lg border border-emerald-500/20 bg-emerald-950/40 px-2.5 py-1.5 text-center text-[10px] leading-snug text-emerald-200/95">
            Thank you for choosing a digital slip! You just skipped a thermal
            receipt and helped keep our counters cleaner and greener.
          </p>
        )}
      </div>
    </div>
  );
}
