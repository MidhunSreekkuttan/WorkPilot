import React, { useEffect, useState } from "react";
import { NavLink, useLocation, useNavigate, useParams } from "react-router-dom";
import {
    FaCheck,
    FaClipboardList,
    FaCode,
    FaCog,
    FaCopy,
    FaEllipsisV,
    FaFolderOpen,
    FaRegFileAlt,
    FaShieldAlt,
    FaStepBackward,
    FaTasks,
    FaThLarge,
    FaTimes,
    FaUsers,
} from "react-icons/fa";
import { useFetchApi } from "../../../coustom-hooks/UseCallApi";
import { useSocket } from "../../../context/SocketContext";
import { resolveBackendUrl } from "../../../configs/AxiosInstance";
import NotificationBell from "../../../components/NotificationBell";

const getInitials = (name) => {
    if (!name) return "?";
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return parts[0].slice(0, 2).toUpperCase();
};

const NavMemberAvatar = ({ src, name, title }) => {
    const [failedSrc, setFailedSrc] = useState("");
    const resolvedSrc = resolveBackendUrl(src);

    if (resolvedSrc && failedSrc !== resolvedSrc) {
        return (
            <img
                src={resolvedSrc}
                alt={name || "Workspace member"}
                title={title || name}
                onError={() => setFailedSrc(resolvedSrc)}
                className="w-7 h-7 rounded-full object-cover ring-2 ring-panel dark:ring-surface-container"
            />
        );
    }

    return (
        <div
            title={title || name}
            className="w-7 h-7 rounded-full ring-2 ring-panel dark:ring-surface-container bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-bold flex items-center justify-center"
        >
            {getInitials(name)}
        </div>
    );
};

const workspaceNavigations = (workspaceId, counts) => ({
    manager: [
        { label: "Overview", path: `/work-space/${workspaceId}`, icon: FaThLarge },
        {
            label: "Projects",
            path: `/work-space/${workspaceId}/projects`,
            icon: FaFolderOpen,
            badge: counts.projects,
        },
        {
            label: "Tasks",
            path: `/work-space/${workspaceId}/tasks`,
            icon: FaTasks,
            badge: counts.openTasks,
        },
        {
            label: "Members",
            path: `/work-space/${workspaceId}/members`,
            icon: FaUsers,
            badge: counts.members,
        },
        { label: "Files", path: `/work-space/${workspaceId}/files`, icon: FaRegFileAlt },
        { label: "Settings", path: `/work-space/${workspaceId}/settings`, icon: FaCog },
    ],
    member: [
        { label: "Overview", path: `/work-space/${workspaceId}`, icon: FaThLarge },
        {
            label: "Projects",
            path: `/work-space/${workspaceId}/projects`,
            icon: FaFolderOpen,
            badge: counts.projects,
        },
        {
            label: "My Tasks",
            path: `/work-space/${workspaceId}/my-tasks`,
            icon: FaClipboardList,
            badge: counts.myPendingTasks,
        },
        { label: "Files", path: `/work-space/${workspaceId}/files`, icon: FaRegFileAlt },
    ],
});

