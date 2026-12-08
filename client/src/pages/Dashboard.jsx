import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
    FaArrowRight,
    FaBell,
    FaBullhorn,
    FaChartBar,
    FaCheck,
    FaCheckCircle,
    FaClock,
    FaCode,
    FaEllipsisV,
    FaExclamationTriangle,
    FaFlag,
    FaFolder,
    FaHistory,
    FaLayerGroup,
    FaPalette,
    FaPlus,
    FaRegStar,
    FaStar,
    FaThLarge,
    FaUsers,
} from "react-icons/fa";
import AxiosInstance, { resolveBackendUrl } from "../configs/AxiosInstance";
import { PrimaryBtn, SecondaryBtn } from "../configs/UseBtn";
import { formatRelativeTime, getInitials } from "../configs/taskHelpers";
import { extractApiError } from "../configs/workspaceHelpers";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";
import { useMutateApi } from "../coustom-hooks/UseCallApi";
import CreateWorkSpace from "../components/CreateWorkSpace";
import { Hero3DIllustration, RocketPromo3DIllustration } from "../components/DashboardElements";
import JoinWorkSpace from "../components/JoinWorkSpace";

const WORKSPACE_VISUAL_MAP = {
    "#ff6a00": {
        icon: FaCode,
        iconBg: "bg-primary/15 text-primary border border-primary/30",
        barColor: "from-brand-orange to-amber-400",
    },
    "#00ae78": {
        icon: FaBullhorn,
        iconBg: "bg-tertiary/15 text-tertiary border border-tertiary/30",
        barColor: "from-brand-emerald to-teal-400",
    },
    "#00a6e0": {
        icon: FaPalette,
        iconBg: "bg-secondary/15 text-secondary border border-secondary/30",
        barColor: "from-brand-cyan to-sky-400",
    },
    "#93000a": {
        icon: FaLayerGroup,
        iconBg: "bg-rose-500/15 text-rose-500 border border-rose-500/30",
        barColor: "from-rose-500 to-brand-orange",
    },
};

const getWorkspaceVisual = (avatarColor) => {
    const normalized = String(avatarColor || "#ff6a00").trim().toLowerCase();
    return WORKSPACE_VISUAL_MAP[normalized] || WORKSPACE_VISUAL_MAP["#ff6a00"];
};

const getActivityVisual = (action) => {
    const act = String(action || "").toLowerCase();
    if (act.includes("completed") || act.includes("done")) {
        return {
            dotColor: "bg-secondary",
            badgeBg: "bg-secondary/15 text-secondary border border-secondary/30",
            badgeIcon: FaCheck,
        };
    }
    if (act.includes("create") || act.includes("join") || act.includes("added")) {
        return {
            dotColor: "bg-primary",
            badgeBg: "bg-primary/15 text-primary border border-primary/30",
            badgeIcon: FaPlus,
        };
    }
    if (act.includes("delete") || act.includes("remove")) {
        return {
            dotColor: "bg-error",
            badgeBg: "bg-error/15 text-error border border-error/30",
            badgeIcon: FaBell,
        };
    }
    return {
        dotColor: "bg-brand-orange",
        badgeBg: "bg-brand-orange/15 text-brand-orange border border-brand-orange/30",
        badgeIcon: FaBell,
    };
};

const DashboardMemberAvatar = memo(({ src, name, isOnline }) => {
    const [failedSrc, setFailedSrc] = useState("");
    const resolvedSrc = resolveBackendUrl(src);
    const showImg = Boolean(resolvedSrc) && failedSrc !== resolvedSrc;

    return (
        <div
            className="relative shrink-0"
            title={`${name}${isOnline ? " • Online now" : ""}`}
        >
            {showImg ? (
                <img
                    src={resolvedSrc}
                    alt={name || "Team member"}
                    onError={() => setFailedSrc(resolvedSrc)}
                    className="w-7 h-7 rounded-full object-cover ring-2 ring-panel dark:ring-surface-container"
                />
            ) : (
                <div className="w-7 h-7 rounded-full ring-2 ring-panel dark:ring-surface-container bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-bold flex items-center justify-center">
                    {getInitials(name)}
                </div>
            )}
            {isOnline && (
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-brand-emerald border-2 border-panel dark:border-surface-container" />
            )}
        </div>
    );
});

