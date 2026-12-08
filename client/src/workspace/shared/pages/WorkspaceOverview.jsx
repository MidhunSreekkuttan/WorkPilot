import { useCallback, useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FaArrowRight,
  FaCheck,
  FaClock,
  FaCopy,
  FaExclamationTriangle,
  FaFolderOpen,
  FaLayerGroup,
  FaListUl,
  FaPlus,
  FaRegStar,
  FaSearch,
  FaShieldAlt,
  FaSpinner,
  FaStar,
  FaStepBackward,
  FaTasks,
  FaThLarge,
  FaTrashAlt,
  FaUsers,
} from "react-icons/fa";
import CreateWorkSpace from "../../../components/CreateWorkSpace";
import JoinWorkSpace from "../../../components/JoinWorkSpace";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import {
  extractApiError,
  getWorkspaceInvalidationKeys,
  removeWorkspaceFromCaches,
} from "../../../configs/workspaceHelpers";
import { useQueryClient } from "@tanstack/react-query";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import { useSocket } from "../../../context/SocketContext";
import AxiosInstance, { resolveBackendUrl } from "../../../configs/AxiosInstance";
import { toast } from "react-toastify";
import WorkspaceSkeleton from "../components/WorkspaceLoaders";

const formatRelativeTime = (dateValue) => {
  if (!dateValue) return "No activity yet"

  const timestamp = new Date(dateValue).getTime()
  if (Number.isNaN(timestamp)) return "No activity yet";

  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));

  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);

  return `${days}d ago`
}

const getInitials = (name) => {
  if (!name) return "?";
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return (parts[0] || "?").slice(0, 2).toUpperCase();
};

const WORKSPACE_ACCENT_BARS = {
  "#ff6a00": "from-brand-orange to-amber-400",
  "#00a6e0": "from-brand-cyan to-sky-400",
  "#00ae78": "from-brand-emerald to-teal-400",
  "#93000a": "from-rose-500 to-brand-orange",
};

const getWorkspaceAccent = (avatarColor) => {
  const normalizedColor = /^#[0-9a-f]{6}$/i.test(String(avatarColor || "").trim())
    ? String(avatarColor).trim().toLowerCase()
    : "#ff6a00";

  return {
    avatarColor: normalizedColor,
    iconStyle: {
      backgroundColor: `${normalizedColor}22`,
      color: normalizedColor,
      borderColor: `${normalizedColor}4d`,
    },
    barColor:
      WORKSPACE_ACCENT_BARS[normalizedColor] || "from-brand-orange to-amber-400",
  };
};

const WorkspaceMemberAvatar = ({ src, name }) => {
  const [failedSrc, setFailedSrc] = useState("");
  const resolvedSrc = resolveBackendUrl(src);

  if (resolvedSrc && failedSrc !== resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={name || "Team member"}
        title={name || "Team member"}
        onError={() => setFailedSrc(resolvedSrc)}
        className="w-7 h-7 rounded-full object-cover ring-2 ring-panel dark:ring-surface-container"
      />
    );
  }

  return (
    <div
      title={name || "Team member"}
      className="w-7 h-7 rounded-full ring-2 ring-panel dark:ring-surface-container bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-bold flex items-center justify-center"
    >
      {getInitials(name)}
    </div>
  );
};

const WorkspaceQuickActions = ({
  workspace,
  isManager,
  isPinPending,
  onTogglePin,
  onDelete,
}) => (
  <div className="flex items-center gap-1 shrink-0">
    <button
      type="button"
      onClick={(e) => onTogglePin(e, workspace)}
      disabled={isPinPending}
      aria-label={workspace.pinned ? "Unpin workspace" : "Pin workspace"}
      aria-pressed={workspace.pinned}
      title={workspace.pinned ? "Unpin workspace" : "Pin workspace"}
      className="p-2 rounded-lg text-text-muted hover:text-amber-400 hover:bg-card transition-colors cursor-pointer shrink-0"
    >
      {workspace.pinned ? (
        <FaStar className="text-amber-400 text-sm" />
      ) : (
        <FaRegStar className="text-sm" />
      )}
    </button>
    {isManager && (
      <button
        type="button"
        onClick={(e) => onDelete(e, workspace)}
        aria-label={`Delete ${workspace.name}`}
        title="Delete workspace"
        className="p-2 rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer shrink-0"
      >
        <FaTrashAlt className="text-xs" />
      </button>
    )}
  </div>
);

