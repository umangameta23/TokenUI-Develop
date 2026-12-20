import type { TokenDto } from "../../types/api";

interface Props {
  tenantName: string;
  tokens: TokenDto[];
}

export function TvBoardView({ tenantName, tokens }: Props) {
  const serving = tokens.filter(
    (t) => t.status === "SERVING" || t.status === "CALLED",
  );
  const waiting = tokens.filter((t) => t.status === "WAITING");

  return (
    <div className="grid gap-6 rounded-2xl bg-slate-950 p-6 text-white md:grid-cols-2">
      <div>
        <p className="text-xs uppercase tracking-widest text-emerald-400">
          {tenantName} • Now Serving
        </p>
        <div className="mt-4 space-y-3">
          {serving.length === 0 ? (
            <p className="text-slate-500">No active calls</p>
          ) : (
            serving.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-emerald-500/40 bg-emerald-950/50 p-4"
              >
                <p className="text-4xl font-black text-emerald-300">
                  {t.tokenCode}
                </p>
                <p className="text-sm text-slate-300">
                  {t.customerName} — {t.status}
                </p>
              </div>
            ))
          )}
        </div>
      </div>

      <div>
        <p className="text-xs uppercase tracking-widest text-indigo-400">
          Up Next
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {waiting.map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-slate-800 bg-slate-900 px-5 py-3 text-2xl font-bold"
            >
              {t.tokenCode}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
