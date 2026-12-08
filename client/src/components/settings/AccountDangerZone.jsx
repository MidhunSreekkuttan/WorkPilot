import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaExclamationTriangle,
  FaLock,
  FaSpinner,
  FaTimes,
} from "react-icons/fa";
import AxiosInstance, { clearAuthTokens } from "../../configs/AxiosInstance";
import { clearUserIndexedDBCache } from "../../configs/IndexDB";
import { GhostBtn } from "../../configs/UseBtn";
import { extractApiError } from "../../configs/workspaceHelpers";
import { useGlobalUserContext } from "../../context/GlobalUserContext";
import { useMutateApi } from "../../coustom-hooks/UseCallApi";

const AccountDangerZone = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { userData, setUserData } = useGlobalUserContext();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [password, setPassword] = useState("");
  const [modalError, setModalError] = useState("");

  const requiresPassword = userData?.has_usable_password !== false;

  const deactivateMutation = useMutateApi(
    (payload) => AxiosInstance.post("/auth/account/deactivate/", payload),
    {
      onSuccess: () => {
        const uid = userData?.id;
        clearAuthTokens();
        setIsModalOpen(false);
        setUserData(null);
        queryClient.clear();
        void clearUserIndexedDBCache(uid);
        toast.info("Your WorkPilot account has been deactivated.");
        navigate("/login", { replace: true });
      },
      onError: (error) => {
        const message = extractApiError(
          error,
          "Unable to deactivate account. Please verify your details."
        );
        setModalError(message);
        toast.error(message);
      },
    }
  );

  useEffect(() => {
    if (!isModalOpen) return undefined;
    document.body.style.overflow = "hidden";

    const handleEsc = (event) => {
      if (event.key === "Escape" && !deactivateMutation.isPending) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isModalOpen, deactivateMutation.isPending]);

  const handleOpen = () => {
    setConfirmation("");
    setPassword("");
    setModalError("");
    setIsModalOpen(true);
  };

  const handleClose = () => {
    if (deactivateMutation.isPending) return;
    setIsModalOpen(false);
  };

  const handleConfirmDeactivate = (e) => {
    e.preventDefault();
    if (deactivateMutation.isPending) return;

    if (confirmation.trim().toUpperCase() !== "DEACTIVATE") {
      setModalError('Type "DEACTIVATE" to confirm account deactivation.');
      return;
    }

    if (requiresPassword && !password) {
      setModalError("Enter your current password to continue.");
      return;
    }

    setModalError("");
    deactivateMutation.mutate({
      confirmation: confirmation.trim(),
      ...(requiresPassword ? { password } : {}),
    });
  };

  return (
    <>
      <div className="p-4 sm:p-5 rounded-xl bg-error/10 border border-error/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-2">
        <div className="flex items-start gap-3">
          <FaExclamationTriangle className="text-error text-lg shrink-0 mt-0.5" />
          <div>
            <h4 className="text-title-md font-bold text-text-main">
              Deactivate Operator Account
            </h4>
            <p className="text-body-sm text-text-muted mt-0.5">
              Deactivates your WorkPilot sign-in access and removes active
              workspace memberships. Transfer manager ownership of shared
              workspaces first.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleOpen}
          className="w-full sm:w-auto min-h-[42px] px-4 py-2.5 rounded-lg bg-error text-white text-label-md font-semibold hover:opacity-90 active:scale-95 transition-all cursor-pointer shrink-0 text-center"
        >
          Deactivate Account
        </button>
      </div>

      {isModalOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose();
          }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
        >
          <div className="relative w-full max-w-md max-h-[90dvh] flex flex-col bg-panel dark:bg-surface-container border border-outline-variant/50 rounded-2xl shadow-level-3 overflow-hidden">
            <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 border-b border-outline-variant/30 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-error/15 text-error border border-error/30 flex items-center justify-center shrink-0">
                  <FaExclamationTriangle className="text-sm" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-headline-sm font-bold text-text-main">
                    Confirm Deactivation
                  </h3>
                  <p className="text-body-sm text-text-muted">
                    This signs you out immediately and suspends login access.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close confirmation modal"
                onClick={handleClose}
                disabled={deactivateMutation.isPending}
                className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
              >
                <FaTimes />
              </button>
            </div>

            <form
              onSubmit={handleConfirmDeactivate}
              className="flex flex-col flex-1 min-h-0"
            >
              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
              {modalError && (
                <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-xs text-error font-medium">
                  {modalError}
                </div>
              )}

              {requiresPassword && (
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="deactivatePassword"
                    className="text-label-md text-text-main font-semibold"
                  >
                    Current Password
                  </label>
                  <div className="relative">
                    <FaLock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
                    <input
                      id="deactivatePassword"
                      type="password"
                      required
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setModalError("");
                      }}
                      placeholder="Enter your password"
                      className="input-kinetic pl-9"
                    />
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="deactivateConfirmation"
                  className="text-label-md text-text-main font-semibold"
                >
                  Type <span className="font-mono text-error">DEACTIVATE</span> to
                  confirm
                </label>
                <input
                  id="deactivateConfirmation"
                  type="text"
                  required
                  value={confirmation}
                  onChange={(e) => {
                    setConfirmation(e.target.value);
                    setModalError("");
                  }}
                  placeholder="DEACTIVATE"
                  className="input-kinetic font-mono"
                />
              </div>

              </div>

              <div className="shrink-0 px-5 sm:px-6 py-4 border-t border-outline-variant/30 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 bg-panel/95 dark:bg-surface-container">
                <GhostBtn
                  type="button"
                  disabled={deactivateMutation.isPending}
                  onClick={handleClose}
                  text="Cancel"
                  className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                />
                <button
                  type="submit"
                  disabled={
                    deactivateMutation.isPending ||
                    confirmation.trim().toUpperCase() !== "DEACTIVATE"
                  }
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error text-white text-label-md font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-all cursor-pointer"
                >
                  {deactivateMutation.isPending && (
                    <FaSpinner className="text-xs animate-spin" />
                  )}
                  <span>
                    {deactivateMutation.isPending
                      ? "Deactivating..."
                      : "Deactivate Account"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};

export default AccountDangerZone;