const WorkspaceOverview = () => {
  const navigate = useNavigate();
  const { isUserOnline } = useSocket();

  const [activeModal, setActiveModal] = useState(null); // null | "create" | "join"
  const [workspaceToDelete, setWorkspaceToDelete] = useState(null);

  const queryClient = useQueryClient()

  // Track pending requests separately for each workspace.
  const [pendingPinIds, setPendingPinIds] = useState(() => new Set());

  const deleteWorkspaceMutation = useMutateApi(
    (workspace) => AxiosInstance.delete(`/workspaces/${workspace.id}/`),
    {
      invalidateKeys: () =>
        getWorkspaceInvalidationKeys(null, {
          includeNotifications: true,
          includeSocial: true,
        }),
      onSuccess: async (_response, workspace) => {
        await removeWorkspaceFromCaches(queryClient, workspace.id, {
          skipInvalidate: true,
        });
        setWorkspaceToDelete(null);
        toast.success(`Workspace "${workspace.name}" deleted.`);
      },
      onError: (error) => {
        toast.error(
          extractApiError(error, "Unable to delete workspace. Please try again.")
        );
      },
    }
  );

  const pinWorkspaceMutation = useMutateApi(
    ({ workspaceId, isPinned }) => AxiosInstance.patch(`/workspaces/${workspaceId}/pin/`,
      { is_pinned: isPinned }
    ),
    {
      invalidateKeys: (_data, { workspaceId }) => [
        ["workspace-dashboard"],
        ["dashboard"],
        ["workspace"],
        ["workspace-overview", String(workspaceId)],
        ["workspace-detail", String(workspaceId)],
      ],
      // Optimistically update the UI before the server responds.
      onMutate: async ({ workspaceId, isPinned }) => {
        const queryKey = ["workspace-dashboard"]

        await queryClient.cancelQueries({ queryKey })

        const previousDashboard = queryClient.getQueryData(queryKey)

        const previousPinned = previousDashboard?.data?.find(workspace => String(workspace.id) === String(workspaceId))?.is_pinned

        queryClient.setQueryData(queryKey, (oldResponse) => {
          if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse

          return {
            ...oldResponse,
            data: oldResponse.data.map(workspace => String(workspace.id) === String(workspaceId) ?
              { ...workspace, is_pinned: isPinned } : workspace
            )
          }
        })

        return { workspaceId, previousPinned }
      },

      // Restore the previous state if the request fails.
      onError: (error, _, context) => {
        if (context?.previousPinned !== undefined) {
          queryClient.setQueryData(
            ["workspace-dashboard"],
            (oldResponse) => {
              if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse

              return {
                ...oldResponse,
                data: oldResponse.data.map((workspace) =>
                  String(workspace.id) === String(context.workspaceId)
                    ? {
                      ...workspace,
                      is_pinned: context.previousPinned,
                    }
                    : workspace
                ),
              }
            }
          )
        }

        toast.error(error?.response?.data?.detail || "Unable to update workspace pin.")
      },

      // Confirm the final state with the backend if rollback occurred.
      onSettled: (_data, error, variables) => {
        // Release only this workspace's pending state.
        setPendingPinIds((previous) => {
          const update = new Set(previous)
          update.delete(String(variables.workspaceId))
          return update
        })

        if (error) {
          const targetId = String(variables.workspaceId)
          queryClient.invalidateQueries({ queryKey: ["workspace-dashboard"], refetchType: "all" })
          queryClient.invalidateQueries({ queryKey: ["dashboard"], refetchType: "all" })
          queryClient.invalidateQueries({ queryKey: ["workspace"], refetchType: "all" })
          queryClient.invalidateQueries({ queryKey: ["workspace-overview", targetId], refetchType: "all" })
          queryClient.invalidateQueries({ queryKey: ["workspace-detail", targetId], refetchType: "all" })
        }
      }
    }
  )

  const { data: dashboardResponse, isLoading, isError, refetch } = useFetchApi(
    ["workspace-dashboard"],
    "/workspaces/dashboard/"
  )

  const apiWorkspaces = Array.isArray(dashboardResponse?.data) ? dashboardResponse?.data : []

  // Adapt API snake_case fields to the properties used by the workspace cards.
  const workspaces = apiWorkspaces.map((workspace) => {
    const workspaceId = String(workspace.id)
    const { avatarColor, iconStyle, barColor } = getWorkspaceAccent(workspace.avatar_color)
    const members = Array.isArray(workspace.members)
      ? workspace.members.map((member, index) => ({
        id: member?.id || `${workspaceId}-member-${index}`,
        fullName: member?.full_name || "Member",
        avatarUrl: member?.avatar_url || "",
      }))
      : [];
    const memberUserIds = Array.isArray(workspace.member_user_ids)
      ? workspace.member_user_ids.map(String)
      : members.map((m) => String(m.id));
    const onlineCount = memberUserIds.filter((uid) => isUserOnline(uid)).length;

    return {
      id: workspaceId,
      code: workspace.code || "",
      name: workspace.name || "Untitled Workspace",
      subtitle: workspace.subtitle || "Workspace Collaboration Hub",
      role: workspace.role || "member",

      pinned: Boolean(workspace.is_pinned),

      icon: FaLayerGroup,
      avatarColor,
      iconStyle,
      barColor,

      progress: Math.max(0, Math.min(100, Number(workspace.progress) || 0)),

      projectsCount: Number(workspace.projects_count) || 0,
      activeTasksCount: Number(workspace.active_tasks_count) || 0,
      onlineCount,

      lastActive: formatRelativeTime(workspace.last_active),

      extraMembers: Math.max(0, Number(workspace.extra_members) || 0),

      members,
    }
  })

  const [roleFilter, setRoleFilter] = useState("all"); // "all" | "manager" | "member" | "pinned"
  const [viewMode, setViewMode] = useState("grid"); // "grid" | "list"
  const [searchQueryParams, setSearchQueryParams] = useSearchParams()
  const [searchQuery, setSearchQuery] = useState(() => searchQueryParams.get("workspace-search") || "");
  const [copiedCode, setCopiedCode] = useState(null);
  const copyTimerRef = useRef(null);

  const handleSearchQuery = useCallback((searchQuery) => {
    setSearchQuery(searchQuery)
    setSearchQueryParams((prev) => {
      if (searchQuery) {
        prev.set("workspace-search", searchQuery)
      } else {
        prev.delete("workspace-search")
      }
      return prev
    })
  }, [setSearchQueryParams])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Handle modal and Escape key.
  useEffect(() => {
    if (activeModal || workspaceToDelete) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        setActiveModal(null);
        if (!deleteWorkspaceMutation.isPending) {
          setWorkspaceToDelete(null);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activeModal, workspaceToDelete, deleteWorkspaceMutation.isPending]);

  const handleOpenDeleteModal = (e, workspace) => {
    e.stopPropagation();
    if (deleteWorkspaceMutation.isPending) return;
    setWorkspaceToDelete(workspace);
  };

  const handleTogglePin = (e, workspace) => {
    e.stopPropagation();

    const workspaceId = String(workspace.id);

    // Prevent duplicate requests for the same workspace only.
    if (pendingPinIds.has(workspaceId)) return

    setPendingPinIds((previous) => {
      const update = new Set(previous)
      update.add(workspaceId)
      return update
    })

    pinWorkspaceMutation.mutate({
      workspaceId,
      isPinned: !workspace.pinned
    })
  };

  // Copy workspace slug.
  const handleCopyCode = async (e, code) => {
    e.stopPropagation();
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      toast.error("Unable to copy workspace key.");
    }
  };

  // Search and filter workspaces.
  const filteredWorkspaces = workspaces
    .filter((ws) => {
      if (roleFilter === "manager" && ws.role !== "manager") return false;
      if (roleFilter === "member" && ws.role !== "member") return false;
      if (roleFilter === "pinned" && !ws.pinned) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        ws.name.toLowerCase().includes(q) ||
        ws.subtitle.toLowerCase().includes(q) ||
        ws.code.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));

  // Dashboard summary statistics.
  const managedCount = workspaces.filter((w) => w.role === "manager").length;
  const memberCount = workspaces.filter((w) => w.role === "member").length;
  const pinnedCount = workspaces.filter((w) => w.pinned).length;
  const totalProjects = workspaces.reduce((sum, w) => sum + w.projectsCount, 0);
  const totalTasks = workspaces.reduce((sum, w) => sum + w.activeTasksCount, 0);

  const filterTabs = [
    { id: "all", label: "All Joined", count: workspaces.length },
    { id: "manager", label: "Managed by Me", count: managedCount },
    { id: "member", label: "Member", count: memberCount },
    { id: "pinned", label: "Pinned", count: pinnedCount },
  ];

  // Loading state.
  if (isLoading) {
    return (
      <WorkspaceSkeleton
        variant="overview"
        message="Loading your workspaces..."
      />
    );
  }

  // API error state.
  if (isError || !dashboardResponse) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-body-md text-text-muted">
          We could not load your workspaces. Please try again.
        </p>

        <PrimaryBtn
          type="button"
          onClick={() => refetch()}
          text="Try Again"
          className="px-5 py-2.5 rounded-xl"
        />
      </div>
    )
  }

  return (
    <>
      <Helmet>
        <title>WorkPilot | Joined Workspaces</title>
      </Helmet>

      <div className="min-h-[calc(100dvh-4.5rem)] surface-level-0 text-text-main flex flex-col w-full flex-1 min-w-0 selection:bg-brand-orange selection:text-white">
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-4 sm:py-6 max-w-[1440px] w-full mx-auto flex flex-col gap-5 sm:gap-6">
          {/* =========================================================
              1. HEADER BANNER & GLOBAL TELEMETRY
             ========================================================= */}
          <section className="relative overflow-hidden rounded-2xl bg-panel dark:bg-surface-container border border-outline-variant/40 p-4 sm:p-6 md:p-7 md:py-5 shadow-level-2 flex flex-col lg:flex-row lg:items-center justify-between gap-5 sm:gap-6">
            <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-brand-orange/10 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 left-1/3 w-64 h-64 rounded-full bg-brand-cyan/10 blur-3xl pointer-events-none" />

            <div className="relative z-10 flex flex-col gap-2 max-w-2xl w-full min-w-0">
              <button
                className="flex w-fit items-center gap-1.5 text-text-muted hover:text-text-main transition-colors cursor-pointer mr-2 active:scale-95 pb-2"
                onClick={() => navigate('/dashboard')}
                title="Back to Workspaces"
              >
                <FaStepBackward size={18} />
                <span className="text-[16px] font-medium">Back</span>
              </button>
              <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/40">
                <FaLayerGroup className="text-brand-orange text-xs" />
                <span className="text-label-caps text-text-muted font-mono">
                  MULTI-TENANT DIRECTORY • {workspaces.length} ACTIVE HUBS
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold font-display tracking-tight text-text-main mt-1">
                Joined Workspaces
              </h1>
              <p className="text-body-md text-text-muted">
                Switch between engineering squads, monitor cross-workspace sprint
                progress, or provision a new operational hub.
              </p>

              {/* Telemetry Summary Pills */}
              <div className="flex flex-wrap items-center gap-3 mt-2 pt-2">
                <div className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs font-mono flex items-center gap-2">
                  <FaFolderOpen className="text-brand-cyan" />
                  <span className="text-text-muted">Projects:</span>
                  <strong className="text-text-main">{totalProjects}</strong>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs font-mono flex items-center gap-2">
                  <FaTasks className="text-brand-orange" />
                  <span className="text-text-muted">Active Tasks:</span>
                  <strong className="text-text-main">{totalTasks}</strong>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/30 text-xs font-mono flex items-center gap-2">
                  <FaShieldAlt className="text-brand-emerald" />
                  <span className="text-text-muted">Roles:</span>
                  <strong className="text-text-main">
                    {managedCount} Manager / {memberCount} Member
                  </strong>
                </div>
              </div>
            </div>

            {/* Action Triggers */}
            <div className="relative z-10 w-full lg:w-auto flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3 shrink-0">
              <SecondaryBtn
                type="button"
                onClick={() => setActiveModal("join")}
                text="Join with Code"
                icon={<FaUsers className="text-sm text-brand-orange" />}
                position="left"
                className="w-full sm:w-auto min-h-[42px] px-4 py-2.5 rounded-xl text-label-lg justify-center"
              />
              <PrimaryBtn
                type="button"
                onClick={() => setActiveModal("create")}
                text="Create Workspace"
                icon={<FaPlus className="text-xs" />}
                position="left"
                className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 rounded-xl text-label-lg justify-center"
              />
            </div>
          </section>

          {/* =========================================================
              2. FILTER TABS, SEARCH & VIEW SWITCHER BAR
             ========================================================= */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 border border-outline-variant/40 shadow-level-2 flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Role Filter Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {filterTabs.map((tab) => {
                const isActive = roleFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRoleFilter(tab.id)}
                    className={`px-3.5 py-2 rounded-xl text-label-md font-medium inline-flex items-center gap-2 whitespace-nowrap transition-all cursor-pointer ${isActive
                      ? "bg-brand-orange/15 text-brand-orange font-semibold border border-brand-orange/30"
                      : "text-text-muted hover:text-text-main hover:bg-card"
                      }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${isActive
                        ? "bg-brand-orange text-white"
                        : "bg-card dark:bg-surface-container-highest text-text-muted"
                        }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Right: Search Input & Grid/List Toggle */}
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative flex-1 min-w-0 sm:w-64 flex items-center">
                <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => handleSearchQuery(e.target.value)}
                  placeholder="Filter by name or workspace key..."
                  className="input-kinetic pl-9 h-9 text-body-sm bg-surface-container-lowest"
                />
              </div>

              <div className="flex items-center p-1 rounded-xl bg-surface-container-lowest border border-outline-variant/40 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  aria-label="Grid view"
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${viewMode === "grid"
                    ? "bg-panel dark:bg-surface-container-high text-brand-orange shadow-xs"
                    : "text-text-muted hover:text-text-main"
                    }`}
                >
                  <FaThLarge className="text-xs" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  aria-label="List view"
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${viewMode === "list"
                    ? "bg-panel dark:bg-surface-container-high text-brand-orange shadow-xs"
                    : "text-text-muted hover:text-text-main"
                    }`}
                >
                  <FaListUl className="text-xs" />
                </button>
              </div>
            </div>
          </section>

          {/* =========================================================
              3. WORKSPACES DIRECTORY (GRID OR LIST VIEW)
             ========================================================= */}
          {filteredWorkspaces.length === 0 ? (
            <div className="bg-panel dark:bg-surface-container rounded-2xl p-12 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center">
                <FaLayerGroup className="text-xl" />
              </div>
              <h2 className="text-headline-sm text-text-main font-bold">
                No matching workspaces found
              </h2>
              <p className="text-body-sm text-text-muted">
                Try clearing your search filter, or join a new workspace using an
                invitation token.
              </p>
              <div className="flex items-center gap-2.5 mt-2">
                <SecondaryBtn
                  type="button"
                  onClick={() => {
                    setRoleFilter("all");
                    handleSearchQuery("");
                  }}
                  text="Reset Filters"
                  className="px-4 py-2 rounded-lg text-label-md"
                />
                <PrimaryBtn
                  type="button"
                  onClick={() => setActiveModal("join")}
                  text="Join Workspace"
                  className="px-4 py-2 rounded-lg text-label-md"
                />
              </div>
            </div>
          ) : viewMode === "grid" ? (
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredWorkspaces.map((ws) => {
                const Icon = ws.icon;
                const isManager = ws.role === "manager";

                return (
                  <div
                    key={ws.id}
                    onClick={() => navigate(`/work-space/${ws.id}`)}
                    className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 card-kinetic-interactive flex flex-col justify-between gap-5 cursor-pointer group"
                  >
                    {/* Card Top: Icon, Title, Role Badge & Pin */}
                    <div className="flex flex-col gap-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div
                            style={ws.iconStyle}
                            className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0"
                          >
                            <Icon className="text-xl" />
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h2 className="text-headline-sm text-text-main group-hover:text-brand-orange transition-colors truncate">
                                {ws.name}
                              </h2>
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono uppercase font-bold ${isManager
                                  ? "bg-brand-orange/15 text-brand-orange border border-brand-orange/30"
                                  : "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30"
                                  }`}
                              >
                                <FaShieldAlt className="text-[8px]" />
                                {ws.role}
                              </span>
                            </div>
                            <p className="text-body-sm text-text-muted truncate mt-0.5">
                              {ws.subtitle}
                            </p>
                          </div>
                        </div>

                        <WorkspaceQuickActions
                          workspace={ws}
                          isManager={isManager}
                          isPinPending={pendingPinIds.has(ws.id)}
                          onTogglePin={handleTogglePin}
                          onDelete={handleOpenDeleteModal}
                        />
                      </div>

                      {/* Workspace Invite Key & Quick Stats */}
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex flex-col">
                          <span className="text-[10px] font-mono text-text-muted uppercase">
                            Projects
                          </span>
                          <span className="text-title-md font-bold text-text-main font-mono mt-0.5">
                            {ws.projectsCount}
                          </span>
                        </div>
                        <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 flex flex-col">
                          <span className="text-[10px] font-mono text-text-muted uppercase">
                            Open Tasks
                          </span>
                          <span className="text-title-md font-bold text-brand-orange font-mono mt-0.5">
                            {ws.activeTasksCount}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleCopyCode(e, ws.code)}
                          disabled={!ws.code}
                          title="Copy workspace key"
                          className="p-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/30 hover:border-brand-orange/50 flex flex-col text-left transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default"
                        >
                          <span className="text-[10px] font-mono text-text-muted uppercase flex items-center justify-between w-full">
                            <span>Workspace Key</span>
                            {copiedCode === ws.code ? (
                              <FaCheck className="text-brand-emerald text-[9px]" />
                            ) : (
                              <FaCopy className="text-[9px]" />
                            )}
                          </span>
                          <span className="text-xs font-bold text-brand-cyan font-mono mt-1 truncate w-full">
                            {ws.code || "—"}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Progress Bar */}
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-body-sm">
                        <span className="text-text-muted font-medium">
                          Sprint Completion
                        </span>
                        <span className="font-bold text-text-main font-mono">
                          {ws.progress}%
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-card dark:bg-surface-container-highest overflow-hidden">
                        <div
                          style={{ width: `${ws.progress}%` }}
                          className={`h-full rounded-full bg-gradient-to-r ${ws.barColor} transition-all duration-500`}
                        />
                      </div>
                    </div>

                    {/* Card Footer: Members + Quick Route Links */}
                    <div className="pt-3.5 border-t border-outline-variant/30 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex items-center -space-x-2">
                          {ws.members.map((member) => (
                            <WorkspaceMemberAvatar
                              key={member.id}
                              src={member.avatarUrl}
                              name={member.fullName}
                            />
                          ))}
                          {ws.extraMembers > 0 && (
                            <div className="w-7 h-7 rounded-full ring-2 ring-panel dark:ring-surface-container bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                              +{ws.extraMembers}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] font-mono text-text-muted hidden sm:inline-flex items-center gap-1 truncate">
                          <FaClock className="text-[10px] shrink-0" />
                          <span>{ws.lastActive}</span>
                          {ws.onlineCount > 0 && (
                            <span className="text-brand-emerald">
                              • {ws.onlineCount} online
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(
                              `/work-space/${ws.id}/${isManager ? "tasks" : "my-tasks"
                              }`
                            );
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-card hover:bg-card-hover text-xs font-mono text-text-main transition-colors cursor-pointer"
                        >
                          {isManager ? "Tasks" : "My Tasks"}
                        </button>
                        <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-orange/15 text-brand-orange text-xs font-semibold group-hover:bg-brand-orange group-hover:text-white transition-colors">
                          <span>Open</span>
                          <FaArrowRight className="text-[10px]" />
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Dashed Create / Join Card */}
              <div className="rounded-2xl p-6 border-2 border-dashed border-outline-variant/60 bg-panel/40 dark:bg-surface-container-low/40 hover:border-brand-orange/60 transition-colors flex flex-col items-center justify-center text-center gap-3 min-h-[260px]">
                <button
                  type="button"
                  onClick={() => setActiveModal("create")}
                  aria-label="Create Workspace"
                  className="w-12 h-12 rounded-full bg-gradient-to-b from-brand-orange-light to-brand-orange-dark text-white flex items-center justify-center shadow-orange-glow hover:scale-105 transition-transform cursor-pointer"
                >
                  <FaPlus className="text-base" />
                </button>
                <div>
                  <h3 className="text-title-md text-text-main font-bold">
                    Expand Your Organization
                  </h3>
                  <p className="text-body-sm text-text-muted mt-0.5">
                    Deploy a new squad workspace or connect with an invite code.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                  <PrimaryBtn
                    type="button"
                    onClick={() => setActiveModal("create")}
                    text="Create New"
                    className="text-xs px-4 py-2 rounded-full"
                  />
                  <SecondaryBtn
                    type="button"
                    onClick={() => setActiveModal("join")}
                    text="Join Existing"
                    className="text-xs px-4 py-2 rounded-full"
                  />
                </div>
              </div>
            </section>
          ) : (
            /* LIST / TABLE VIEW */
            <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden">
              <div className="divide-y divide-outline-variant/30">
                {filteredWorkspaces.map((ws) => {
                  const Icon = ws.icon;
                  const isManager = ws.role === "manager";
                  return (
                    <div
                      key={ws.id}
                      onClick={() => navigate(`/work-space/${ws.id}`)}
                      className="p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 table-row-kinetic cursor-pointer"
                    >
                      <div className="flex items-center gap-4 min-w-0 flex-1">
                        <div
                          style={ws.iconStyle}
                          className="w-11 h-11 rounded-xl border flex items-center justify-center shrink-0"
                        >
                          <Icon className="text-lg" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-title-md font-bold text-text-main truncate">
                              {ws.name}
                            </h3>
                            <span className="px-2 py-0.5 rounded bg-surface-container-lowest border border-outline-variant/40 text-[11px] font-mono text-brand-cyan">
                              {ws.code}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono uppercase font-bold ${isManager
                                ? "bg-brand-orange/15 text-brand-orange border border-brand-orange/30"
                                : "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30"
                                }`}
                            >
                              <FaShieldAlt className="text-[8px]" />
                              {ws.role}
                            </span>
                          </div>
                          <p className="text-body-sm text-text-muted truncate">
                            {ws.subtitle}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-5 shrink-0">
                        <div className="flex items-center gap-4 text-xs font-mono">
                          <span className="text-text-muted">
                            Projects:{" "}
                            <strong className="text-text-main">
                              {ws.projectsCount}
                            </strong>
                          </span>
                          <span className="text-text-muted">
                            Tasks:{" "}
                            <strong className="text-brand-orange">
                              {ws.activeTasksCount}
                            </strong>
                          </span>
                          <span className="text-text-muted">
                            Progress:{" "}
                            <strong className="text-brand-emerald">
                              {ws.progress}%
                            </strong>
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <WorkspaceQuickActions
                            workspace={ws}
                            isManager={isManager}
                            isPinPending={pendingPinIds.has(ws.id)}
                            onTogglePin={handleTogglePin}
                            onDelete={handleOpenDeleteModal}
                          />
                          <SecondaryBtn
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/work-space/${ws.id}/projects`);
                            }}
                            text="Projects"
                            className="px-3 py-1.5 rounded-lg text-xs"
                          />
                          <PrimaryBtn
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              navigate(`/work-space/${ws.id}`);
                            }}
                            text="Enter"
                            icon={<FaArrowRight className="text-[10px]" />}
                            position="right"
                            className="px-3.5 py-1.5 rounded-lg text-xs"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </main>

        {/* CREATE & JOIN MODALS */}
        {activeModal === "create" && (
          <CreateWorkSpace setActiveModal={setActiveModal} />
        )}
        {activeModal === "join" && (
          <JoinWorkSpace setActiveModal={setActiveModal} />
        )}

        {/* CONFIRM DELETE WORKSPACE MODAL */}
        {workspaceToDelete && (
          <div
            onClick={(e) => {
              if (
                e.target === e.currentTarget &&
                !deleteWorkspaceMutation.isPending
              ) {
                setWorkspaceToDelete(null);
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
                    <strong className="text-text-main">
                      {workspaceToDelete.name}
                    </strong>{" "}
                    {workspaceToDelete.code ? (
                      <span className="font-mono text-xs text-brand-cyan">
                        ({workspaceToDelete.code})
                      </span>
                    ) : null}
                    ? This will permanently remove all {workspaceToDelete.projectsCount}{" "}
                    {workspaceToDelete.projectsCount === 1 ? "project" : "projects"},
                    tasks, files, memberships, and activity logs inside it.
                  </p>
                </div>
              </div>

              <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
                <GhostBtn
                  type="button"
                  disabled={deleteWorkspaceMutation.isPending}
                  onClick={() => setWorkspaceToDelete(null)}
                  text="Cancel"
                  className="px-4 py-2.5 sm:py-2 rounded-lg justify-center disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <button
                  type="button"
                  disabled={deleteWorkspaceMutation.isPending}
                  onClick={() =>
                    deleteWorkspaceMutation.mutate(workspaceToDelete)
                  }
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error hover:brightness-110 text-white text-label-md font-semibold transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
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

export default WorkspaceOverview;