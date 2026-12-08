import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaCheck,
  FaEye,
  FaEyeSlash,
  FaLock,
  FaShieldAlt,
  FaSignOutAlt,
  FaSpinner,
} from "react-icons/fa";
import AxiosInstance, { clearAuthTokens, setAuthTokens } from "../../configs/AxiosInstance";
import { clearUserIndexedDBCache } from "../../configs/IndexDB";
import { PrimaryBtn, SecondaryBtn } from "../../configs/UseBtn";
import { extractApiError } from "../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../context/GlobalUserContext";
import { useMutateApi } from "../../coustom-hooks/UseCallApi";
import AccountDangerZone from "./AccountDangerZone";

const extractFieldErrors = (error) => {
  const data = error?.response?.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  const mapped = {};
  for (const [key, val] of Object.entries(data)) {
    if (Array.isArray(val) && val[0]) {
      mapped[key] = String(val[0]);
    } else if (typeof val === "string") {
      mapped[key] = val;
    }
  }
  return mapped;
};

const SecuritySettings = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { userData, setUserData } = useGlobalUserContext();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});

  const hasPassword = userData?.has_usable_password !== false;

  const changePasswordMutation = useMutateApi(
    (payload) => AxiosInstance.post("/auth/password/change/", payload),
    {
      invalidateKeys: [["user-profile"]],
      onSuccess: (response) => {
        if (response?.data?.access || response?.data?.refresh) {
          setAuthTokens({
            access: response.data.access,
            refresh: response.data.refresh,
          });
        }
        if (response?.data?.user) {
          setUserData(response.data.user);
          queryClient.setQueryData(["user-profile"], {
            data: response.data.user,
          });
        }
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setFieldErrors({});
        toast.success(
          response?.data?.message || "Password updated successfully."
        );
      },
      onError: (error) => {
        setFieldErrors(extractFieldErrors(error));
        toast.error(extractApiError(error, "Unable to update password."));
      },
    }
  );

  const logoutMutation = useMutateApi(
    () => AxiosInstance.post("/auth/logout/"),
    {
      onSuccess: () => {
        const uid = userData?.id;
        clearAuthTokens();
        setUserData(null);
        queryClient.clear();
        void clearUserIndexedDBCache(uid);
        toast.info("Signed out cleanly.");
        navigate("/login", { replace: true });
      },
      onError: (error) => {
        toast.error(extractApiError(error, "Unable to sign out."));
      },
    }
  );

  const clearError = (name) => {
    if (fieldErrors[name] || fieldErrors.detail) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[name];
        delete next.detail;
        return next;
      });
    }
  };

  const handlePasswordSubmit = (e) => {
    e.preventDefault();
    if (changePasswordMutation.isPending) return;

    const errors = {};
    if (hasPassword && !currentPassword) {
      errors.current_password = "Current password is required.";
    }
    if (!newPassword || newPassword.length < 8) {
      errors.new_password = "New password must be at least 8 characters.";
    }
    if (newPassword !== confirmPassword) {
      errors.confirm_password = "New passwords do not match.";
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    changePasswordMutation.mutate({
      ...(hasPassword ? { current_password: currentPassword } : {}),
      new_password: newPassword,
      confirm_password: confirmPassword,
    });
  };

  const inputType = showPasswords ? "text" : "password";

  return (
    <div className="flex flex-col gap-6">
      <div className="border-b border-outline-variant/30 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-headline-sm text-text-main font-bold">
            Security &amp; Account Access
          </h2>
          <p className="text-body-sm text-text-muted mt-0.5">
            {hasPassword
              ? "Update your password, manage session sign-out, or deactivate your account."
              : "Set a WorkPilot password for your Google-linked account or manage access."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPasswords((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-card dark:bg-surface-container-low border border-outline-variant/40 text-text-muted hover:text-text-main transition-colors cursor-pointer"
        >
          {showPasswords ? (
            <>
              <FaEyeSlash className="text-xs" />
              Hide passwords
            </>
          ) : (
            <>
              <FaEye className="text-xs" />
              Show passwords
            </>
          )}
        </button>
      </div>

      {/* Password Form */}
      <form
        onSubmit={handlePasswordSubmit}
        className="flex flex-col gap-4 p-4 sm:p-5 rounded-xl bg-card/40 dark:bg-surface-container-low border border-outline-variant/40"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-title-md font-bold text-text-main">
            {hasPassword ? "Change Password" : "Create Account Password"}
          </h3>
          {!hasPassword && (
            <span className="px-2 py-0.5 rounded-full bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30 text-[10px] font-mono font-semibold">
              GOOGLE SIGN-IN ONLY
            </span>
          )}
        </div>

        {fieldErrors.detail && (
          <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-xs text-error font-medium">
            {fieldErrors.detail}
          </div>
        )}

        <div
          className={`grid grid-cols-1 gap-4 ${
            hasPassword ? "sm:grid-cols-3" : "sm:grid-cols-2"
          }`}
        >
          {hasPassword && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="currentPassword"
                className="text-label-md text-text-main font-semibold"
              >
                Current Password
              </label>
              <div className="relative">
                <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
                <input
                  id="currentPassword"
                  type={inputType}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                    clearError("current_password");
                  }}
                  placeholder="••••••••••••"
                  className="input-kinetic pl-9"
                />
              </div>
              {fieldErrors.current_password && (
                <p className="text-xs text-error">
                  {fieldErrors.current_password}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="newPassword"
              className="text-label-md text-text-main font-semibold"
            >
              New Password
            </label>
            <div className="relative">
              <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
              <input
                id="newPassword"
                type={inputType}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  clearError("new_password");
                }}
                placeholder="Min 8 characters"
                className="input-kinetic pl-9"
              />
            </div>
            {fieldErrors.new_password && (
              <p className="text-xs text-error">{fieldErrors.new_password}</p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="confirmPassword"
              className="text-label-md text-text-main font-semibold"
            >
              Confirm New Password
            </label>
            <div className="relative">
              <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
              <input
                id="confirmPassword"
                type={inputType}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  clearError("confirm_password");
                }}
                placeholder="Repeat password"
                className="input-kinetic pl-9"
              />
            </div>
            {fieldErrors.confirm_password && (
              <p className="text-xs text-error">
                {fieldErrors.confirm_password}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:justify-end pt-1">
          <PrimaryBtn
            type="submit"
            disabled={changePasswordMutation.isPending}
            text={
              changePasswordMutation.isPending
                ? "Updating..."
                : hasPassword
                ? "Update Password"
                : "Set Password"
            }
            icon={
              changePasswordMutation.isPending ? (
                <FaSpinner className="text-xs animate-spin" />
              ) : (
                <FaCheck className="text-xs" />
              )
            }
            position="left"
            className="w-full sm:w-auto px-5 py-2.5 rounded-lg text-label-md justify-center disabled:opacity-55 disabled:cursor-not-allowed"
          />
        </div>
      </form>

      {/* Current Session */}
      <div className="p-4 sm:p-5 rounded-xl bg-card/30 dark:bg-surface-container-low border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-brand-cyan/15 border border-brand-cyan/30 text-brand-cyan flex items-center justify-center shrink-0">
            <FaShieldAlt className="text-base" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-title-md font-bold text-text-main">
                Current Browser Session
              </h3>
              <span className="badge-completed px-2 py-0.5 rounded text-[10px] font-mono">
                HTTPONLY JWT
              </span>
            </div>
            <p className="text-body-sm text-text-muted mt-0.5">
              Signed in as{" "}
              <span className="font-mono text-text-main break-all">
                {userData?.email || "authenticated operator"}
              </span>{" "}
              using secure HttpOnly cookies.
            </p>
          </div>
        </div>

        <SecondaryBtn
          type="button"
          disabled={logoutMutation.isPending}
          onClick={() => logoutMutation.mutate()}
          text={logoutMutation.isPending ? "Signing out..." : "Sign Out"}
          icon={
            logoutMutation.isPending ? (
              <FaSpinner className="text-xs animate-spin" />
            ) : (
              <FaSignOutAlt className="text-xs" />
            )
          }
          position="left"
          className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-lg text-xs justify-center shrink-0 disabled:opacity-55 disabled:cursor-not-allowed"
        />
      </div>

      {/* Account Deactivation */}
      <AccountDangerZone />
    </div>
  );
};

export default SecuritySettings;

