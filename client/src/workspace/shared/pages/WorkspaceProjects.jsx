import { useCallback, useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import {
  useNavigate,
  useOutletContext,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { toast } from "react-toastify";
import {
  FaArrowRight,
  FaCalendarAlt,
  FaCheck,
  FaCheckCircle,
  FaClock,
  FaFolderOpen,
  FaLayerGroup,
  FaListUl,
  FaLock,
  FaPlus,
  FaSearch,
  FaSpinner,
  FaTasks,
  FaThLarge,
  FaTimes,
  FaUsers,
} from "react-icons/fa";
import AxiosInstance, { resolveBackendUrl } from "../../../configs/AxiosInstance";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../../../configs/UseBtn";
import WorkspaceSkeleton from "../components/WorkspaceLoaders";
import { useGlobalUserContext } from "../../../context/GlobalUserContext";
import { useFetchApi, useMutateApi } from "../../../coustom-hooks/UseCallApi";
import useForm from "../../../coustom-hooks/UseForm";

const DATE_FORMATTER = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
});

const formatShortDate = (dateValue) => {
  if (!dateValue) return null;
  const dateOnlyMatch =
    typeof dateValue === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue);
  const parsed = dateOnlyMatch
    ? new Date(
      Number(dateOnlyMatch[1]),
      Number(dateOnlyMatch[2]) - 1,
      Number(dateOnlyMatch[3])
    )
    : new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return DATE_FORMATTER.format(parsed);
};

const getInitials = (name) => {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
};

const getProjectVisualStyle = (status) => {
  switch (status) {
    case "completed":
      return {
        statusClass: "badge-completed",
        barColor: "from-brand-emerald to-teal-400",
      };
    case "active":
      return {
        statusClass: "badge-in-progress",
        barColor: "from-brand-orange to-amber-400",
      };
    case "on_hold":
      return {
        statusClass: "badge-review",
        barColor: "from-brand-cyan to-sky-400",
      };
    default:
      return {
        statusClass:
          "bg-card dark:bg-surface-container-highest text-text-muted border border-outline-variant/40",
        barColor: "from-text-muted/60 to-text-muted/40",
      };
  }
};

const extractApiError = (error, fallback) => {
  const data = error?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data.message === "string") return data.message;
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    if (Array.isArray(val) && val[0]) return String(val[0]);
    if (typeof val === "string") return val;
  }
  return fallback;
};

const ProjectMemberAvatar = ({
  src,
  name,
  sizeClass = "w-7 h-7",
  ringClass = "ring-2 ring-panel dark:ring-surface-container",
}) => {
  const [failedSrc, setFailedSrc] = useState("");
  const resolvedSrc = resolveBackendUrl(src);

  if (resolvedSrc && failedSrc !== resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt={name || "Squad member"}
        title={name}
        onError={() => setFailedSrc(resolvedSrc)}
        className={`${sizeClass} rounded-full object-cover ${ringClass} shrink-0`}
      />
    );
  }

  return (
    <div
      title={name}
      className={`${sizeClass} rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-bold flex items-center justify-center ${ringClass} shrink-0`}
    >
      {getInitials(name)}
    </div>
  );
};

