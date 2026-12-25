import { useEffect, useRef } from "react";
import * as signalR from "@microsoft/signalr";
import { TokenDto } from "../types/api";

interface UseTokenHubOptions {
  tenantId: string | null | undefined;
  onRefresh: () => void;
  onTokenUpdated?: (patch: Partial<TokenDto> & { id: string }) => void;
  pollIntervalMs?: number;
}

function resolveHubUrl(): string {
  const explicitHub = import.meta.env.VITE_SIGNALR_HUB_URL as
    | string
    | undefined;
  if (explicitHub && explicitHub.trim()) {
    return explicitHub.trim();
  }

  const apiBase =
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
  if (apiBase.trim()) {
    const normalized = apiBase.replace(/\/+$/, "").replace(/\/api$/i, "");
    return `${normalized}/hubs/tokens`;
  }

  return "http://localhost:5009/hubs/tokens";
}

export function normalizeTokenPayload(
  raw: Record<string, unknown> | null | undefined,
): Partial<TokenDto> & { id: string } {
  if (!raw || typeof raw !== "object") {
    return { id: "" };
  }

  const id = (raw.id ?? raw.Id ?? "") as string;
  const patch: Partial<TokenDto> & { id: string } = { id };

  const setIfPresent = <K extends keyof TokenDto>(
    key: K,
    camel: string,
    pascal: string,
    transform?: (val: unknown) => TokenDto[K],
  ) => {
    if (camel in raw || pascal in raw) {
      const value = raw[camel] !== undefined ? raw[camel] : raw[pascal];
      patch[key] = transform ? transform(value) : (value as TokenDto[K]);
    }
  };

  setIfPresent("tenantId", "tenantId", "TenantId");
  setIfPresent("queueId", "queueId", "QueueId");
  setIfPresent("tokenCode", "tokenCode", "TokenCode");
  setIfPresent("status", "status", "Status", (v) =>
    String(v ?? "").toUpperCase(),
  );
  setIfPresent("isPaid", "isPaid", "IsPaid", (v) => Boolean(v));
  setIfPresent("paymentStatus", "paymentStatus", "PaymentStatus");
  setIfPresent("isValidated", "isValidated", "IsValidated", (v) => Boolean(v));
  setIfPresent(
    "verificationStatus",
    "verificationStatus",
    "VerificationStatus",
  );
  setIfPresent("validatedAt", "validatedAt", "ValidatedAt", (v) =>
    v == null ? null : String(v),
  );
  setIfPresent("paymentMethod", "paymentMethod", "PaymentMethod", (v) =>
    v == null ? null : String(v),
  );
  setIfPresent("totalMinor", "totalMinor", "TotalMinor", (v) => Number(v ?? 0));
  setIfPresent("serviceDate", "serviceDate", "ServiceDate", (v) =>
    String(v ?? ""),
  );
  setIfPresent("counterId", "counterId", "CounterId", (v) =>
    v == null ? null : String(v),
  );
  setIfPresent("assignedUserId", "assignedUserId", "AssignedUserId", (v) =>
    v == null ? null : String(v),
  );
  setIfPresent(
    "assignedByUserId",
    "assignedByUserId",
    "AssignedByUserId",
    (v) => (v == null ? null : String(v)),
  );
  setIfPresent("assignedByName", "assignedByName", "AssignedByName", (v) =>
    v == null ? null : String(v),
  );
  setIfPresent("assignedAt", "assignedAt", "AssignedAt", (v) =>
    v == null ? null : String(v),
  );

  return patch;
}

export function useTokenHub({
  tenantId,
  onRefresh,
  onTokenUpdated,
  pollIntervalMs = 12000,
}: UseTokenHubOptions) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

  const tokenUpdatedRef = useRef(onTokenUpdated);
  tokenUpdatedRef.current = onTokenUpdated;

  useEffect(() => {
    if (!tenantId) return;

    let cancelled = false;
    const hubUrl = resolveHubUrl();

    const connection = new signalR.HubConnectionBuilder()
      .withUrl(hubUrl, {
        withCredentials: true,
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000])
      .configureLogging(signalR.LogLevel.Warning)
      .build();

    const handleEvent = () => {
      if (!cancelled) {
        refreshRef.current();
      }
    };

    const handleTokenUpdated = (raw: unknown) => {
      if (cancelled) return;
      if (raw && typeof raw === "object" && tokenUpdatedRef.current) {
        const patch = normalizeTokenPayload(raw as Record<string, unknown>);
        if (patch.id) {
          tokenUpdatedRef.current(patch);
        }
      }
      refreshRef.current();
    };

    connection.on("TokenCreated", handleEvent);
    connection.on("TokenUpdated", handleTokenUpdated);
    connection.on("TokenSequenceReset", handleEvent);

    connection.onreconnected(async () => {
      if (cancelled) return;
      try {
        await connection.invoke("JoinTenantGroup", tenantId);
      } catch {
        // Hub may auto-join in OnConnectedAsync
      }
      refreshRef.current();
    });

    void (async () => {
      try {
        await connection.start();
        if (cancelled) return;
        try {
          await connection.invoke("JoinTenantGroup", tenantId);
        } catch {
          // Optional hub method
        }
      } catch {
        // Fallback polling below keeps UI fresh if SignalR is unreachable
      }
    })();

    const pollId =
      pollIntervalMs > 0
        ? window.setInterval(() => {
            if (!cancelled) {
              refreshRef.current();
            }
          }, pollIntervalMs)
        : undefined;

    return () => {
      cancelled = true;
      if (pollId !== undefined) {
        window.clearInterval(pollId);
      }
      void connection.stop().catch(() => {});
    };
  }, [tenantId, pollIntervalMs]);
}
