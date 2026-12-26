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

function sanitizeFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "token"
  );
}

export function TokenSlipCard({
  tenantName,
  handoffLabel,
  token,
  compact = false,
}: TokenSlipCardProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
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

  const handleDownloadSlip = () => {
    setDownloading(true);
    try {
      const width = 520;
      const itemLinesHeight = items.reduce(
        (acc, item) => acc + (item.notes ? 44 : 28),
        0,
      );
      const height = 410 + metaEntries.length * 24 + itemLinesHeight;

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#090d16";
      ctx.fillRect(0, 0, width, height);

      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(18, 18, width - 36, height - 36);
      ctx.setLineDash([]);

      let y = 58;
      ctx.textAlign = "center";
      ctx.fillStyle = "#34d399";
      ctx.font = "700 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText("DIGITAL KOT & TOKEN SLIP", width / 2, y);

      y += 30;
      ctx.fillStyle = "#ffffff";
      ctx.font = "700 24px system-ui, -apple-system, sans-serif";
      ctx.fillText(tenantName, width / 2, y);

      y += 22;
      ctx.fillStyle = "#94a3b8";
      ctx.font = "400 13px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(
        `${handoffLabel ?? "Counter / Dispatch"} · ${token.serviceDate}${formattedTime ? ` · ${formattedTime}` : ""}`,
        width / 2,
        y,
      );

      y += 24;
      ctx.strokeStyle = "#1e293b";
      ctx.beginPath();
      ctx.moveTo(36, y);
      ctx.lineTo(width - 36, y);
      ctx.stroke();

      y += 42;
      ctx.fillStyle = "#34d399";
      ctx.font = "900 38px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(String(token.tokenCode), width / 2, y);

      y += 26;
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "600 13px system-ui, -apple-system, sans-serif";
      ctx.fillText(
        `${token.status}  ·  ${token.isPaid ? `PAID${token.paymentMethod ? ` (${token.paymentMethod})` : ""}` : "UNPAID"}  ·  ${token.isValidated ? "VERIFIED" : "UNVERIFIED"}`,
        width / 2,
        y,
      );

      y += 24;
      ctx.beginPath();
      ctx.moveTo(36, y);
      ctx.lineTo(width - 36, y);
      ctx.stroke();

      ctx.textAlign = "left";
      const drawRow = (label: string, value: string) => {
        y += 24;
        ctx.fillStyle = "#94a3b8";
        ctx.font = "400 14px system-ui, -apple-system, sans-serif";
        ctx.fillText(label, 40, y);

        ctx.textAlign = "right";
        ctx.fillStyle = "#f8fafc";
        ctx.font = "600 14px system-ui, -apple-system, sans-serif";
        ctx.fillText(value, width - 40, y);
        ctx.textAlign = "left";
      };

      drawRow("Guest", token.customerName || "Walk-in");
      for (const [k, v] of metaEntries) {
        drawRow(k.charAt(0).toUpperCase() + k.slice(1), String(v));
      }

      if (items.length > 0) {
        y += 18;
        ctx.strokeStyle = "#1e293b";
        ctx.beginPath();
        ctx.moveTo(36, y);
        ctx.lineTo(width - 36, y);
        ctx.stroke();

        for (const item of items) {
          y += 28;
          ctx.fillStyle = "#f1f5f9";
          ctx.font = "500 14px ui-monospace, SFMono-Regular, Menlo, monospace";
          ctx.fillText(`${item.quantity}x ${item.itemName}`, 40, y);

          ctx.textAlign = "right";
          ctx.fillText(
            formatRupees(item.unitPriceMinor * item.quantity),
            width - 40,
            y,
          );
          ctx.textAlign = "left";

          if (item.notes) {
            y += 16;
            ctx.fillStyle = "#fcd34d";
            ctx.font = "italic 12px system-ui, -apple-system, sans-serif";
            ctx.fillText(`Note: ${item.notes}`, 56, y);
          }
        }
      }

      y += 22;
      ctx.strokeStyle = "#334155";
      ctx.beginPath();
      ctx.moveTo(36, y);
      ctx.lineTo(width - 36, y);
      ctx.stroke();

      y += 32;
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "700 16px system-ui, -apple-system, sans-serif";
      ctx.fillText("TOTAL", 40, y);

      ctx.textAlign = "right";
      ctx.fillStyle = "#34d399";
      ctx.font = "800 20px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillText(formatRupees(totalMinor), width - 40, y);

      y += 42;
      ctx.textAlign = "center";
      ctx.fillStyle = "#6ee7b7";
      ctx.font = "500 12px system-ui, -apple-system, sans-serif";
      ctx.fillText("Paperless slip · Thank you for saving trees", width / 2, y);

      const url = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.download = `${sanitizeFilename(tenantName)}-${sanitizeFilename(token.tokenCode)}-slip.png`;
      link.href = url;
      link.click();
    } finally {
      window.setTimeout(() => setDownloading(false), 500);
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDownloadSlip}
              disabled={downloading}
              className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {downloading ? "Saving..." : "↓ Download Slip"}
            </button>
            {!compact && (
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-[10px] font-medium text-slate-200 transition-colors hover:border-emerald-500/50 hover:bg-slate-800"
              >
                {copied ? "✓ Copied" : "Copy Slip"}
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowEcoNote((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
            title="Tap to see our paperless message"
          >
            <span>🌿</span>
            <span>Paperless</span>
          </button>
        </div>

        {showEcoNote && (
          <p className="rounded-lg border border-emerald-500/20 bg-emerald-950/40 px-2.5 py-1.5 text-center text-[10px] leading-snug text-emerald-200/95">
            Thank you for choosing a digital slip! Every digital token saves
            paper and keeps counters moving faster.
          </p>
        )}
      </div>
    </div>
  );
}
