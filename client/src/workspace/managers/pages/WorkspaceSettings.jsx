import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useOutletContext, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaCheck,
  FaCog,
  FaCopy,
  FaExclamationTriangle,
  FaPalette,
  FaSave,
  FaShieldAlt,
  FaSpinner,
  FaTrashAlt,
  FaUsers,
} from "react-icons/fa";
import AxiosInstance from "../../../configs/AxiosInstance";
import WorkspaceSkeleton from "../../shared/components/WorkspaceLoaders";
import { formatDateOnly, formatDateTime, getInitials } from "../../../configs/taskHelpers";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import {
  extractApiError,
  getWorkspaceInvalidationKeys,
  removeWorkspaceFromCaches,
  syncWorkspaceCaches,
} from "../../../configs/workspaceHelpers";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";

const PALETTE_COLORS = [
  { id: "orange", label: "Orange", hex: "#ff6a00" },
  { id: "cyan", label: "Cyan", hex: "#00a6e0" },
  { id: "emerald", label: "Emerald", hex: "#00ae78" },
  { id: "crimson", label: "Crimson", hex: "#93000a" },
];

const TEAM_SIZES = [
  { label: "Just me", value: "solo" },
  { label: "2 - 10", value: "small" },
  { label: "11 - 50", value: "medium" },
  { label: "50+", value: "large" },
];

