import React, { useState } from "react";
import { NavLink, useNavigate, useParams } from "react-router-dom";
import {
    FaCheck,
    FaClipboardList,
    FaCode,
    FaCog,
    FaCopy,
    FaFolderOpen,
    FaRegFileAlt,
    FaShieldAlt,
    FaStepBackward,
    FaTasks,
    FaThLarge,
    FaUsers,
} from "react-icons/fa";
import { useFetchApi } from "../../../coustom-hooks/UseCallApi";
import { useSocket } from "../../../context/SocketContext";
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
    const [imgFailed, setImgFailed] = useState(false);

    if (src && !imgFailed) {
        return (
            <img
                src={src}
                alt={name || "Workspace member"}
                title={title || name}
                onError={() => setImgFailed(true)}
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
    const [copied, setCopied] = useState(false);
    const navigate = useNavigate();

    const { data: overviewResponse } = useFetchApi(
        ["workspace-overview", workspaceId],
        `/workspaces/${workspaceId}/overview/`,
        {
            enabled: Boolean(workspaceId),
            staleTime: 30 * 1000,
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
        <header className="w-full bg-panel/90 dark:bg-surface-container/90 backdrop-blur-md border-b border-outline-variant/40 sticky z-30">
            <div className="max-w-[1440px] mx-auto px-4 sm:px-8">
                {/* Top Strip: Workspace Identity & Quick Telemetry */}
                <div className="py-3.5 flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant/25">
                    {/* Left: Workspace Avatar, Title & Role Pill */}
                    <div className="flex items-center gap-3.5 min-w-0">
                        <button
                            type="button"
                            className="flex items-center gap-1.5 text-text-muted hover:text-text-main transition-colors cursor-pointer mr-2 active:scale-95"
                            onClick={() => navigate("/work-space")}
                            title="Back to Workspaces"
                        >
                            <FaStepBackward size={18} />
                            <span className="text-[16px] font-medium">Back</span>
                        </button>
                        <div
                            style={avatarTintStyle}
                            className="w-10 h-10 rounded-xl bg-brand-orange/15 border border-brand-orange/30 text-brand-orange flex items-center justify-center shrink-0 shadow-xs"
                        >
                            <FaCode className="text-lg" />
                        </div>

                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h1 className="text-headline-sm text-text-main font-bold tracking-tight truncate">
                                    {displayWorkspaceName}
                                </h1>

                                {/* Workspace ID Pill */}
                                {shortIdLabel && (
                                    <span
                                        title={workspaceId}
                                        className="px-2 py-0.5 rounded bg-card dark:bg-surface-container-highest border border-outline-variant/40 text-[11px] font-mono text-text-muted"
                                    >
                                        #{shortIdLabel}
                                    </span>
                                )}

                                {/* Role Governance Badge */}
                                <span
                                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-label-caps ${
                                        isManager
                                            ? "bg-brand-orange/15 text-brand-orange border border-brand-orange/30"
                                            : "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30"
                                    }`}
                                >
                                    <FaShieldAlt className="text-[9px]" />
                                    {normalizedRole}
                                </span>
                            </div>

                            <p className="text-body-sm text-text-muted truncate">
                                {displayWorkspaceSubtitle}
                            </p>
                        </div>
                    </div>

                    {/* Right: Active Squad Avatars & Workspace Key Button */}
                    <div className="flex items-center gap-3 ml-auto">
                        {/* Online Squad Stack */}
                        <div
                            title={`${onlineCount} online of ${totalMembers} members`}
                            className="hidden sm:flex items-center gap-2 pr-3 border-r border-outline-variant/40"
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
                        <NotificationBell workspaceId={workspaceId} />

                        {/* Copy Workspace Key Trigger */}
                        {workspaceKey && (
                            <button
                                type="button"
                                onClick={handleCopyInvite}
                                title="Copy Workspace Key"
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-outline-variant/50 hover:border-brand-orange/60 text-xs font-mono text-text-main transition-all cursor-pointer active:scale-95 max-w-[230px]"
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
                    </div>
                </div>

                {/* Bottom Strip: Scannable Workspace Route Tabs */}
                <nav
                    aria-label="Workspace navigation"
                    className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1"
                >
                    {navigations.map((item) => {
                        const Icon = item.icon;
                        return (
                            <NavLink
                                key={item.label}
                                to={item.path || "."}
                                end={item.label === "Overview"}
                                className={({ isActive }) =>
                                    `group relative flex items-center gap-2 px-4 py-2.5 text-label-lg whitespace-nowrap rounded-t-lg transition-all duration-150 select-none ${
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
    );
};

export default React.memo(WorkspaceNavigation);
