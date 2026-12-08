import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaExclamationCircle,
  FaKey,
  FaLink,
  FaSpinner,
  FaTimes,
} from "react-icons/fa";
import AxiosInstance from "../configs/AxiosInstance";
import { GhostBtn, SecondaryBtn } from "../configs/UseBtn";
import {
  extractApiError,
  getWorkspaceInvalidationKeys,
  syncWorkspaceCaches,
} from "../configs/workspaceHelpers";
import { useMutateApi } from "../coustom-hooks/UseCallApi";

const extractInviteToken = (rawValue) => {
  const cleaned = String(rawValue || "")
    .trim()
    .replace(/^['"]|['"]$/g, "");
  if (!cleaned) return "";

  if (/^https?:\/\//i.test(cleaned) || cleaned.includes("token=")) {
    try {
      const parsed = new URL(
        /^https?:\/\//i.test(cleaned) ? cleaned : `https://placeholder.local/${cleaned.replace(/^\/+/, "")}`
      );
      const queryToken =
        parsed.searchParams.get("token") || parsed.searchParams.get("invite");
      if (queryToken) return queryToken.trim();

      const segments = parsed.pathname.split("/").filter(Boolean);
      const joinIndex = segments.indexOf("join");
      if (joinIndex !== -1 && segments[joinIndex + 1]) {
        return segments[joinIndex + 1].trim();
      }
    } catch {
      const tokenMatch = /[?&](?:token|invite)=([^&#\s]+)/i.exec(cleaned);
      if (tokenMatch?.[1]) return decodeURIComponent(tokenMatch[1]).trim();
    }
  }

  return cleaned;
};

const getInitials = (name) => {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  if (parts.length === 1 && parts[0].length > 0) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return "WP";
};

const JoinWorkSpace = ({ setActiveModal }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const redirectTimerRef = useRef(null);

  // Join Workspace Form State
  const [inviteCode, setInviteCode] = useState("");
  const [joinStatus, setJoinStatus] = useState("idle"); // "idle" | "loading" | "connecting"
  const [submitError, setSubmitError] = useState("");
  const [previewResult, setPreviewResult] = useState({
    token: "",
    status: "idle", // "valid" | "error"
    data: null,
    error: "",
  });

  const extractedToken = extractInviteToken(inviteCode);
  const canPreviewToken = extractedToken.length >= 6;

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) {
        clearTimeout(redirectTimerRef.current);
      }
    };
  }, []);

  // Verify and preview the pasted invitation token when entered.
  useEffect(() => {
    if (!canPreviewToken) {
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const { data } = await AxiosInstance.get(
          "/workspace-invitations/preview/",
          {
            params: { token: extractedToken },
            signal: controller.signal,
          }
        );
        setPreviewResult({
          token: extractedToken,
          status: "valid",
          data,
          error: "",
        });
      } catch (error) {
        if (controller.signal.aborted || error?.code === "ERR_CANCELED") return;
        setPreviewResult({
          token: extractedToken,
          status: "error",
          data: null,
          error: extractApiError(
            error,
            "This invitation is invalid or has expired."
          ),
        });
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [canPreviewToken, extractedToken]);

  const previewState = !canPreviewToken
    ? { status: "idle", data: null, error: "" }
    : previewResult.token !== extractedToken
      ? { status: "loading", data: null, error: "" }
      : previewResult;

  const acceptInviteMutation = useMutateApi(
    (token) => AxiosInstance.post("/workspace-invitations/accept/", { token }),
    {
      invalidateKeys: (response) => [
        ...getWorkspaceInvalidationKeys(response?.data?.workspace?.id, {
          includeNotifications: true,
          includeSocial: true,
        }),
        ["workspace-invitations"],
      ],
      onSuccess: async (response) => {
        const payload = response?.data || {};
        const joinedWorkspace = payload.workspace;

        await syncWorkspaceCaches(queryClient, joinedWorkspace, payload.role, {
          workspaceSummary: payload.workspace_dashboard || null,
          skipInvalidate: true,
        });

        const keysToInvalidate = [
          ["workspace"],
          ["workspace-dashboard"],
          ["dashboard"],
          ["friends"],
          ["friends-discover"],
          ["notifications-feed"],
          ["notifications-unread-count"],
          ["my-workspace-invitations"],
          ["workspace-invitations"],
        ];
        if (joinedWorkspace?.id) {
          const wsId = String(joinedWorkspace.id);
          keysToInvalidate.push(
            ["workspace-overview", wsId],
            ["workspace-members", wsId],
            ["workspace-invitations", wsId]
          );
        }
        keysToInvalidate.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "all",
          });
        });

        setJoinStatus("connecting");
        toast.success(
          payload.message || "You successfully joined the workspace."
        );

        redirectTimerRef.current = setTimeout(() => {
          setActiveModal(null);
          if (joinedWorkspace?.id) {
            navigate(`/work-space/${joinedWorkspace.id}`);
          } else {
            navigate("/work-space");
          }
        }, 350);
      },
      onError: (error) => {
        const message = extractApiError(
          error,
          "Unable to accept invitation. Check the token and try again."
        );
        setSubmitError(message);
        setJoinStatus("idle");
        toast.error(message);
      },
    }
  );

  const isBusy = joinStatus !== "idle";

  const handleClose = () => {
    if (isBusy) return;
    setActiveModal(null);
  };

  const handleJoinSubmit = (e) => {
    e.preventDefault();
    if (isBusy) return;

    if (!extractedToken) {
      setSubmitError("Please enter your invitation token.");
      return;
    }

    setSubmitError("");
    setJoinStatus("loading");
    acceptInviteMutation.mutate(extractedToken);
  };

  const handlePasteCode = async () => {
    if (isBusy) return;
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setSubmitError("");
        setInviteCode(text.trim());
      }
    } catch {
      toast.info("Clipboard access blocked—paste your token with Ctrl+V.");
    }
  };

  const previewWorkspace = previewState.data?.workspace;

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md transition-opacity duration-200"
    >
      <div className="relative w-full max-w-lg max-h-[90dvh] bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Glow Corner */}
        <div className="absolute -top-16 -right-16 w-48 h-48 bg-secondary/20 rounded-full blur-2xl pointer-events-none" />

        {/* Modal Header */}
        <div className="shrink-0 px-5 sm:px-6 pt-5 pb-4 border-b border-outline-variant/25 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-surface-container-high flex items-center justify-center text-secondary shadow-md shrink-0">
              <FaKey className="text-lg" />
            </div>
            <div className="min-w-0">
              <h3 className="text-headline-sm sm:text-headline-md text-on-surface truncate">
                Join Workspace
              </h3>
              <p className="text-body-sm text-on-surface-variant truncate">
                Paste the invitation token sent to your email.
              </p>
            </div>
          </div>
          <button
            aria-label="Close dialog"
            type="button"
            disabled={isBusy}
            onClick={handleClose}
            className="text-on-surface-variant hover:text-on-surface p-2 rounded-md transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
          >
            <FaTimes className="text-lg" />
          </button>
        </div>

        {/* Modal Body */}
        <form
          onSubmit={handleJoinSubmit}
          className="flex flex-col flex-1 min-h-0"
        >
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-5 sm:px-6 py-4 flex flex-col gap-4">
            {submitError && (
              <div className="px-3.5 py-2.5 rounded-lg bg-error-container/20 border border-error/40 text-error text-body-sm">
                {submitError}
              </div>
            )}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="input-invite-code"
                className="text-label-md text-on-surface flex flex-wrap items-center justify-between gap-1.5"
              >
                <span>Invitation Token or URL</span>
                <span className="text-label-caps text-on-surface-variant">
                  From invitation email
                </span>
              </label>
            <div className="relative flex items-center">
              <FaLink className="absolute left-3.5 text-on-surface-variant text-sm pointer-events-none" />
              <input
                id="input-invite-code"
                type="text"
                required
                disabled={isBusy}
                value={inviteCode}
                onChange={(e) => {
                  if (submitError) setSubmitError("");
                  setInviteCode(e.target.value);
                }}
                placeholder="Paste invitation token..."
                className="w-full pl-9 pr-20 py-2.5 rounded-lg bg-surface-container-lowest text-on-surface text-body-md border border-outline-variant/40 placeholder:text-on-surface-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary shadow-inner disabled:opacity-70"
              />
              <button
                type="button"
                disabled={isBusy}
                onClick={handlePasteCode}
                className="absolute right-1.5 px-2.5 py-1 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface text-label-caps uppercase transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Paste
              </button>
            </div>
          </div>

          {/* Live Invitation Preview Card */}
          {previewState.status === "loading" && (
            <div className="bg-surface-container-lowest p-4 rounded-lg border border-outline-variant/30 flex items-center gap-3 text-body-sm text-on-surface-variant">
              <FaSpinner className="animate-spin text-secondary shrink-0" />
              <span>Verifying invitation token...</span>
            </div>
          )}

          {previewState.status === "valid" && previewWorkspace && (
            <div className="bg-surface-container-lowest p-4 rounded-lg border border-outline-variant/30 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  style={{
                    backgroundColor:
                      previewWorkspace.avatar_color || "#00a6e0",
                  }}
                  className="w-8 h-8 rounded text-white flex items-center justify-center font-bold text-sm shrink-0"
                >
                  {getInitials(previewWorkspace.name)}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-title-md text-on-surface truncate">
                    {previewWorkspace.name}
                  </span>
                  <span className="text-body-sm text-on-surface-variant truncate">
                    {previewState.data.member_count}{" "}
                    {previewState.data.member_count === 1
                      ? "member"
                      : "members"}{" "}
                    • Role:{" "}
                    <span className="capitalize font-medium text-on-surface">
                      {previewState.data.role}
                    </span>{" "}
                    • Invited by {previewState.data.invited_by_name}
                  </span>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-tertiary-container/20 text-tertiary text-label-caps shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-tertiary" /> Valid
              </span>
            </div>
          )}

          {previewState.status === "error" && (
            <div className="bg-surface-container-lowest p-4 rounded-lg border border-error/40 flex items-center gap-3 text-body-sm text-error">
              <FaExclamationCircle className="shrink-0" />
              <span>{previewState.error}</span>
            </div>
          )}

          {previewState.status === "idle" && (
            <div className="bg-surface-container-lowest/60 p-3.5 rounded-lg border border-dashed border-outline-variant/40 text-body-sm text-on-surface-variant">
              Enter your invitation token above to verify the workspace and
              assigned role before joining.
            </div>
          )}

          </div>

          {/* Modal Footer Actions */}
          <div className="shrink-0 px-5 sm:px-6 py-4 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 border-t border-outline-variant/25 bg-surface-container">
            <GhostBtn
              type="button"
              disabled={isBusy}
              onClick={handleClose}
              className="px-4 py-2.5 rounded-lg justify-center disabled:opacity-60 disabled:cursor-not-allowed"
              text="Cancel"
            />
            <SecondaryBtn
              type="submit"
              disabled={isBusy || !extractedToken}
              className="px-6 py-2.5 sm:py-3 rounded-lg gap-2 shadow-md justify-center disabled:cursor-not-allowed disabled:opacity-70"
              icon={
                joinStatus === "loading" ? (
                  <FaSpinner className="text-base animate-spin" />
                ) : null
              }
              text={
                joinStatus === "loading"
                  ? "Accepting Invite..."
                  : joinStatus === "connecting"
                    ? "Connecting..."
                    : "Connect & Enter"
              }
            />
          </div>
        </form>
      </div>
    </div>
  );
};

export default React.memo(JoinWorkSpace);
