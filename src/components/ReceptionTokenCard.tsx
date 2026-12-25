import type { PaymentMethod, TokenDto } from "../types/api";

interface ReceptionTokenCardProps {
  token: TokenDto;
  selectedCounterId: string;
  selectedPaymentMethod: PaymentMethod;
  busy: boolean;
  onViewSlip: (token: TokenDto) => void;
  onValidateToken: (
    tokenId: string,
    payload: {
      isValidated: boolean;
      markPaid?: boolean;
      paymentMethod?: PaymentMethod;
      counterId?: string | null;
    },
  ) => Promise<void> | void;
  onTogglePayment: (tokenId: string, isPaid: boolean) => Promise<void> | void;
}

function formatInrFromMinor(amountMinor: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amountMinor / 100);
}

export function ReceptionTokenCard({
  token,
  selectedCounterId,
  selectedPaymentMethod,
  busy,
  onViewSlip,
  onValidateToken,
  onTogglePayment,
}: ReceptionTokenCardProps) {
  const payableMinor = token.totalMinor ?? token.subtotalMinor ?? 0;
  const verificationLabel = token.isValidated ? "Verified" : "Pending";
  const paymentLabel = token.isPaid ? "Paid" : "Pending";

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold text-emerald-300">
              {token.tokenCode}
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
              Verify: {verificationLabel}
            </span>
            <span
              className={`rounded px-2 py-0.5 text-xs ${
                token.isPaid
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-amber-500/20 text-amber-300"
              }`}
            >
              Payment: {paymentLabel}
            </span>
          </div>

          <p className="text-sm font-medium text-white">
            {token.customerName || "Walk-in Customer"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <p className="text-[11px] uppercase tracking-wide text-slate-400">
              Payable
            </p>
            <p className="text-sm font-semibold text-white">
              {formatInrFromMinor(payableMinor)}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onViewSlip(token)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            View Slip
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            void onValidateToken(token.id, {
              isValidated: true,
              counterId: selectedCounterId || null,
            })
          }
          className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          Verify &amp; Assign
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => void onTogglePayment(token.id, !token.isPaid)}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
        >
          {token.isPaid
            ? "Unmark Paid"
            : `Mark as Paid (${selectedPaymentMethod})`}
        </button>
      </div>
    </div>
  );
}