const WorkspaceProjects = () => {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const { userData } = useGlobalUserContext();
  const outletContext = useOutletContext() || {};
  const rawRole = outletContext.role || "member";
  const normalizedRole = Array.isArray(rawRole) ? rawRole[0] : rawRole;
  const isManager = normalizedRole === "manager";
  const workspaceName =
    outletContext.workspace?.name || `Workspace #${workspaceId}`;

  const [statusFilter, setStatusFilter] = useState("all");
  const [viewMode, setViewMode] = useState("grid"); // "grid" | "list"
  const [searchQueryParams, setSearchQueryParams] = useSearchParams()
  const [searchQuery, setSearchQuery] = useState(() => searchQueryParams.get("search-project") || "");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);

  const handleSearchQuery = useCallback((searchQuery) => {
    setSearchQuery(searchQuery?.trim())
    setSearchQueryParams((prev) => {
      if (searchQuery) {
        prev.set("search-project", searchQuery)
      } else {
        prev.delete("search-project")
      }
      return prev
    })
  }, [setSearchQueryParams])

  const { values, handleChange } = useForm({
    projectName: "",
    projectStartDate: "",
    projectDueDate: "",
    projectDesc: "",
  });

  const {
    data: projectsResponse,
    isLoading,
    isError,
    error,
    refetch,
  } = useFetchApi(
    ["workspace-projects", workspaceId],
    `/workspaces/${workspaceId}/projects/`,
    {
      enabled: Boolean(workspaceId),
    }
  );

  const { data: membersResponse } = useFetchApi(
    ["workspace-members", workspaceId],
    `/workspaces/${workspaceId}/members/`,
    {
      enabled: Boolean(workspaceId) && isManager,
    }
  );

  useEffect(() => {
    if (isCreateModalOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }

    const handleEsc = (e) => {
      if (e.key === "Escape") setIsCreateModalOpen(false);
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isCreateModalOpen]);

  const createProjectMutation = useMutateApi(
    (payload) =>
      AxiosInstance.post(`/workspaces/${workspaceId}/projects/`, payload),
    {
      invalidateKeys: [
        ["workspace-projects", workspaceId],
        ["workspace-overview", workspaceId],
        ["workspace-detail", workspaceId],
        ["workspace-dashboard"],
        ["workspace"],
        ["dashboard"],
        ["notifications-unread-count"],
        ["notifications-feed"],
      ],
      onSuccess: () => {
        toast.success("Project created successfully.");
        handleChange({ target: { name: "projectName", value: "", type: "text" } });
        handleChange({ target: { name: "projectDesc", value: "", type: "text" } });
        handleChange({
          target: { name: "projectStartDate", value: "", type: "text" },
        });
        handleChange({
          target: { name: "projectDueDate", value: "", type: "text" },
        });
        setSelectedMemberIds([]);
        setIsCreateModalOpen(false);
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to create project."));
      },
    }
  );

  const handleToggleContributor = (membershipId) => {
    setSelectedMemberIds((prev) =>
      prev.includes(membershipId)
        ? prev.filter((id) => id !== membershipId)
        : [...prev, membershipId]
    );
  };

  const handleCreateProject = (e) => {
    e.preventDefault();
    if (!isManager || createProjectMutation.isPending) return;

    const trimmedName = values.projectName.trim();
    if (!trimmedName) return;

    if (
      values.projectStartDate &&
      values.projectDueDate &&
      values.projectDueDate < values.projectStartDate
    ) {
      toast.error("Target release date cannot be earlier than start date.");
      return;
    }

    createProjectMutation.mutate({
      name: trimmedName,
      description: values.projectDesc.trim(),
      start_date: values.projectStartDate || null,
      due_date: values.projectDueDate || null,
      member_ids: selectedMemberIds,
    });
  };

  if (isLoading) {
    return (
      <WorkspaceSkeleton
        variant="projects"
        message="Loading workspace projects..."
      />
    );
  }

  if (isError || !projectsResponse?.data) {
    return (
      <div className="min-h-[calc(100dvh-7.5rem)] flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-body-md text-text-muted max-w-md">
          {extractApiError(
            error,
            "We could not load workspace projects. Please try again."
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

  const apiProjects = Array.isArray(projectsResponse.data)
    ? projectsResponse.data
    : [];
  const projects = apiProjects.map((p) => {
    const visual = getProjectVisualStyle(p.status);
    return {
      id: String(p.id),
      code:
        p.code ||
        `PRJ-${String(p.id).split("-")[0].slice(0, 4).toUpperCase()}`,
      name: p.name || "Untitled Project",
      description: p.description || "",
      status: p.status || "draft",
      statusDisplay: p.status_display || p.status || "Draft",
      statusClass: visual.statusClass,
      barColor: visual.barColor,
      progress: Math.max(0, Math.min(100, Number(p.progress) || 0)),
      tasksDone: Number(p.tasks_done) || 0,
      tasksTotal: Number(p.tasks_total) || 0,
      myTasksCount: Number(p.my_tasks_count) || 0,
      startDate: formatShortDate(p.start_date),
      dueDate: formatShortDate(p.due_date),
      lead: p.created_by_name || "Manager",
      memberCount: Number(p.member_count) || 0,
      isMember: Boolean(p.is_member),
      canAccess:
        p.can_access !== undefined
          ? Boolean(p.can_access)
          : isManager || Boolean(p.is_member),
      members: Array.isArray(p.members)
        ? p.members.map((m) => ({
          membershipId: String(m.membership_id || m.id),
          fullName: m.full_name || "Member",
          avatarUrl: m.avatar_url || "",
        }))
        : [],
    };
  });

  const apiWorkspaceMembers = Array.isArray(membersResponse?.data)
    ? membersResponse.data
    : [];
  const workspaceMembers = apiWorkspaceMembers.map((m) => {
    const fullName =
      [m.first_name, m.last_name].filter(Boolean).join(" ").trim() ||
      (m.email ? m.email.split("@")[0] : "Member");
    return {
      membershipId: String(m.id),
      userId: String(m.user_id),
      fullName,
      email: m.email || "",
      jobTitle: m.job_title || "",
      role: m.role || "member",
      avatarUrl: m.avatar_url || "",
      isSelf: Boolean(userData?.id && String(userData.id) === String(m.user_id)),
    };
  });

  const q = searchQuery.trim().toLowerCase();
  const filteredProjects = projects.filter((proj) => {
    if (statusFilter === "mine" && !proj.isMember) return false;
    if (
      statusFilter !== "all" &&
      statusFilter !== "mine" &&
      proj.status !== statusFilter
    ) {
      return false;
    }
    if (!q) return true;
    return (
      proj.name.toLowerCase().includes(q) ||
      proj.code.toLowerCase().includes(q) ||
      proj.description.toLowerCase().includes(q) ||
      proj.lead.toLowerCase().includes(q) ||
      proj.statusDisplay.toLowerCase().includes(q)
    );
  });

  const totalTasks = projects.reduce((acc, p) => acc + p.tasksTotal, 0);
  const completedTasks = projects.reduce((acc, p) => acc + p.tasksDone, 0);
  const avgProgress =
    projects.length > 0
      ? Math.round(
        projects.reduce((acc, p) => acc + p.progress, 0) / projects.length
      )
      : 0;

  const filterTabs = [
    { id: "all", label: "All Projects" },
    { id: "active", label: "Active" },
    { id: "draft", label: "Draft" },
    { id: "on_hold", label: "On Hold" },
    { id: "completed", label: "Completed" },
    { id: "mine", label: "My Projects" },
  ];

  return (
    <>
      <Helmet>
        <title>WorkPilot | Projects • {workspaceName}</title>
      </Helmet>

      <div className="min-h-[calc(100dvh-7.5rem)] w-full flex-1 flex flex-col min-w-0 surface-level-0 text-text-main selection:bg-brand-orange selection:text-white">
        <main className="max-w-[1440px] w-full min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 flex flex-col gap-5 sm:gap-6">
          {/* =========================================================
                        1. PORTFOLIO HEADER & CONTROLS BAR
                       ========================================================= */}
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5 min-w-0 flex-1">
                <div className="w-11 h-11 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0 mt-0.5">
                  <FaFolderOpen className="text-lg" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-headline-sm sm:text-headline-md text-text-main font-bold tracking-tight">
                      Workspace Projects
                    </h1>
                    <span className="px-2.5 py-0.5 rounded-full bg-card dark:bg-surface-container-highest border border-outline-variant/40 text-xs font-mono text-text-muted">
                      {projects.length}{" "}
                      {projects.length === 1 ? "Project" : "Projects"}
                    </span>
                  </div>
                  <p className="text-body-md text-text-muted mt-0.5">
                    {isManager
                      ? "Provision project boards, assign squad contributors, and track task delivery across projects."
                      : "Browse active workspace projects, inspect squad assignments, and open task boards."}
                  </p>
                </div>
              </div>

              {/* Search, View Switcher & Manager CTA */}
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto">
                <div className="relative flex items-center w-full sm:w-60">
                  <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => handleSearchQuery(e.target.value)}
                    placeholder="Search PRJ code, title, or lead..."
                    className="input-kinetic pl-9 bg-surface-container-lowest h-10 text-body-sm"
                  />
                </div>

                {/* Grid / List Toggle */}
                <div className="inline-flex items-center bg-card/80 dark:bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
                  <button
                    type="button"
                    onClick={() => setViewMode("grid")}
                    aria-label="Grid view"
                    className={`p-2 rounded-lg text-xs transition-colors cursor-pointer ${viewMode === "grid"
                      ? "bg-panel dark:bg-surface-container-high text-brand-orange shadow-xs"
                      : "text-text-muted hover:text-text-main"
                      }`}
                  >
                    <FaThLarge />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    aria-label="List view"
                    className={`p-2 rounded-lg text-xs transition-colors cursor-pointer ${viewMode === "list"
                      ? "bg-panel dark:bg-surface-container-high text-brand-orange shadow-xs"
                      : "text-text-muted hover:text-text-main"
                      }`}
                  >
                    <FaListUl />
                  </button>
                </div>

                {isManager && (
                  <PrimaryBtn
                    type="button"
                    onClick={() => setIsCreateModalOpen(true)}
                    text="New Project"
                    icon={<FaPlus className="text-xs" />}
                    position="left"
                    className="px-4 py-2.5 min-h-[40px] rounded-xl text-label-md"
                  />
                )}
              </div>
            </div>

            {/* Portfolio Telemetry Strip + Filter Tabs */}
            <div className="pt-4 border-t border-outline-variant/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full bg-card/70 dark:bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30 self-start">
                {filterTabs.map((tab) => {
                  const active = statusFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-lg text-label-md whitespace-nowrap shrink-0 transition-colors cursor-pointer ${active
                        ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                        : "text-text-muted hover:text-text-main"
                        }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-body-sm text-text-muted font-mono">
                <span className="flex items-center gap-1.5">
                  <FaCheckCircle className="text-brand-emerald text-xs" />
                  Avg Completion:{" "}
                  <strong className="text-text-main">{avgProgress}%</strong>
                </span>
                <span>•</span>
                <span className="flex items-center gap-1.5">
                  <FaTasks className="text-brand-orange text-xs" />
                  Tasks Burned:{" "}
                  <strong className="text-text-main">
                    {completedTasks}/{totalTasks}
                  </strong>
                </span>
              </div>
            </div>
          </section>

          {/* =========================================================
                        2. PROJECTS DIRECTORY (GRID OR LIST VIEW)
                       ========================================================= */}
          {filteredProjects.length === 0 ? (
            <div className="bg-panel dark:bg-surface-container rounded-2xl p-12 border border-outline-variant/40 text-center flex flex-col items-center gap-3">
              <FaLayerGroup className="text-3xl text-text-placeholder" />
              <h2 className="text-title-md font-bold text-text-main">
                {projects.length === 0
                  ? "No projects created yet"
                  : "No matching projects found"}
              </h2>
              <p className="text-body-sm text-text-muted max-w-md">
                {projects.length === 0
                  ? "Initialize the first project board in this workspace to organize tasks and collaborate with your squad."
                  : "Try clearing your search filter or switching status tabs."}
              </p>
              {projects.length === 0 ? (
                isManager && (
                  <PrimaryBtn
                    type="button"
                    onClick={() => setIsCreateModalOpen(true)}
                    text="New Project"
                    icon={<FaPlus className="text-xs" />}
                    position="left"
                    className="mt-2 px-4 py-2 rounded-lg text-label-md"
                  />
                )
              ) : (
                <SecondaryBtn
                  type="button"
                  onClick={() => {
                    handleSearchQuery("");
                    setStatusFilter("all");
                  }}
                  text="Reset Filters"
                  className="mt-2 px-4 py-2 rounded-lg text-label-md"
                />
              )}
            </div>
          ) : viewMode === "grid" ? (
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredProjects.map((project) => {
                const visibleMembers = project.members.slice(0, 4);
                const extraMembers = Math.max(
                  0,
                  project.memberCount - visibleMembers.length
                );
                const isLocked = !project.canAccess;

                return (
                  <article
                    key={project.id}
                    onClick={
                      isLocked ? undefined : () => navigate(project.id)
                    }
                    title={
                      isLocked
                        ? "You must be added to this project to view its details"
                        : undefined
                    }
                    aria-disabled={isLocked}
                    className={`rounded-2xl p-5 sm:p-6 border shadow-level-2 flex flex-col justify-between gap-5 ${
                      isLocked
                        ? "bg-panel/75 dark:bg-surface-container/75 border-outline-variant/30 opacity-85 cursor-not-allowed select-none"
                        : "bg-panel dark:bg-surface-container border-outline-variant/40 card-kinetic-interactive cursor-pointer group"
                    }`}
                  >
                    <div className="flex flex-col gap-3">
                      {/* Top Meta Row */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-2 py-0.5 rounded bg-card dark:bg-surface-container-highest border border-outline-variant/40 text-xs font-mono font-semibold text-brand-orange shrink-0">
                            {project.code}
                          </span>
                          <span className="text-label-md text-text-muted inline-flex items-center gap-1 truncate">
                            <FaUsers className="text-[10px] shrink-0" />
                            {project.memberCount}{" "}
                            {project.memberCount === 1
                              ? "Contributor"
                              : "Contributors"}
                          </span>
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold shrink-0 ${project.statusClass}`}
                        >
                          {project.statusDisplay}
                        </span>
                      </div>

                      {/* Title & Description */}
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h2
                            className={`text-headline-sm font-bold ${
                              isLocked
                                ? "text-text-main/90"
                                : "text-text-main group-hover:text-brand-orange transition-colors"
                            }`}
                          >
                            {project.name}
                          </h2>
                          {isLocked && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container-highest border border-outline-variant/40 text-[10px] font-mono font-semibold text-text-muted shrink-0">
                              <FaLock className="text-[9px]" />
                              Project Members Only
                            </span>
                          )}
                        </div>
                        <p className="text-body-sm text-text-muted mt-1 line-clamp-2 leading-relaxed">
                          {project.description ||
                            "No project scope summary added yet."}
                        </p>
                      </div>

                      {/* Telemetry Pills */}
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-card/70 dark:bg-surface-container-low border border-outline-variant/30 text-[11px] font-mono text-text-muted">
                          Lead:{" "}
                          <strong className="text-text-main">{project.lead}</strong>
                        </span>
                        {project.startDate && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container-lowest border border-outline-variant/30 text-[11px] font-mono text-brand-cyan">
                            <FaCalendarAlt className="text-[10px]" />
                            Started {project.startDate}
                          </span>
                        )}
                        {project.myTasksCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-brand-cyan/15 text-brand-cyan text-[11px] font-mono font-semibold">
                            {project.myTasksCount} Mine
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Progress & Footer */}
                    <div className="flex flex-col gap-3 pt-4 border-t border-outline-variant/30">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-text-muted">
                          {project.tasksDone} / {project.tasksTotal} tasks done
                        </span>
                        <span className="text-text-main font-bold">
                          {project.progress}%
                        </span>
                      </div>

                      <div className="w-full h-2 rounded-full bg-card dark:bg-surface-container-highest overflow-hidden">
                        <div
                          style={{ width: `${project.progress}%` }}
                          className={`h-full rounded-full bg-gradient-to-r ${project.barColor} transition-all duration-500`}
                        />
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center -space-x-2">
                          {visibleMembers.map((member) => (
                            <ProjectMemberAvatar
                              key={member.membershipId}
                              src={member.avatarUrl}
                              name={member.fullName}
                            />
                          ))}
                          {extraMembers > 0 && (
                            <div className="w-7 h-7 rounded-full ring-2 ring-panel dark:ring-surface-container bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                              +{extraMembers}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="text-xs font-mono text-text-muted flex items-center gap-1">
                            <FaClock className="text-[10px] text-brand-orange" />
                            {project.dueDate || "No due date"}
                          </span>
                          {isLocked ? (
                            <button
                              type="button"
                              disabled
                              title="You must be added to this project to view its details"
                              className="inline-flex items-center gap-1.5 text-label-md text-text-muted opacity-55 cursor-not-allowed"
                            >
                              <FaLock className="text-[10px]" />
                              <span>Locked</span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-label-md text-brand-orange font-semibold group-hover:translate-x-0.5 transition-transform">
                              Open <FaArrowRight className="text-[10px]" />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          ) : (
            /* LIST VIEW */
            <section className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden divide-y divide-outline-variant/30">
              {filteredProjects.map((project) => {
                const visibleMembers = project.members.slice(0, 4);
                const extraMembers = Math.max(
                  0,
                  project.memberCount - visibleMembers.length
                );
                const isLocked = !project.canAccess;

                return (
                  <div
                    key={project.id}
                    onClick={
                      isLocked ? undefined : () => navigate(project.id)
                    }
                    title={
                      isLocked
                        ? "You must be added to this project to view its details"
                        : undefined
                    }
                    aria-disabled={isLocked}
                    className={`p-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      isLocked
                        ? "opacity-75 cursor-not-allowed select-none"
                        : "table-row-kinetic cursor-pointer group"
                    }`}
                  >
                    <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded bg-card dark:bg-surface-container-highest border border-outline-variant/40 text-xs font-mono font-bold text-brand-orange">
                          {project.code}
                        </span>
                        <h3
                          className={`text-title-md font-bold truncate ${
                            isLocked
                              ? "text-text-main/90"
                              : "text-text-main group-hover:text-brand-orange transition-colors"
                          }`}
                        >
                          {project.name}
                        </h3>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${project.statusClass}`}
                        >
                          {project.statusDisplay}
                        </span>
                        {isLocked && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-container-highest border border-outline-variant/40 text-[10px] font-mono font-semibold text-text-muted">
                            <FaLock className="text-[9px]" />
                            Project Members Only
                          </span>
                        )}
                      </div>
                      <p className="text-body-sm text-text-muted truncate">
                        {project.description ||
                          "No project scope summary added yet."}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 sm:gap-5 shrink-0">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-surface-container-lowest border border-outline-variant/30 text-xs font-mono text-text-muted">
                        Lead:{" "}
                        <strong className="text-text-main">{project.lead}</strong>
                      </span>

                      <div className="w-28 sm:w-36 flex flex-col gap-1">
                        <div className="flex justify-between text-[11px] font-mono">
                          <span className="text-text-muted">
                            {project.tasksDone}/{project.tasksTotal}
                          </span>
                          <span className="text-text-main font-bold">
                            {project.progress}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-card dark:bg-surface-container-highest overflow-hidden">
                          <div
                            style={{ width: `${project.progress}%` }}
                            className={`h-full rounded-full bg-gradient-to-r ${project.barColor}`}
                          />
                        </div>
                      </div>

                      <div className="flex -space-x-2">
                        {visibleMembers.map((member) => (
                          <ProjectMemberAvatar
                            key={member.membershipId}
                            src={member.avatarUrl}
                            name={member.fullName}
                          />
                        ))}
                        {extraMembers > 0 && (
                          <div className="w-7 h-7 rounded-full ring-2 ring-panel dark:ring-surface-container bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                            +{extraMembers}
                          </div>
                        )}
                      </div>

                      <span className="text-xs font-mono text-text-muted flex items-center gap-1 min-w-[90px]">
                        <FaCalendarAlt className="text-[10px] text-brand-orange" />
                        {project.dueDate || "No due date"}
                      </span>

                      {isLocked ? (
                        <button
                          type="button"
                          disabled
                          title="You must be added to this project to view its details"
                          className="text-text-muted opacity-60 cursor-not-allowed"
                        >
                          <FaLock className="text-xs" />
                        </button>
                      ) : (
                        <FaArrowRight className="text-xs text-text-muted group-hover:text-brand-orange group-hover:translate-x-1 transition-all" />
                      )}
                    </div>
                  </div>
                );
              })}
            </section>
          )}
        </main>

        {/* =========================================================
                    3. MANAGER-ONLY MODAL: PROVISION NEW PROJECT
                   ========================================================= */}
        {isManager && isCreateModalOpen && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setIsCreateModalOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2.5 sm:p-6 bg-background/80 backdrop-blur-md"
          >
            <div className="w-full max-w-lg max-h-[90dvh] flex flex-col overflow-hidden bg-panel dark:bg-surface-container border border-outline-variant/40 rounded-2xl shadow-2xl">
              <div className="shrink-0 flex items-center justify-between p-5 sm:p-6 border-b border-outline-variant/30">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0">
                    <FaFolderOpen className="text-sm" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-headline-sm text-text-main font-bold">
                      Provision New Project
                    </h3>
                    <p className="text-body-sm text-text-muted truncate">
                      Initialize a shared project board in {workspaceName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
                >
                  <FaTimes />
                </button>
              </div>

              <form onSubmit={handleCreateProject} className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Project Name <span className="text-brand-orange">*</span>
                  </label>
                  <input
                    type="text"
                    name="projectName"
                    required
                    maxLength={150}
                    value={values.projectName}
                    onChange={handleChange}
                    placeholder="e.g. Zero-Trust Telemetry Engine"
                    className="input-kinetic"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Start Date
                    </label>
                    <input
                      type="date"
                      name="projectStartDate"
                      value={values.projectStartDate}
                      onChange={handleChange}
                      className="input-kinetic"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-label-md text-text-main">
                      Target Due Date
                    </label>
                    <input
                      type="date"
                      name="projectDueDate"
                      value={values.projectDueDate}
                      onChange={handleChange}
                      className="input-kinetic"
                    />
                  </div>
                </div>

                <p className="text-xs font-mono text-text-muted px-3 py-2 rounded-lg bg-surface-container-lowest border border-outline-variant/30">
                  New projects start in <strong className="text-brand-orange">Active</strong> status automatically and can be updated anytime in Project Details.
                </p>

                <div className="flex flex-col gap-1.5">
                  <label className="text-label-md text-text-main">
                    Scope Summary
                  </label>
                  <textarea
                    rows={2}
                    name="projectDesc"
                    value={values.projectDesc}
                    onChange={handleChange}
                    placeholder="Describe key deliverables and project goals..."
                    className="w-full p-3 rounded-lg bg-canvas border border-outline-variant text-text-main text-body-md focus:border-brand-orange focus:outline-none resize-none"
                  />
                </div>

                {workspaceMembers.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <label className="text-label-md text-text-main">
                        Assign Project Contributors
                      </label>
                      <span className="text-xs font-mono text-text-muted">
                        Creator is added automatically
                      </span>
                    </div>
                    <div className="max-h-40 overflow-y-auto rounded-xl border border-outline-variant/40 bg-surface-container-lowest divide-y divide-outline-variant/25">
                      {workspaceMembers.map((member) => {
                        const checked =
                          member.isSelf ||
                          selectedMemberIds.includes(member.membershipId);
                        return (
                          <label
                            key={member.membershipId}
                            className={`flex items-center justify-between gap-3 px-3 py-2 text-body-sm select-none ${member.isSelf
                              ? "opacity-75 cursor-default"
                              : "cursor-pointer hover:bg-card/50"
                              }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <ProjectMemberAvatar
                                src={member.avatarUrl}
                                name={member.fullName}
                                sizeClass="w-7 h-7"
                                ringClass=""
                              />
                              <div className="min-w-0">
                                <p className="font-semibold text-text-main truncate">
                                  {member.fullName}
                                  {member.isSelf ? " (You)" : ""}
                                </p>
                                <p className="text-xs text-text-muted truncate">
                                  {member.jobTitle || member.role}
                                </p>
                              </div>
                            </div>
                            <div className="relative flex items-center justify-center shrink-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={member.isSelf}
                                onChange={() =>
                                  handleToggleContributor(member.membershipId)
                                }
                                className="peer checkbox-kinetic disabled:opacity-70"
                              />
                              <FaCheck className="absolute text-[9px] text-white opacity-0 peer-checked:opacity-100 pointer-events-none transition-opacity" />
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                </div>

                <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
                  <GhostBtn
                    type="button"
                    onClick={() => setIsCreateModalOpen(false)}
                    text="Cancel"
                    className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                  />
                  <PrimaryBtn
                    type="submit"
                    disabled={createProjectMutation.isPending}
                    text={
                      createProjectMutation.isPending
                        ? "Provisioning..."
                        : "Create Project"
                    }
                    icon={
                      createProjectMutation.isPending ? (
                        <FaSpinner className="text-xs animate-spin" />
                      ) : (
                        <FaPlus className="text-xs" />
                      )
                    }
                    position="left"
                    className="px-5 py-2.5 rounded-lg justify-center disabled:opacity-60"
                  />
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default WorkspaceProjects;