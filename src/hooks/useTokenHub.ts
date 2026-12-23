import { useEffect, useRef } from "react";
import * as signalR from "@microsoft/signalr";

interface UseTokenHubOptions {
  tenantId: string | null | undefined;
  onRefresh: () => void;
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

export function useTokenHub({
  tenantId,
  onRefresh,
  pollIntervalMs = 12000,
}: UseTokenHubOptions) {
  const refreshRef = useRef(onRefresh);
  refreshRef.current = onRefresh;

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

    connection.on("TokenCreated", handleEvent);
    connection.on("TokenUpdated", handleEvent);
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