const WorkspaceSettings = () => {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const outletContext = useOutletContext() || {};

  const [draft, setDraft] = useState(null);
  const [copiedSlug, setCopiedSlug] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const {
    data: workspaceResponse,
    isLoading,
    isError,
    error,
    refetch,
  } = useFetchApi(
    ["workspace-detail", workspaceId],
    `/workspaces/${workspaceId}/`,
    {
      enabled: Boolean(workspaceId),
    }
  );

  const updateSettingsMutation = useMutateApi(
    (payload) => AxiosInstance.patch(`/workspaces/${workspaceId}/`, payload),
    {
      invalidateKeys: () =>
        getWorkspaceInvalidationKeys(workspaceId, {
          includeNotifications: true,
          includeSocial: true,
        }),
      onSuccess: async (response) => {
        const updatedWorkspace = response?.data;
        if (updatedWorkspace) {
          queryClient.setQueryData(
            ["workspace-detail", workspaceId],
            response
          );
          await syncWorkspaceCaches(
            queryClient,
            updatedWorkspace,
            updatedWorkspace.role || outletContext.role,
            { skipInvalidate: true }
          );
        }
        setDraft(null);
        toast.success("Workspace configuration saved.");
      },
      onError: (err) => {
        toast.error(
          extractApiError(err, "Unable to save workspace settings.")
        );
      },
    }
  );

  const deleteWorkspaceMutation = useMutateApi(
    () => AxiosInstance.delete(`/workspaces/${workspaceId}/`),
    {
      invalidateKeys: () =>
        getWorkspaceInvalidationKeys(null, {
          includeNotifications: true,
          includeSocial: true,
        }),
      onSuccess: async () => {
        const deletedName = workspaceResponse?.data?.name || "Workspace";
        setIsDeleteModalOpen(false);
        toast.success(`Workspace "${deletedName}" deleted.`);
        navigate("/work-space", { replace: true });
        await removeWorkspaceFromCaches(queryClient, workspaceId, {
          skipInvalidate: true,
        });
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to delete workspace."));
      },
    }
  );

  useEffect(() => {
    document.body.style.overflow = isDeleteModalOpen ? "hidden" : "";
    const handleEsc = (e) => {
      if (e.key === "Escape" && !deleteWorkspaceMutation.isPending) {
        setIsDeleteModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isDeleteModalOpen, deleteWorkspaceMutation.isPending]);

  if (isLoading && !workspaceResponse) {
    return (
      <WorkspaceSkeleton
        variant="settings"
        message="Loading workspace settings..."
      />
    );
  }

  if (isError || !workspaceResponse?.data) {
    return (
      <div className="min-h-[calc(100dvh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-body-md text-text-muted max-w-md">
          {extractApiError(
            error,
            "We could not load workspace settings. Please try again."
          )}
        </p>
        <div className="flex items-center gap-3">
          <SecondaryBtn
            type="button"
            onClick={() => navigate(`/work-space/${workspaceId}`)}
            text="Back to Overview"
            className="px-4 py-2.5 rounded-xl"
          />
          <PrimaryBtn
            type="button"
            onClick={() => refetch()}
            text="Try Again"
            className="px-5 py-2.5 rounded-xl"
          />
        </div>
      </div>
    );
  }

  const ws = workspaceResponse.data;
  const serverValues = {
    name: ws.name || "",
    description: ws.description || "",
    avatarColor: (ws.avatar_color || "#ff6a00").toLowerCase(),
    teamSize: ws.estimated_team_size || "solo",
  };

  const activeDraft = draft && draft.workspaceId === workspaceId ? draft : null;
  const formValues = activeDraft || { workspaceId, ...serverValues };

  const updateField = (field, value) => {
    setDraft((prev) => {
      const base =
        prev && prev.workspaceId === workspaceId
          ? prev
          : { workspaceId, ...serverValues };
      return { ...base, [field]: value };
    });
  };

  const isDirty =
    formValues.name !== serverValues.name ||
    formValues.description !== serverValues.description ||
    formValues.avatarColor !== serverValues.avatarColor ||
    formValues.teamSize !== serverValues.teamSize;

  const handleCopySlug = async () => {
    if (!ws.slug) return;
    try {
      await navigator.clipboard.writeText(ws.slug);
      setCopiedSlug(true);
      setTimeout(() => setCopiedSlug(false), 1600);
    } catch {
      toast.error("Unable to copy workspace key.");
    }
  };

  const handleSettingsSubmit = (e) => {
    e.preventDefault();
    if (updateSettingsMutation.isPending) return;

    const cleanName = formValues.name.trim();
    if (!cleanName) {
      toast.error("Workspace name cannot be empty.");
      return;
    }

    updateSettingsMutation.mutate({
      name: cleanName,
      description: formValues.description.trim(),
      avatar_color: formValues.avatarColor,
      estimated_team_size: formValues.teamSize,
    });
  };

  return (
    <>
      <Helmet>
        <title>WorkPilot | Settings • {ws.name}</title>
      </Helmet>

      <div className="min-h-[calc(100dvh-7.5rem)] w-full flex-1 flex flex-col min-w-0 surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
        <main className="max-w-4xl w-full min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-8 flex flex-col gap-5 sm:gap-6">
          {/* Header */}
          <div className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0 flex-1">
              <div
                style={{ backgroundColor: formValues.avatarColor }}
                className="w-12 h-12 rounded-xl text-white flex items-center justify-center font-bold text-lg shadow-md shrink-0 transition-colors"
              >
                {getInitials(formValues.name || ws.name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-headline-md font-extrabold text-text-main truncate">
                    Workspace Settings
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono uppercase font-bold">
                    <FaShieldAlt className="text-[8px]" />
                    {ws.role || "manager"}
                  </span>
                </div>
                <p className="text-body-sm text-text-muted mt-0.5">
                  Configure workspace identity, team scope, and lifecycle
                  controls.
                </p>
              </div>
            </div>

            <div className="text-xs font-mono text-text-muted flex flex-col sm:items-end gap-1 shrink-0">
              <span>Created: {formatDateOnly(ws.created_at) || "—"}</span>
              <span>Updated: {formatDateTime(ws.updated_at) || "—"}</span>
            </div>
          </div>

          <form onSubmit={handleSettingsSubmit} className="flex flex-col gap-6">
            {/* General Information Card */}
            <div className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
              <h2 className="text-headline-sm font-bold text-text-main pb-3 border-b border-outline-variant/30 flex items-center gap-2">
                <FaCog className="text-brand-orange text-sm" />
                <span>General Information</span>
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="ws-settings-name"
                    className="text-label-md text-text-main"
                  >
                    Workspace Name <span className="text-brand-orange">*</span>
                  </label>
                  <input
                    id="ws-settings-name"
                    type="text"
                    required
                    maxLength={120}
                    disabled={updateSettingsMutation.isPending}
                    value={formValues.name}
                    onChange={(e) => updateField("name", e.target.value)}
                    className="input-kinetic bg-surface-container-lowest"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Workspace Key (Slug)
                  </label>
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="text"
                      readOnly
                      value={ws.slug || ""}
                      className="input-kinetic bg-surface-container-lowest font-mono text-xs text-text-muted flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      onClick={handleCopySlug}
                      title="Copy workspace key"
                      className="h-10 px-3 rounded-lg bg-card hover:bg-card-hover border border-outline-variant/40 text-xs font-mono text-text-main inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    >
                      {copiedSlug ? (
                        <FaCheck className="text-brand-emerald" />
                      ) : (
                        <FaCopy />
                      )}
                      <span>{copiedSlug ? "Copied" : "Copy"}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="ws-settings-desc"
                  className="text-label-md text-text-main"
                >
                  Description
                </label>
                <textarea
                  id="ws-settings-desc"
                  rows={3}
                  disabled={updateSettingsMutation.isPending}
                  value={formValues.description}
                  onChange={(e) => updateField("description", e.target.value)}
                  placeholder="Describe the operational purpose of this workspace..."
                  className="w-full p-3 rounded-lg bg-surface-container-lowest border border-outline-variant/40 text-text-main text-body-md focus:outline-none focus:border-brand-orange resize-none"
                />
              </div>
            </div>

            {/* Identity Palette & Team Scope Card */}
            <div className="bg-panel dark:bg-surface-container rounded-2xl p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
              <h2 className="text-headline-sm font-bold text-text-main pb-3 border-b border-outline-variant/30 flex items-center gap-2">
                <FaPalette className="text-brand-orange text-sm" />
                <span>Appearance &amp; Team Scope</span>
              </h2>

              <div className="flex flex-col gap-2">
                <span className="text-label-md text-text-main">
                  Workspace Avatar Accent Color
                </span>
                <div className="flex items-center gap-3">
                  <div
                    style={{ backgroundColor: formValues.avatarColor }}
                    className="w-10 h-10 rounded-lg flex items-center justify-center font-bold text-white text-sm transition-colors"
                  >
                    {getInitials(formValues.name || ws.name)}
                  </div>
                  <div className="flex items-center gap-2.5">
                    {PALETTE_COLORS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={updateSettingsMutation.isPending}
                        aria-label={`Select ${item.label} accent color`}
                        onClick={() => updateField("avatarColor", item.hex)}
                        style={{ backgroundColor: item.hex }}
                        className={`w-7 h-7 rounded-full ring-offset-2 ring-offset-panel dark:ring-offset-surface-container focus:outline-none cursor-pointer transition-all ${formValues.avatarColor === item.hex
                          ? "ring-2 ring-brand-orange scale-110"
                          : "opacity-80 hover:opacity-100"
                          }`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <span className="text-label-md text-text-main flex items-center gap-2">
                  <FaUsers className="text-xs text-brand-cyan" />
                  <span>Estimated Team Size</span>
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {TEAM_SIZES.map((size) => (
                    <button
                      key={size.value}
                      type="button"
                      disabled={updateSettingsMutation.isPending}
                      onClick={() => updateField("teamSize", size.value)}
                      className={`py-2.5 px-3 rounded-xl text-label-md text-center border transition-colors cursor-pointer ${formValues.teamSize === size.value
                        ? "bg-brand-orange/15 text-brand-orange border-brand-orange/40 font-semibold"
                        : "bg-surface-container-lowest text-text-muted border-outline-variant/40 hover:text-text-main"
                        }`}
                    >
                      {size.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Save Button Bar */}
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 sm:gap-3">
              {isDirty && (
                <GhostBtn
                  type="button"
                  disabled={updateSettingsMutation.isPending}
                  onClick={() => setDraft(null)}
                  text="Reset Changes"
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl justify-center"
                />
              )}
              <PrimaryBtn
                type="submit"
                disabled={!isDirty || updateSettingsMutation.isPending}
                text={
                  updateSettingsMutation.isPending
                    ? "Saving..."
                    : "Save Configuration"
                }
                icon={
                  updateSettingsMutation.isPending ? (
                    <FaSpinner className="text-xs animate-spin" />
                  ) : (
                    <FaSave className="text-xs" />
                  )
                }
                position="left"
                className="w-full sm:w-auto px-6 py-3 rounded-xl text-label-lg shadow-orange-glow justify-center disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>
          </form>

          {/* Danger Zone Card */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-error/30 shadow-level-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-headline-sm font-bold text-error flex items-center gap-2">
                <FaExclamationTriangle className="text-sm" />
                <span>Danger Zone</span>
              </h2>
              <p className="text-body-sm text-text-muted mt-1">
                Permanently delete <strong>{ws.name}</strong> along with all
                projects, tasks, files, and membership records.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsDeleteModalOpen(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-error/15 hover:bg-error text-error hover:text-white border border-error/30 text-label-md font-semibold transition-colors cursor-pointer shrink-0"
            >
              <FaTrashAlt className="text-xs" />
              <span>Delete Workspace</span>
            </button>
          </section>
        </main>

        {/* Confirm Delete Modal */}
        {isDeleteModalOpen && (
          <div
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !deleteWorkspaceMutation.isPending
              ) {
                setIsDeleteModalOpen(false);
              }
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
          >
            <div className="w-full max-w-md max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
              <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-error/15 border border-error/30 text-error flex items-center justify-center shrink-0">
                  <FaExclamationTriangle className="text-base" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-headline-sm font-bold text-text-main">
                    Delete Workspace
                  </h3>
                  <p className="text-body-sm text-text-muted mt-1">
                    Permanently delete{" "}
                    <strong className="text-text-main">{ws.name}</strong>? All
                    projects, tasks, uploaded files, and workspace activity will
                    be removed immediately.
                  </p>
                </div>
              </div>

              <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
                <GhostBtn
                  type="button"
                  disabled={deleteWorkspaceMutation.isPending}
                  onClick={() => setIsDeleteModalOpen(false)}
                  text="Cancel"
                  className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                />
                <button
                  type="button"
                  disabled={deleteWorkspaceMutation.isPending}
                  onClick={() => deleteWorkspaceMutation.mutate()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60"
                >
                  {deleteWorkspaceMutation.isPending && (
                    <FaSpinner className="text-xs animate-spin" />
                  )}
                  <span>
                    {deleteWorkspaceMutation.isPending
                      ? "Deleting..."
                      : "Delete Workspace"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default WorkspaceSettings;