import type { BusinessMode, PortalRole } from "../types/api";

export function isOrderMode(mode?: string | null): boolean {
  const m = String(mode ?? "").toLowerCase();
  return m === "order_queue" || m === "orderqueue";
}

export function getRoleLabels(mode?: string | null) {
  if (isOrderMode(mode)) {
    return {
      frontDeskLabel: "Reception / Counter",
      fulfillmentLabel: "Kitchen / Prep",
      fulfillmentActionDone: "Served / Done",
      defaultHandoff: "Pickup Counter",
    };
  }
  return {
    frontDeskLabel: "Receptionist",
    fulfillmentLabel: "Doctors / Cabin",
    fulfillmentActionDone: "Consulted / Done",
    defaultHandoff: "Reception Desk",
  };
}

export function formatPortalRole(
  role: PortalRole,
  mode?: string | null,
): string {
  const labels = getRoleLabels(mode);
  if (role === "SUPER_ADMIN") return "Super Admin";
  if (role === "TENANT_ADMIN") return "Tenant Admin";
  if (role === "FRONT_DESK") return labels.frontDeskLabel;
  return labels.fulfillmentLabel;
}
