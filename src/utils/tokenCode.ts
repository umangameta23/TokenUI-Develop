export function formatDisplayTokenCode(
  tokenCode: string,
  seedId?: string,
): string {
  const clean = (tokenCode || "T-001").trim().toUpperCase();
  if (clean.includes("-")) {
    const parts = clean.split("-");
    if (parts.length >= 3) return clean;
  }

  const basis = (seedId ?? clean).replace(/[^a-zA-Z0-9]/g, "");
  let hash = 2166136261;
  for (let i = 0; i < basis.length; i++) {
    hash ^= basis.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0)
    .toString(36)
    .toUpperCase()
    .padStart(4, "X")
    .slice(-3);
  return `${clean}-${suffix}`;
}
