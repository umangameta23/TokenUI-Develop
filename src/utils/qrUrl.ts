export function buildCustomerQrUrl(tenantSlugOrId: string): string {
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set("tenant", tenantSlugOrId);
  url.searchParams.set("view", "customer");
  return url.toString();
}
