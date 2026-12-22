import * as signalR from "@microsoft/signalr";
import { API_BASE_URL } from "../api/tokenFlowClient";
import type { TokenDto } from "../types/api";

export function createTokenHubConnection(
  tenantId: string,
  onCreated: (token: TokenDto) => void,
  onUpdated: (token: TokenDto) => void,
) {
  const connection = new signalR.HubConnectionBuilder()
    .withUrl(`${API_BASE_URL}/hubs/tokens`)
    .withAutomaticReconnect()
    .build();

  connection.on("TokenCreated", onCreated);
  connection.on("TokenUpdated", onUpdated);

  connection
    .start()
    .then(() => connection.invoke("JoinTenant", tenantId).catch(() => {}))
    .catch((err) => console.error("SignalR connection error:", err));

  return connection;
}