DashboardMemberAvatar.displayName = "DashboardMemberAvatar";

const ActivityAvatarBadge = memo(({ src, name, badgeBg, badgeIcon: BadgeIcon }) => {
    const [failedSrc, setFailedSrc] = useState("");
    const resolvedSrc = resolveBackendUrl(src);
    const showImg = Boolean(resolvedSrc) && failedSrc !== resolvedSrc;

    if (showImg) {
        return (
            <img
                src={resolvedSrc}
                alt={name}
                onError={() => setFailedSrc(resolvedSrc)}
                className="w-7 h-7 rounded-full object-cover shrink-0 mt-0.5 ring-1 ring-outline-variant/30"
            />
        );
    }

    return (
        <div
            className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5 ${badgeBg}`}
        >
            {BadgeIcon && <BadgeIcon className="text-[10px]" />}
        </div>
    );
});

ActivityAvatarBadge.displayName = "ActivityAvatarBadge";

const DashboardWorkspaceCard = memo(
    ({
        ws,
        isMenuOpen,
        isPinPending,
        isUserOnline,
        onOpenWorkspace,
        onToggleMenu,
        onTogglePin,
        onNavigateTasks,
    }) => {
        const visual = getWorkspaceVisual(ws.avatar_color);
        const Icon = visual.icon;
        const members = Array.isArray(ws.members) ? ws.members : [];
        const memberUserIds = Array.isArray(ws.member_user_ids)
            ? ws.member_user_ids.map(String)
            : members.map((m) => String(m.id));
        const onlineCount = memberUserIds.filter((uid) => isUserOnline(uid)).length;
        const extraMembersCount = Math.max(0, Number(ws.extra_members) || 0);
        const progress = Math.max(0, Math.min(100, Number(ws.progress) || 0));

        return (
            <div
                onClick={() => onOpenWorkspace(ws.id)}
                className="relative bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 card-kinetic-interactive flex flex-col justify-between gap-5 cursor-pointer"
            >
                <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        <div
                            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${visual.iconBg}`}
                        >
                            <Icon className="text-xl" />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                                <h3 className="text-headline-sm text-text-main leading-snug truncate">
                                    {ws.name}
                                </h3>
                                {ws.is_pinned && (
                                    <FaStar
                                        title="Pinned workspace"
                                        className="text-amber-400 text-xs shrink-0"
                                    />
                                )}
                            </div>
                            <p className="text-body-sm text-text-muted truncate">
                                {ws.subtitle || "Workspace Collaboration Hub"}
                            </p>

                            <div className="flex items-center gap-2 mt-3">
                                <div className="flex items-center -space-x-2">
                                    {members.map((member) => (
                                        <DashboardMemberAvatar
                                            key={member.id}
                                            src={member.avatar_url}
                                            name={member.full_name || "Member"}
                                            isOnline={isUserOnline(member.id)}
                                        />
                                    ))}
                                    {extraMembersCount > 0 && (
                                        <div className="w-7 h-7 rounded-full ring-2 ring-panel dark:ring-surface-container bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                                            +{extraMembersCount}
                                        </div>
                                    )}
                                </div>
                                {onlineCount > 0 && (
                                    <span className="text-[11px] font-mono text-brand-emerald font-medium">
                                        {onlineCount} online
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                            type="button"
                            onClick={() => onToggleMenu(ws.id)}
                            aria-label="Workspace options"
                            aria-expanded={isMenuOpen}
                            className="text-text-muted hover:text-text-main p-1.5 rounded-lg hover:bg-card transition-colors cursor-pointer"
                        >
                            <FaEllipsisV className="text-sm" />
                        </button>

                        {isMenuOpen && (
                            <div className="absolute right-0 mt-1 w-44 rounded-xl bg-panel dark:bg-surface-container-high border border-outline-variant/50 shadow-level-3 py-1.5 z-20">
                                <button
                                    type="button"
                                    onClick={() => onOpenWorkspace(ws.id)}
                                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-text-main hover:bg-card flex items-center gap-2 cursor-pointer"
                                >
                                    <FaArrowRight className="text-[10px] text-brand-orange" />
                                    <span>Open Workspace</span>
                                </button>
                                <button
                                    type="button"
                                    disabled={isPinPending}
                                    onClick={() => onTogglePin(ws)}
                                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-text-main hover:bg-card flex items-center gap-2 cursor-pointer disabled:opacity-50"
                                >
                                    {ws.is_pinned ? (
                                        <FaStar className="text-[10px] text-amber-400" />
                                    ) : (
                                        <FaRegStar className="text-[10px] text-text-muted" />
                                    )}
                                    <span>{ws.is_pinned ? "Unpin" : "Pin Workspace"}</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => onNavigateTasks(ws)}
                                    className="w-full px-3.5 py-2 text-left text-xs font-medium text-text-main hover:bg-card flex items-center gap-2 cursor-pointer"
                                >
                                    <FaClock className="text-[10px] text-brand-cyan" />
                                    <span>
                                        {ws.role === "manager" ? "Manage Tasks" : "My Tasks"}
                                    </span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between text-body-sm">
                        <span className="text-text-muted font-medium">
                            Overall Progress
                        </span>
                        <span className="font-bold text-text-main font-mono">
                            {progress}%
                        </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-card dark:bg-surface-container-highest overflow-hidden">
                        <div
                            style={{ width: `${progress}%` }}
                            className={`h-full rounded-full bg-gradient-to-r ${visual.barColor} transition-all duration-500`}
                        />
                    </div>
                </div>
            </div>
        );
    }
);

DashboardWorkspaceCard.displayName = "DashboardWorkspaceCard";

const Dashboard = () => {
    const navigate = useNavigate();
    const { userData } = useGlobalUserContext();
    const { isUserOnline } = useSocket();
    const currentUserId = userData?.id ? String(userData.id) : null;

    const [activeModal, setActiveModal] = useState(null);
    const [openMenuWorkspaceId, setOpenMenuWorkspaceId] = useState(null);
    const menuDismissRef = useRef(null);

    // User-scoped home dashboard query; inherits staleTime: Infinity for IndexedDB persistence.
    const {
        data: dashboardData,
        isLoading,
        isError,
        error,
        refetch,
    } = useQuery({
        queryKey: ["dashboard", currentUserId],
        queryFn: async () => {
            const { data } = await AxiosInstance.get("/workspaces/dashboard/home/");
            return data;
        },
        enabled: Boolean(currentUserId),
    });

    const pinWorkspaceMutation = useMutateApi(
        ({ workspaceId, isPinned }) =>
            AxiosInstance.patch(`/workspaces/${workspaceId}/pin/`, {
                is_pinned: isPinned,
            }),
        {
            invalidateKeys: (_data, { workspaceId }) => [
                ["dashboard"],
                ["workspace-dashboard"],
                ["workspace"],
                ["workspace-overview", String(workspaceId)],
                ["workspace-detail", String(workspaceId)],
            ],
            onSuccess: () => {
                setOpenMenuWorkspaceId(null);
            },
            onError: (err) => {
                toast.error(extractApiError(err, "Unable to update workspace pin."));
            },
        }
    );

    useEffect(() => {
        if (activeModal) {
            document.body.style.overflow = "hidden";
        } else {
            document.body.style.overflow = "";
        }

        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setActiveModal(null);
                setOpenMenuWorkspaceId(null);
            }
        };

        const handleOutsideClick = (e) => {
            if (
                menuDismissRef.current &&
                !menuDismissRef.current.contains(e.target)
            ) {
                setOpenMenuWorkspaceId(null);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        document.addEventListener("mousedown", handleOutsideClick);
        return () => {
            document.body.style.overflow = "";
            window.removeEventListener("keydown", handleKeyDown);
            document.removeEventListener("mousedown", handleOutsideClick);
        };
    }, [activeModal]);

    const greetingName = useMemo(() => {
        if (userData?.first_name) return userData.first_name;
        if (userData?.full_name) {
            const part = userData.full_name.trim().split(/\s+/)[0];
            if (part) return part;
        }
        if (userData?.email) return userData.email.split("@")[0];
        return "there";
    }, [userData]);

    const workspaces = useMemo(
        () => (Array.isArray(dashboardData?.workspaces) ? dashboardData.workspaces : []),
        [dashboardData]
    );

    const visibleWorkspaces = useMemo(() => workspaces.slice(0, 3), [workspaces]);

    const recentActivities = useMemo(
        () =>
            Array.isArray(dashboardData?.recent_activities)
                ? dashboardData.recent_activities
                : [],
        [dashboardData]
    );

    const overviewStats = useMemo(() => {
        const stats = dashboardData?.stats || {};
        return [
            {
                id: "total-workspaces",
                value: String(Number(stats.total_workspaces) || 0),
                label: "Total Workspaces",
                icon: FaFolder,
                iconStyle: "bg-primary/15 text-primary border border-primary/25",
                cardTint: "bg-surface-container-low",
            },
            {
                id: "active-projects",
                value: String(Number(stats.active_projects) || 0),
                label: "Active Projects",
                icon: FaCheckCircle,
                iconStyle: "bg-tertiary/15 text-tertiary border border-tertiary/25",
                cardTint: "bg-surface-container-low",
            },
            {
                id: "tasks-in-progress",
                value: String(Number(stats.tasks_in_progress) || 0),
                label: "Tasks In Progress",
                icon: FaClock,
                iconStyle: "bg-brand-orange/15 text-brand-orange border border-brand-orange/25",
                cardTint: "bg-brand-orange/[0.04] dark:bg-surface-container-low",
            },
            {
                id: "completed-tasks",
                value: String(Number(stats.completed_tasks) || 0),
                label: "Completed Tasks",
                icon: FaFlag,
                iconStyle: "bg-secondary/15 text-secondary border border-secondary/25",
                cardTint: "bg-surface-container-low",
            },
        ];
    }, [dashboardData]);

    const showColdSkeleton = isLoading && !dashboardData;

    const handleOpenWorkspace = useCallback(
        (workspaceId) => {
            setOpenMenuWorkspaceId(null);
            navigate(`/work-space/${workspaceId}`);
        },
        [navigate]
    );

    const handleToggleMenu = useCallback((workspaceId) => {
        setOpenMenuWorkspaceId((prev) =>
            prev === workspaceId ? null : workspaceId
        );
    }, []);

    const handleTogglePin = useCallback(
        (ws) => {
            pinWorkspaceMutation.mutate({
                workspaceId: ws.id,
                isPinned: !ws.is_pinned,
            });
        },
        [pinWorkspaceMutation]
    );

    const handleNavigateTasks = useCallback(
        (ws) => {
            setOpenMenuWorkspaceId(null);
            navigate(
                `/work-space/${ws.id}/${ws.role === "manager" ? "tasks" : "my-tasks"}`
            );
        },
        [navigate]
    );

    return (
        <>
            <Helmet>
                <title>WorkPilot | Dashboard</title>
            </Helmet>

            <div className="min-h-dvh surface-level-0 text-text-main flex flex-col w-full flex-1 min-w-0 selection:bg-brand-orange selection:text-white">
                <div className="flex-1 flex flex-col min-w-0 w-full">
                    <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-4 sm:py-3 max-w-[1440px] w-full mx-auto">
                        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">
                            {/* LEFT / CENTER COLUMN */}
                            <div className="xl:col-span-8 min-w-0 flex flex-col gap-6 sm:gap-7">
                                {/* HERO BANNER */}
                                <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary-container/40 via-panel to-secondary-container/30 dark:from-surface-container-high dark:via-surface-container dark:to-surface-container-lowest border border-outline-variant/40 p-4 sm:p-6 md:p-8 shadow-level-2">
                                    <div className="absolute -top-20 -right-16 w-72 h-72 rounded-full bg-brand-orange/15 blur-3xl pointer-events-none" />
                                    <div className="absolute -bottom-20 right-1/4 w-60 h-60 rounded-full bg-brand-cyan/15 blur-3xl pointer-events-none" />

                                    <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                                        <div className="lg:col-span-7 min-w-0 w-full flex flex-col items-start">
                                            <div className="flex flex-wrap items-center justify-between gap-2 w-full mb-4">
                                                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-panel/80 dark:bg-surface-container-highest/80 border border-outline-variant/40 shadow-xs">
                                                    <span className="text-brand-orange text-xs">✦</span>
                                                    <span className="text-label-md font-semibold text-text-main">
                                                        Welcome back, {greetingName}!
                                                    </span>
                                                </div>
                                            </div>

                                            <h1 className="text-3xl sm:text-4xl font-extrabold font-display tracking-tight text-text-main leading-tight">
                                                Manage. Collaborate.{" "}
                                                <span className="relative inline-block text-brand-orange">
                                                    Achieve.
                                                    <svg
                                                        className="absolute -bottom-1.5 left-0 w-full h-2 text-brand-orange/50"
                                                        viewBox="0 0 120 10"
                                                        fill="none"
                                                        preserveAspectRatio="none"
                                                    >
                                                        <path
                                                            d="M2 8C35 2 85 2 118 6"
                                                            stroke="currentColor"
                                                            strokeWidth="3"
                                                            strokeLinecap="round"
                                                        />
                                                    </svg>
                                                </span>
                                            </h1>

                                            <p className="mt-3 text-body-lg text-text-muted">
                                                Your workspaces, projects and teams — all in one place.
                                            </p>

                                            <div className="mt-5 sm:mt-6 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-3.5 w-full sm:w-auto">
                                                <PrimaryBtn
                                                    type="button"
                                                    onClick={() => setActiveModal("create")}
                                                    text="Create Workspace"
                                                    icon={<FaPlus className="text-xs" />}
                                                    position="left"
                                                    className="w-full sm:w-auto min-h-[44px] px-5 py-3 rounded-lg text-label-lg"
                                                />
                                                <SecondaryBtn
                                                    type="button"
                                                    onClick={() => setActiveModal("join")}
                                                    text="Join Workspace"
                                                    icon={<FaUsers className="text-sm text-brand-orange" />}
                                                    position="left"
                                                    className="w-full sm:w-auto min-h-[44px] px-5 py-3 rounded-lg text-label-lg bg-panel/90"
                                                />
                                            </div>
                                        </div>

                                        <div className="lg:col-span-5 min-w-0 w-full">
                                            <Hero3DIllustration />
                                        </div>
                                    </div>
                                </section>

                                {/* YOUR WORKSPACES SECTION */}
                                <section ref={menuDismissRef} className="flex flex-col gap-4">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2.5">
                                            <FaThLarge className="text-brand-orange text-lg" />
                                            <h2 className="text-headline-sm sm:text-headline-md text-text-main">
                                                Your Workspaces
                                            </h2>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => navigate("/work-space")}
                                            className="inline-flex items-center gap-1.5 text-label-lg text-brand-orange hover:underline cursor-pointer"
                                        >
                                            <span>View all</span>
                                            <FaArrowRight className="text-xs" />
                                        </button>
                                    </div>

                                    {isError && !dashboardData ? (
                                        <div className="bg-panel dark:bg-surface-container rounded-2xl p-6 border border-outline-variant/40 shadow-level-2 flex flex-col items-center justify-center text-center gap-3">
                                            <FaExclamationTriangle className="text-amber-400 text-xl" />
                                            <p className="text-body-md text-text-muted">
                                                {extractApiError(
                                                    error,
                                                    "Could not load your workspaces right now."
                                                )}
                                            </p>
                                            <SecondaryBtn
                                                type="button"
                                                onClick={() => refetch()}
                                                text="Try Again"
                                                className="px-4 py-2 rounded-lg text-xs"
                                            />
                                        </div>
                                    ) : (
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                            {showColdSkeleton ? (
                                                [0, 1, 2].map((idx) => (
                                                    <div
                                                        key={idx}
                                                        className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col justify-between gap-5 min-h-[210px] animate-pulse"
                                                    >
                                                        <div className="flex items-start gap-3.5">
                                                            <div className="w-12 h-12 rounded-xl bg-card dark:bg-surface-container-highest shrink-0" />
                                                            <div className="flex-1 space-y-2">
                                                                <div className="h-4 w-32 rounded bg-card dark:bg-surface-container-highest" />
                                                                <div className="h-3 w-44 rounded bg-card/80 dark:bg-surface-container-highest/70" />
                                                                <div className="flex -space-x-2 pt-2">
                                                                    {[0, 1, 2].map((dot) => (
                                                                        <div
                                                                            key={dot}
                                                                            className="w-7 h-7 rounded-full bg-card dark:bg-surface-container-highest"
                                                                        />
                                                                    ))}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="space-y-2">
                                                            <div className="h-3 w-full rounded bg-card dark:bg-surface-container-highest" />
                                                            <div className="h-2 w-full rounded-full bg-card dark:bg-surface-container-highest" />
                                                        </div>
                                                    </div>
                                                ))
                                            ) : visibleWorkspaces.length === 0 ? (
                                                <div className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col items-center justify-center text-center gap-2 min-h-[210px]">
                                                    <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary border border-primary/30 flex items-center justify-center">
                                                        <FaFolder className="text-lg" />
                                                    </div>
                                                    <h3 className="text-title-md font-bold text-text-main mt-1">
                                                        No Workspaces Yet
                                                    </h3>
                                                    <p className="text-body-sm text-text-muted max-w-md">
                                                        Create your first operational hub or join an
                                                        existing squad using an invitation token.
                                                    </p>
                                                </div>
                                            ) : (
                                                visibleWorkspaces.map((ws) => (
                                                    <DashboardWorkspaceCard
                                                        key={ws.id}
                                                        ws={ws}
                                                        isMenuOpen={openMenuWorkspaceId === ws.id}
                                                        isPinPending={pinWorkspaceMutation.isPending}
                                                        isUserOnline={isUserOnline}
                                                        onOpenWorkspace={handleOpenWorkspace}
                                                        onToggleMenu={handleToggleMenu}
                                                        onTogglePin={handleTogglePin}
                                                        onNavigateTasks={handleNavigateTasks}
                                                    />
                                                ))
                                            )}

                                            <div className="relative overflow-hidden rounded-2xl p-5 border-2 border-dashed border-outline-variant/60 bg-panel/50 dark:bg-surface-container-low/50 hover:border-brand-orange/60 transition-colors flex flex-col items-center justify-center text-center gap-3 min-h-[210px]">
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveModal("create")}
                                                    aria-label="Create Workspace"
                                                    className="w-11 h-11 rounded-full bg-gradient-to-b from-brand-orange-light to-brand-orange-dark text-white flex items-center justify-center shadow-orange-glow hover:scale-105 transition-transform cursor-pointer"
                                                >
                                                    <FaPlus className="text-base" />
                                                </button>

                                                <div>
                                                    <h3 className="text-title-md text-text-main font-bold">
                                                        Create or Join a Workspace
                                                    </h3>
                                                    <p className="text-body-sm text-text-muted mt-0.5">
                                                        Start a new workspace or join with an invite
                                                    </p>
                                                </div>

                                                <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                                                    <PrimaryBtn
                                                        type="button"
                                                        onClick={() => setActiveModal("create")}
                                                        text="Create Workspace"
                                                        className="text-xs px-4 py-2 rounded-full"
                                                    />
                                                    <SecondaryBtn
                                                        type="button"
                                                        onClick={() => setActiveModal("join")}
                                                        text="Join Workspace"
                                                        className="text-xs px-4 py-2 rounded-full"
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </section>
                            </div>

                            {/* RIGHT COLUMN */}
                            <div className="xl:col-span-4 min-w-0 flex flex-col gap-6">
                                {/* QUICK OVERVIEW */}
                                <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                                    <div className="inline-flex items-center gap-2 self-start px-3 py-1.5 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/30">
                                        <FaChartBar className="text-brand-orange text-xs" />
                                        <span className="text-label-md font-bold text-text-main">
                                            Quick Overview
                                        </span>
                                    </div>

                                    <div className="grid grid-cols-2 gap-3.5">
                                        {overviewStats.map((stat) => {
                                            const Icon = stat.icon;
                                            return (
                                                <div
                                                    key={stat.id}
                                                    className={`${stat.cardTint} rounded-xl p-3.5 sm:p-4 border border-outline-variant/30 flex flex-col gap-2.5 transition-transform hover:-translate-y-0.5`}
                                                >
                                                    <div
                                                        className={`w-8 h-8 rounded-lg flex items-center justify-center ${stat.iconStyle}`}
                                                    >
                                                        <Icon className="text-sm" />
                                                    </div>
                                                    <div>
                                                        {showColdSkeleton ? (
                                                            <div className="h-6 w-12 rounded bg-card dark:bg-surface-container-highest animate-pulse" />
                                                        ) : (
                                                            <div className="text-2xl font-extrabold font-display text-text-main leading-none">
                                                                {stat.value}
                                                            </div>
                                                        )}
                                                        <div className="text-body-sm text-text-muted mt-1">
                                                            {stat.label}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </section>

                                {/* RECENT ACTIVITY */}
                                <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 border border-outline-variant/40 shadow-level-2 flex flex-col gap-4">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <FaHistory className="text-brand-orange text-sm" />
                                            <h3 className="text-title-md font-bold text-text-main">
                                                Recent Activity
                                            </h3>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                navigate(
                                                    visibleWorkspaces[0]?.id
                                                        ? `/work-space/${visibleWorkspaces[0].id}`
                                                        : "/work-space"
                                                )
                                            }
                                            className="inline-flex items-center gap-1 text-label-md text-brand-orange hover:underline cursor-pointer"
                                        >
                                            <span>View all</span>
                                            <FaArrowRight className="text-[10px]" />
                                        </button>
                                    </div>

                                    {showColdSkeleton ? (
                                        <div className="space-y-3 animate-pulse">
                                            {[0, 1, 2, 3].map((idx) => (
                                                <div
                                                    key={idx}
                                                    className="h-11 rounded-xl bg-card/60 dark:bg-surface-container-low"
                                                />
                                            ))}
                                        </div>
                                    ) : recentActivities.length === 0 ? (
                                        <div className="py-6 px-4 text-center rounded-xl border border-dashed border-outline-variant/40 text-body-sm text-text-muted">
                                            No recent activity across your workspaces yet.
                                        </div>
                                    ) : (
                                        <div className="relative flex flex-col gap-4 pl-3">
                                            <div className="absolute left-[15px] top-3 bottom-3 w-[1.5px] bg-outline-variant/40" />

                                            {recentActivities.slice(0, 5).map((item) => {
                                                const visual = getActivityVisual(item.action);
                                                return (
                                                    <div
                                                        key={item.id}
                                                        onClick={() =>
                                                            item.workspace_id &&
                                                            navigate(
                                                                `/work-space/${item.workspace_id}`
                                                            )
                                                        }
                                                        className={`relative flex items-start justify-between gap-2.5 ${item.workspace_id
                                                            ? "cursor-pointer hover:opacity-90"
                                                            : ""
                                                            }`}
                                                    >
                                                        <div className="flex items-start gap-3 min-w-0 flex-1">
                                                            <span
                                                                className={`relative z-10 mt-2.5 w-2 h-2 rounded-full shrink-0 ring-4 ring-panel dark:ring-surface-container ${visual.dotColor}`}
                                                            />

                                                            <ActivityAvatarBadge
                                                                src={item.actor_avatar_url}
                                                                name={item.actor_name}
                                                                badgeBg={visual.badgeBg}
                                                                badgeIcon={visual.badgeIcon}
                                                            />

                                                            <p className="text-body-sm text-text-muted leading-snug min-w-0 flex-1 break-words">
                                                                <strong className="text-text-main font-semibold">
                                                                    {item.actor_name || "System"}
                                                                </strong>{" "}
                                                                {item.summary}
                                                                {item.workspace_name && (
                                                                    <span className="text-text-main font-medium block sm:inline">
                                                                        {" "}
                                                                        • {item.workspace_name}
                                                                    </span>
                                                                )}
                                                            </p>
                                                        </div>

                                                        <span className="text-[11px] text-text-muted whitespace-nowrap shrink-0 pt-0.5">
                                                            {formatRelativeTime(item.created_at)}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </section>

                                {/* 3. PROMO CTA BANNER (Adaptive Light & Dark Theme) */}
                                <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-100/90 via-purple-100/60 to-blue-100/90 dark:from-[#0D1025] dark:via-[#17183B] dark:to-[#251E54] text-text-main dark:text-white p-5 sm:p-6 min-h-[178px] shadow-level-3 border border-outline-variant/30 dark:border-white/10 flex items-center">
                                    <svg
                                        viewBox="0 0 36 36"
                                        fill="none"
                                        className="w-6 h-6 text-indigo-500/30 dark:text-indigo-400/25 mb-2 shrink-0"
                                        aria-hidden="true"
                                    >
                                        <path
                                            d="M32 4L4 17L14 21L32 4ZM32 4L14 21V30L20 23L32 4ZM32 4L20 23L28 28L32 4Z"
                                            fill="currentColor"
                                        />
                                    </svg>

                                    <div className="relative z-10 flex flex-col items-start min-w-0 flex-1 max-w-full sm:max-w-[68%]">
                                        <div className="w-6 h-6 mb-2 rounded-md flex items-center justify-center text-indigo-600/60 dark:text-indigo-400/40">
                                            <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
                                                <path d="M21 3L3 10.53v.98l6.84 2.65L12.48 21h.98L21 3z" />
                                            </svg>
                                        </div>
                                        <h3 className="text-headline-sm text-text-main dark:text-white font-bold tracking-tight">
                                            Work better together!
                                        </h3>
                                        <p className="text-body-sm text-text-muted dark:text-slate-300 mt-1">
                                            Build, plan and grow with WorkPilot.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={() => navigate("/work-space")}
                                            className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900 text-white dark:bg-white dark:text-[#12132E] text-label-md font-bold shadow-md hover:opacity-90 active:scale-95 transition-all cursor-pointer"
                                        >
                                            <span>Explore Features</span>
                                            <FaArrowRight className="text-[10px]" />
                                        </button>
                                    </div>

                                    <RocketPromo3DIllustration />
                                </section>
                            </div>
                        </div>
                    </main>
                </div>

                {/* WORKSPACE MODALS */}
                {activeModal === "create" && (
                    <CreateWorkSpace setActiveModal={setActiveModal} />
                )}
                {activeModal === "join" && (
                    <JoinWorkSpace setActiveModal={setActiveModal} />
                )}
            </div>
        </>
    );
};

export default Dashboard;
