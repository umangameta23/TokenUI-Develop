const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(
    /\/+$/,
    "",
  ) || "http://localhost:5009";

export interface AuthSessionResponse {
  token: string;
  role: string;
  tenantId: string | null;
  displayName: string;
  canExport: boolean;
  assignedCounterIds: string[];
  expiresAt: string;
  mustChangePassword?: boolean;
}

export interface EnrollTenantAdminPayload {
  username: string;
  password: string;
  displayName?: string;
  email?: string;
  mobileNumber?: string;
  mustChangePassword?: boolean;
}

async function parseError(res: Response, fallback: string): Promise<never> {
  const body = await res.json().catch(() => ({}));
  throw new Error((body as { message?: string }).message || fallback);
}

export async function enrollTenantAdmin(
  tenantId: string,
  authToken: string,
  payload: EnrollTenantAdminPayload,
): Promise<{
  tenantId: string;
  username: string;
  email?: string | null;
  mobileNumber?: string | null;
  mustChangePassword: boolean;
}> {
  const res = await fetch(`${API_BASE}/api/tenants/${tenantId}/admin-account`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({
      ...payload,
      mustChangePassword: payload.mustChangePassword ?? true,
    }),
  });
  if (!res.ok) await parseError(res, "Failed to save tenant admin account.");
  return res.json();
}

export async function changePortalPassword(
  authToken: string,
  currentPassword: string,
  newPassword: string,
): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/change-password`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!res.ok) await parseError(res, "Failed to change password.");
  return res.json();
}

export async function requestPasswordResetOtp(payload: {
  username: string;
  email: string;
  mobileNumber: string;
}): Promise<{ message: string; expiresAt?: string; devOtp?: string | null }> {
  const res = await fetch(`${API_BASE}/api/auth/request-password-reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) await parseError(res, "Failed to request OTP.");
  return res.json();
}

export async function resetPortalPasswordWithOtp(payload: {
  username: string;
  otp: string;
  newPassword: string;
}): Promise<{ message: string }> {
  const res = await fetch(`${API_BASE}/api/auth/reset-password`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) await parseError(res, "Invalid or expired OTP.");
  return res.json();
}
