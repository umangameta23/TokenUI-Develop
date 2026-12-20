import { useMemo, useState } from "react";
import type {
  DailyWrapUpDto,
  TenantDto,
  TokenDto,
  TokenStatus,
} from "../../types/api";

interface Props {
  tenant: TenantDto;
  tokens: TokenDto[];
  wrapUp: DailyWrapUpDto | null;
  busy: boolean;
  onUpdateStatus: (tokenId: string, status: TokenStatus) => Promise<void>;
  onRunWrapUp: () => Promise<void>;
}

const STATUS_BADGE: Record<string, string> = {
  WAITING: "bg-amber-500/20 text-amber-300 border-amber-500/40",
  CONFIRMED: "bg-sky-500/20 text-sky-300 border-sky-500/40",
  IN_PREP: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
  CALLED: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
  SERVING: "bg-cyan-500/20 text-cyan-300 border-cyan-500/40",
  DONE: "bg-slate-700/60 text-slate-300 border-slate-600",
  CANCELLED: "bg-rose-500/20 text-rose-300 border-rose-500/40",
};

export function TenantPortalView({
  tenant,
  tokens,
  wrapUp,
  busy,
  onUpdateStatus,
  onRunWrapUp,
}: Props) {
  const isOrderQueue = tenant.mode === "order_queue";
  const [filter, setFilter] = useState<"active" | "done" | "all">("active");

  const filteredTokens = useMemo(() => {
    if (filter === "all") return tokens;
    if (filter === "done") {
      return tokens.filter(
        (t) => t.status === "DONE" || t.status === "CANCELLED",
      );
    }
    return tokens.filter(
      (t) => t.status !== "DONE" && t.status !== "CANCELLED",
    );
  }, [tokens, filter]);

  const counts = useMemo(() => {
    const waiting = tokens.filter((t) => t.status === "WAITING").length;
    const active = tokens.filter(
      (t) => t.status !== "DONE" && t.status !== "CANCELLED",
    ).length;
    const done = tokens.filter((t) => t.status === "DONE").length;
    return { waiting, active, done };
  }, [tokens]);

  return (
    <div className="space-y-5">
      {/* Header + Wrap-Up Action */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-black text-white">{tenant.name}</h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isOrderQueue
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "bg-sky-500/20 text-sky-300"
              }`}
            >
              {isOrderQueue ? "Order Queue" : "Token Queue"}
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Handoff / Desk:{" "}
            <span className="font-semibold text-slate-200">
              {tenant.handoffTarget ||
                (isOrderQueue ? "Counter / Kitchen" : "Reception Desk")}
            </span>
            {" • "}
            {counts.waiting} waiting • {counts.active} active • {counts.done}{" "}
            done
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void onRunWrapUp()}
          className="rounded-xl border border-emerald-400/50 bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {busy ? "Wrapping..." : "Run Daily Wrap-Up"}
        </button>
      </div>

      {/* Daily Wrap-Up Summary Card */}
      {wrapUp && (
        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              {isOrderQueue ? "Total Orders" : "Total Patients"}
            </p>
            <p className="mt-1 text-2xl font-black text-white">
              {wrapUp.totalTokens}
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-500/30 bg-slate-900 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              Completed
            </p>
            <p className="mt-1 text-2xl font-black text-emerald-300">
              {wrapUp.completedTokens}
            </p>
          </div>
          <div className="rounded-2xl border border-rose-500/30 bg-slate-900 p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-rose-400">
              Cancelled
            </p>
            <p className="mt-1 text-2xl font-black text-rose-300">
              {wrapUp.cancelledTokens}
            </p>
          </div>
          {isOrderQueue ? (
            <div className="rounded-2xl border border-amber-500/30 bg-slate-900 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                Total Amount
              </p>
              <p className="mt-1 text-2xl font-black text-amber-300">
                ₹{(wrapUp.totalAmountMinor / 100).toFixed(2)}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-sky-500/30 bg-slate-900 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                Pending / Other
              </p>
              <p className="mt-1 text-2xl font-black text-sky-300">
                {Math.max(
                  0,
                  wrapUp.totalTokens -
                    wrapUp.completedTokens -
                    wrapUp.cancelledTokens,
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(["active", "done", "all"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`rounded-xl border px-3.5 py-1.5 text-xs font-bold capitalize transition ${
              filter === tab
                ? "border-emerald-400 bg-emerald-500 text-slate-950"
                : "border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Token / Order Queue List */}
      {filteredTokens.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
          No {filter === "all" ? "" : filter} tokens right now.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredTokens.map((token) => {
            const badgeStyle =
              STATUS_BADGE[token.status] ??
              "bg-slate-800 text-slate-200 border-slate-700";

            return (
              <div
                key={token.id}
                className="rounded-2xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xl font-black text-white">
                        {token.tokenCode}
                      </span>
                      <span
                        className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${badgeStyle}`}
                      >
                        {token.status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-200">
                      {token.customerName}
                      {token.customerPhoneE164 && (
                        <span className="ml-2 text-xs font-normal text-slate-400">
                          {token.customerPhoneE164}
                        </span>
                      )}
                    </p>
                    {(() => {
                      const note =
                        token.metadata && typeof token.metadata === "object"
                          ? (token.metadata as Record<string, unknown>).notes
                          : undefined;
                      return note ? (
                        <p className="mt-0.5 text-xs text-slate-400">
                          Note: {String(note)}
                        </p>
                      ) : null;
                    })()}
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap gap-2">
                    {isOrderQueue ? (
                      <>
                        {token.status === "WAITING" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateStatus(token.id, "IN_PREP")
                            }
                            className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50"
                          >
                            Confirm & Send to Prep
                          </button>
                        )}
                        {(token.status === "WAITING" ||
                          token.status === "IN_PREP") && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateStatus(token.id, "CALLED")
                            }
                            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                          >
                            Ready / Call
                          </button>
                        )}
                        {token.status === "CALLED" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateStatus(token.id, "DONE")
                            }
                            className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                          >
                            Handed Over (Done)
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {token.status === "WAITING" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateStatus(token.id, "CONFIRMED")
                            }
                            className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                          >
                            Validate Arrival
                          </button>
                        )}
                        {(token.status === "WAITING" ||
                          token.status === "CONFIRMED") && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateStatus(token.id, "CALLED")
                            }
                            className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                          >
                            Call Number
                          </button>
                        )}
                        {token.status === "CALLED" && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateStatus(token.id, "SERVING")
                            }
                            className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                          >
                            Start Consultation
                          </button>
                        )}
                        {(token.status === "CALLED" ||
                          token.status === "SERVING") && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void onUpdateStatus(token.id, "DONE")
                            }
                            className="rounded-lg bg-slate-200 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-white disabled:opacity-50"
                          >
                            Mark Done
                          </button>
                        )}
                      </>
                    )}

                    {token.status !== "DONE" &&
                      token.status !== "CANCELLED" && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onUpdateStatus(token.id, "CANCELLED")
                          }
                          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      )}
                  </div>
                </div>

                {/* Itemized Order Box (order_queue only) */}
                {isOrderQueue && (token.items?.length ?? 0) > 0 && (
                  <div className="mt-3 space-y-1.5 rounded-xl border border-slate-800 bg-slate-950 p-3">
                    {(token.items ?? []).map((it, idx) => (
                      <div
                        key={`${it.itemName}-${idx}`}
                        className="flex justify-between text-xs text-slate-200"
                      >
                        <span>
                          {it.quantity}× {it.itemName}
                        </span>
                        <span className="font-semibold text-emerald-300">
                          ₹
                          {((it.unitPriceMinor * it.quantity) / 100).toFixed(2)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between border-t border-slate-800 pt-2 text-xs font-bold text-white">
                      <span>Order Total</span>
                      <span>₹{(token.totalMinor / 100).toFixed(2)}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
