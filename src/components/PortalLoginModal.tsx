import { useState, type FormEvent } from "react";
import {
  changePortalPassword,
  requestPasswordResetOtp,
  resetPortalPasswordWithOtp,
  type AuthSessionResponse,
} from "../api/authApi";
import type { AuthSession, PortalRole, TenantDto } from "../types/api";

interface PortalLoginModalProps {
  targetSurface: "vendor" | "ops";
  tenants: TenantDto[];
  selectedTenantId: string | null;
  onAuthenticated: (session: AuthSession) => void;
  onCancel: () => void;
}

type ModalStep = "LOGIN" | "FORCE_CHANGE" | "RESET_REQUEST" | "RESET_VERIFY";

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(
    /\/+$/,
    "",
  ) || "http://localhost:5009";

export function PortalLoginModal({
  targetSurface,
  tenants,
  selectedTenantId,
  onAuthenticated,
  onCancel,
}: PortalLoginModalProps) {
  const [step, setStep] = useState<ModalStep>("LOGIN");
  const [role, setRole] = useState<PortalRole>(
    targetSurface === "ops" ? "SUPER_ADMIN" : "TENANT_ADMIN",
  );
  const [tenantId, setTenantId] = useState<string>(selectedTenantId ?? "");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  // Forced first-login change
  const [pendingSession, setPendingSession] = useState<AuthSession | null>(
    null,
  );
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Email + mobile OTP reset
  const [resetUsername, setResetUsername] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetMobile, setResetMobile] = useState("");
  const [resetOtp, setResetOtp] = useState("");
  const [resetNewPassword, setResetNewPassword] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);

    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role,
          username: username.trim(),
          password,
          tenantId: role === "SUPER_ADMIN" ? null : tenantId || null,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(
          (err as { message?: string }).message || "Invalid credentials.",
        );
      }

      const data = (await res.json()) as AuthSessionResponse & {
        userId?: string | null;
        UserId?: string | null;
      };
      const session: AuthSession = {
        token: data.token,
        userId: data.userId ?? data.UserId ?? null,
        role: data.role as PortalRole,
        tenantId: data.tenantId,
        displayName: data.displayName,
        canExport: data.canExport,
        assignedCounterIds: data.assignedCounterIds ?? [],
        expiresAt: data.expiresAt,
        mustChangePassword: Boolean(data.mustChangePassword),
      };

      if (session.mustChangePassword) {
        setPendingSession(session);
        setNewPassword("");
        setConfirmPassword("");
        setStep("FORCE_CHANGE");
        setInfo("First-time login detected. Please set a new password.");
        return;
      }

      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleForceChange = async (e: FormEvent) => {
    e.preventDefault();
    if (!pendingSession) return;
    setError(null);

    if (newPassword.trim().length < 6) {
      setError("New password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      await changePortalPassword(pendingSession.token, password, newPassword);
      onAuthenticated({ ...pendingSession, mustChangePassword: false });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update password.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setDevOtpHint(null);
    setBusy(true);

    try {
      const res = await requestPasswordResetOtp({
        username: resetUsername.trim(),
        email: resetEmail.trim(),
        mobileNumber: resetMobile.trim(),
      });
      setInfo(res.message);
      if (res.devOtp) setDevOtpHint(`Dev OTP: ${res.devOtp}`);
      setStep("RESET_VERIFY");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send OTP.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyReset = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);

    try {
      await resetPortalPasswordWithOtp({
        username: resetUsername.trim(),
        otp: resetOtp.trim(),
        newPassword: resetNewPassword,
      });
      setUsername(resetUsername.trim());
      setPassword("");
      setStep("LOGIN");
      setInfo("Password reset complete. Sign in with your new password.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP verification failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900 p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">
          {step === "FORCE_CHANGE"
            ? "Change Temporary Password"
            : step === "RESET_REQUEST" || step === "RESET_VERIFY"
              ? "Reset Portal Password"
              : targetSurface === "ops"
                ? "Super Admin Sign In"
                : "Tenant Portal Sign In"}
        </h2>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-300"
        >
          Cancel
        </button>
      </div>

      {info && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-950/40 px-3 py-2 text-xs text-sky-200">
          {info}
        </div>
      )}
      {devOtpHint && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 font-mono text-xs text-amber-200">
          {devOtpHint}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {step === "LOGIN" && (
        <form onSubmit={handleLogin} className="space-y-3">
          {targetSurface !== "ops" && (
            <>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as PortalRole)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="TENANT_ADMIN">Tenant Admin</option>
                <option value="FRONT_DESK">Receptionist</option>
                <option value="COUNTER_OPERATOR">Counter Operator</option>
              </select>

              <select
                value={tenantId}
                onChange={(e) => setTenantId(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="">Select Business (optional)</option>
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </>
          )}

          <input
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50"
          >
            {busy ? "Signing in..." : "Sign In"}
          </button>

          <button
            type="button"
            onClick={() => {
              setError(null);
              setResetUsername(username);
              setStep("RESET_REQUEST");
            }}
            className="w-full text-center text-xs text-sky-300 hover:underline"
          >
            Forgot password? Reset via Email &amp; Mobile OTP
          </button>
        </form>
      )}

      {step === "FORCE_CHANGE" && (
        <form onSubmit={handleForceChange} className="space-y-3">
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New Password (min 6 chars)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <input
            type="password"
            required
            minLength={6}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Confirm New Password"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50"
          >
            {busy ? "Saving..." : "Update Password & Continue"}
          </button>
        </form>
      )}

      {step === "RESET_REQUEST" && (
        <form onSubmit={handleRequestOtp} className="space-y-3">
          <input
            type="text"
            required
            value={resetUsername}
            onChange={(e) => setResetUsername(e.target.value)}
            placeholder="Admin Username"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <input
            type="email"
            required
            value={resetEmail}
            onChange={(e) => setResetEmail(e.target.value)}
            placeholder="Registered Email"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <input
            type="tel"
            required
            value={resetMobile}
            onChange={(e) => setResetMobile(e.target.value)}
            placeholder="Registered Mobile Number"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50"
          >
            {busy ? "Sending OTP..." : "Send Reset OTP"}
          </button>
          <button
            type="button"
            onClick={() => setStep("LOGIN")}
            className="w-full text-center text-xs text-slate-400 hover:underline"
          >
            Back to Sign In
          </button>
        </form>
      )}

      {step === "RESET_VERIFY" && (
        <form onSubmit={handleVerifyReset} className="space-y-3">
          <input
            type="text"
            required
            value={resetOtp}
            onChange={(e) => setResetOtp(e.target.value)}
            placeholder="6-digit OTP"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white"
          />
          <input
            type="password"
            required
            minLength={6}
            value={resetNewPassword}
            onChange={(e) => setResetNewPassword(e.target.value)}
            placeholder="New Password (min 6 chars)"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50"
          >
            {busy ? "Resetting..." : "Verify OTP & Reset Password"}
          </button>
          <button
            type="button"
            onClick={() => setStep("RESET_REQUEST")}
            className="w-full text-center text-xs text-slate-400 hover:underline"
          >
            Resend OTP
          </button>
        </form>
      )}
    </div>
  );
}