const WorkspaceNavigation = ({
    role: propRole,
    workspaceName: propWorkspaceName,
    workspaceSubtitle: propWorkspaceSubtitle,
}) => {
    const { workspaceId } = useParams();
    const { pathname } = useLocation();
    const [copied, setCopied] = useState(false);
    const [drawerPathname, setDrawerPathname] = useState(null);
    const navigate = useNavigate();

    const isDrawerOpen = drawerPathname === pathname;

    useEffect(() => {
        if (!isDrawerOpen) return undefined;

        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";

        const handleKeyDown = (e) => {
            if (e.key === "Escape") {
                setDrawerPathname(null);
            }
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => {
            document.body.style.overflow = prevOverflow;
            window.removeEventListener("keydown", handleKeyDown);
        };
    }, [isDrawerOpen]);

    const { data: overviewResponse } = useFetchApi(
        ["workspace-overview", workspaceId],
        `/workspaces/${workspaceId}/overview/`,
        {
            enabled: Boolean(workspaceId),
        }
    );

    const overview = overviewResponse?.data || {};
    const workspace = overview.workspace || {};
    const kpis = overview.kpis || {};
    const squadRoster = Array.isArray(overview.squad_roster)
        ? overview.squad_roster
        : [];

    // Safely support both role="manager" and role={["manager"]}.
    const rawRole = workspace.role || propRole || "member";
    const normalizedRole = (Array.isArray(rawRole) ? rawRole[0] : rawRole) || "member";
    const isManager = normalizedRole === "manager";

    const displayWorkspaceName = workspace.name || propWorkspaceName || "Workspace";
    const displayWorkspaceSubtitle =
        workspace.description !== undefined
            ? workspace.description || "Workspace Collaboration Hub"
            : propWorkspaceSubtitle || "Workspace Collaboration Hub";

    const counts = {
        projects:
            kpis.projects_total !== undefined ? String(kpis.projects_total) : null,
        openTasks:
            kpis.open_tasks_count !== undefined ? String(kpis.open_tasks_count) : null,
        members:
            workspace.member_count !== undefined ? String(workspace.member_count) : null,
        myPendingTasks:
            kpis.my_pending_tasks !== undefined ? String(kpis.my_pending_tasks) : null,
    };

    const navigations = workspaceNavigations(workspaceId, counts)[normalizedRole] || [];
    const { isUserOnline } = useSocket();

    const membersWithPresence = squadRoster.map((member) => ({
        ...member,
        online: isUserOnline(member.user_id),
    }));
    const prioritizedMembers = [...membersWithPresence].sort(
        (a, b) => Number(b.online) - Number(a.online)
    );
    const visibleMembers = prioritizedMembers.slice(0, 3);
    const totalMembers = Number(workspace.member_count) || membersWithPresence.length;
    const onlineCount = membersWithPresence.filter((m) => m.online).length;
    const extraMembers = Math.max(0, totalMembers - visibleMembers.length);

    const shortIdLabel = workspaceId
        ? workspaceId.split("-")[0].toUpperCase()
        : "";
    const workspaceKey =
        workspace.slug || (shortIdLabel ? `WP-${shortIdLabel}` : "");

    const handleCopyInvite = async () => {
        if (!workspaceKey) return;
        try {
            await navigator.clipboard.writeText(workspaceKey);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch {
            // Fallback if clipboard permission is denied
        }
    };

    const avatarTintStyle = workspace.avatar_color
        ? {
            backgroundColor: `${workspace.avatar_color}22`,
            borderColor: `${workspace.avatar_color}4D`,
            color: workspace.avatar_color,
        }
        : undefined;

    return (
        <>
            <header className="w-full relative lg:sticky lg:top-0 z-30">
                <div
                    aria-hidden="true"
                    className="absolute inset-0 z-0 pointer-events-none bg-panel/90 dark:bg-surface-container/90 backdrop-blur-md border-b border-outline-variant/40"
                />
                <div className="relative z-10 max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8">
                    {/* Top Strip: Workspace Identity & Quick Telemetry */}
                    <div className="py-2.5 sm:py-3 flex items-center justify-between gap-2.5 sm:gap-4 lg:border-b lg:border-outline-variant/25">
                        {/* Left: Back + Workspace Avatar, Title & Role Pill */}
                        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                            <button
                                type="button"
                                className="flex items-center justify-center gap-1.5 min-w-[36px] min-h-[36px] text-text-muted hover:text-text-main transition-colors cursor-pointer active:scale-95 shrink-0"
                                onClick={() => navigate("/work-space")}
                                title="Back to Workspaces"
                                aria-label="Back to Workspaces"
                            >
                                <FaStepBackward className="text-base sm:text-lg" />
                                <span className="text-sm sm:text-[15px] font-medium hidden sm:inline">Back</span>
                            </button>
                            <div
                                style={avatarTintStyle}
                                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0 shadow-xs"
                            >
                                <FaCode className="text-base sm:text-lg" />
                            </div>

                            <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                                    <h1 className="text-base sm:text-headline-sm text-text-main font-bold tracking-tight truncate max-w-full">
                                        {displayWorkspaceName}
                                    </h1>

                                    {/* Workspace ID Pill */}
                                    {shortIdLabel && (
                                        <span
                                            title={workspaceId}
                                            className="hidden xl:inline-flex px-2 py-0.5 rounded bg-card dark:bg-surface-container-highest border border-outline-variant/40 text-[11px] font-mono text-text-muted shrink-0"
                                        >
                                            #{shortIdLabel}
                                        </span>
                                    )}

                                    {/* Role Governance Badge */}
                                    <span
                                        className={`inline-flex items-center gap-1 px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-label-caps shrink-0 ${
                                            isManager
                                                ? "bg-brand-orange/15 text-brand-orange border border-brand-orange/30"
                                                : "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30"
                                        }`}
                                    >
                                        <FaShieldAlt className="text-[9px]" />
                                        {normalizedRole}
                                    </span>
                                </div>

                                <p className="text-body-sm text-text-muted truncate hidden sm:block">
                                    {displayWorkspaceSubtitle}
                                </p>
                            </div>
                        </div>

                        {/* Right: Active Squad Avatars, Key & Mobile Drawer Trigger */}
                        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
                            {/* Online Squad Stack (xl+) */}
                            <div
                                title={`${onlineCount} online of ${totalMembers} members`}
                                className="hidden xl:flex items-center gap-2 pr-3 border-r border-outline-variant/40"
                            >
                                <div className="flex -space-x-2">
                                    {visibleMembers.map((member) => (
                                        <NavMemberAvatar
                                            key={member.id}
                                            src={member.avatar_url}
                                            name={member.name}
                                            title={`${member.name} (${member.online ? "Online" : "Offline"})`}
                                        />
                                    ))}
                                    {extraMembers > 0 && (
                                        <div className="w-7 h-7 rounded-full ring-2 ring-panel dark:ring-surface-container bg-card dark:bg-surface-container-highest text-text-muted text-[10px] font-bold flex items-center justify-center">
                                            +{extraMembers}
                                        </div>
                                    )}
                                </div>
                                <span
                                    className={`inline-flex items-center gap-1.5 text-label-md font-mono ${
                                        onlineCount > 0 ? "text-brand-emerald" : "text-text-muted"
                                    }`}
                                >
                                    <span
                                        className={`w-1.5 h-1.5 rounded-full ${
                                            onlineCount > 0
                                                ? "bg-brand-emerald animate-pulse"
                                                : "bg-text-placeholder"
                                        }`}
                                    />
                                    {onlineCount} Active
                                </span>
                            </div>

                            {/* Workspace Notifications */}
                            <NotificationBell
                                workspaceId={workspaceId}
                                buttonClassName="w-10 h-10 flex items-center justify-center"
                            />

                            {/* Copy Workspace Key Trigger (lg+) */}
                            {workspaceKey && (
                                <button
                                    type="button"
                                    onClick={handleCopyInvite}
                                    title="Copy Workspace Key"
                                    className="hidden lg:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/50 hover:border-brand-orange/60 text-xs font-mono text-text-main transition-all cursor-pointer active:scale-95 max-w-[165px] xl:max-w-[200px]"
                                >
                                    <span className="text-text-muted shrink-0">KEY:</span>
                                    <span className="font-semibold text-brand-orange truncate">
                                        {workspaceKey}
                                    </span>
                                    {copied ? (
                                        <FaCheck className="text-brand-emerald text-xs shrink-0" />
                                    ) : (
                                        <FaCopy className="text-text-muted hover:text-text-main text-xs transition-colors shrink-0" />
                                    )}
                                </button>
                            )}

                            {/* Slide-over Workspace Drawer Trigger (< lg) */}
                            <button
                                type="button"
                                onClick={() => setDrawerPathname(pathname)}
                                aria-label="Open workspace menu"
                                aria-expanded={isDrawerOpen}
                                className="lg:hidden w-10 h-10 rounded-xl bg-surface-container-lowest border border-outline-variant/40 text-text-main hover:border-brand-orange/50 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                            >
                                <FaEllipsisV className="text-sm" />
                            </button>
                        </div>
                    </div>

                    {/* Bottom Strip: Scannable Workspace Route Tabs (Desktop lg+) */}
                    <nav
                        aria-label="Workspace navigation"
                        className="hidden lg:flex items-center gap-1 xl:gap-1.5 overflow-x-auto no-scrollbar pt-1"
                    >
                        {navigations.map((item) => {
                            const Icon = item.icon;
                            return (
                                <NavLink
                                    key={item.label}
                                    to={item.path || "."}
                                    end={item.label === "Overview"}
                                    className={({ isActive }) =>
                                        `group relative flex items-center gap-1.5 xl:gap-2 px-3 xl:px-4 py-2.5 min-h-[42px] text-label-md xl:text-label-lg whitespace-nowrap rounded-t-lg transition-all duration-150 select-none shrink-0 ${
                                            isActive
                                                ? "text-brand-orange font-semibold bg-brand-orange/[0.06]"
                                                : "text-text-muted hover:text-text-main hover:bg-card/60"
                                        }`
                                    }
                                >
                                    {({ isActive }) => (
                                        <>
                                            <Icon
                                                className={`text-sm shrink-0 transition-transform duration-150 ${
                                                    isActive
                                                        ? "text-brand-orange scale-105"
                                                        : "text-text-muted group-hover:text-text-main"
                                                }`}
                                            />
                                            <span>{item.label}</span>

                                            {item.badge !== null && item.badge !== undefined && (
                                                <span
                                                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold transition-colors ${
                                                        isActive
                                                            ? "bg-brand-orange/20 text-brand-orange"
                                                            : "bg-card dark:bg-surface-container-highest text-text-muted"
                                                    }`}
                                                >
                                                    {item.badge}
                                                </span>
                                            )}

                                            {/* Active Bottom Glow Indicator */}
                                            <span
                                                className={`absolute inset-x-0 bottom-0 h-[2.5px] rounded-t-full transition-all duration-200 ${
                                                    isActive
                                                        ? "bg-gradient-to-r from-brand-orange-light to-brand-orange-dark shadow-orange-glow opacity-100"
                                                        : "bg-transparent opacity-0"
                                                }`}
                                            />
                                        </>
                                    )}
                                </NavLink>
                            );
                        })}
                    </nav>
                </div>
            </header>

            {/* Mobile/Tablet Workspace Slide-Over Drawer (< lg) */}
            {isDrawerOpen && (
                <div
                    aria-hidden="true"
                    onClick={() => setDrawerPathname(null)}
                    className="fixed inset-0 z-[45] bg-background/75 backdrop-blur-xs lg:hidden"
                />
            )}

            <aside
                aria-label="Workspace drawer navigation"
                className={`fixed inset-y-0 right-0 z-50 w-72 max-w-[85vw] h-dvh bg-panel dark:bg-surface-container border-l border-outline-variant/40 flex flex-col p-4 lg:hidden transform transition-transform duration-200 ease-out overflow-y-auto custom-scrollbar ${
                    isDrawerOpen ? "translate-x-0 shadow-2xl" : "translate-x-full pointer-events-none"
                }`}
            >
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-outline-variant/30">
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div
                            style={avatarTintStyle}
                            className="w-9 h-9 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0"
                        >
                            <FaCode className="text-base" />
                        </div>
                        <div className="min-w-0">
                            <p className="text-label-lg text-text-main font-bold truncate">
                                {displayWorkspaceName}
                            </p>
                            <span className="text-[11px] font-mono text-text-muted capitalize">
                                {normalizedRole} • {onlineCount} active
                            </span>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setDrawerPathname(null)}
                        aria-label="Close workspace menu"
                        className="w-10 h-10 rounded-xl text-text-muted hover:text-text-main hover:bg-card flex items-center justify-center transition-colors cursor-pointer shrink-0"
                    >
                        <FaTimes />
                    </button>
                </div>

                {workspaceKey && (
                    <button
                        type="button"
                        onClick={handleCopyInvite}
                        className="mt-3 w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-surface-container-lowest border border-outline-variant/40 hover:border-brand-orange/50 text-xs font-mono text-text-main cursor-pointer"
                    >
                        <span className="truncate">
                            <span className="text-text-muted">KEY: </span>
                            <strong className="text-brand-orange">{workspaceKey}</strong>
                        </span>
                        {copied ? (
                            <FaCheck className="text-brand-emerald shrink-0" />
                        ) : (
                            <FaCopy className="text-text-muted shrink-0" />
                        )}
                    </button>
                )}

                <nav className="flex flex-col gap-1.5 mt-4">
                    {navigations.map((item) => {
                        const Icon = item.icon;
                        return (
                            <NavLink
                                key={item.label}
                                to={item.path || "."}
                                end={item.label === "Overview"}
                                onClick={() => setDrawerPathname(null)}
                                className={({ isActive }) =>
                                    `flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl text-body-md font-medium transition-colors ${
                                        isActive
                                            ? "bg-gradient-to-r from-brand-orange to-brand-orange-dark text-white shadow-orange-glow font-semibold"
                                            : "text-text-muted hover:text-text-main hover:bg-card"
                                    }`
                                }
                            >
                                <Icon className="text-base shrink-0" />
                                <span className="flex-1 truncate">{item.label}</span>
                                {item.badge !== null && item.badge !== undefined && (
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-background/25">
                                        {item.badge}
                                    </span>
                                )}
                            </NavLink>
                        );
                    })}
                </nav>

                <div className="flex-1 min-h-4" />

                <div className="pt-4 border-t border-outline-variant/30 pb-safe">
                    <button
                        type="button"
                        onClick={() => {
                            setDrawerPathname(null);
                            navigate("/work-space");
                        }}
                        className="w-full min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-card hover:bg-card-hover border border-outline-variant/40 text-xs font-semibold text-text-main cursor-pointer"
                    >
                        <FaStepBackward className="text-xs" />
                        <span>All Workspaces</span>
                    </button>
                </div>
            </aside>
        </>
    );
};

export default React.memo(WorkspaceNavigation);
