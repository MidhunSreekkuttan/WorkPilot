import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { IoMdNotificationsOutline } from "react-icons/io";
import {
  FaBell,
  FaCheck,
  FaCheckDouble,
  FaComments,
  FaFolderOpen,
  FaLayerGroup,
  FaRegFileAlt,
  FaSpinner,
  FaTasks,
  FaTimes,
  FaTrashAlt,
  FaUserCheck,
  FaUserFriends,
  FaUserPlus,
} from "react-icons/fa";
import {
  acceptFriendRequest,
  declineFriendRequest,
  fetchFriendRequests,
} from "../configs/friendsApi";
import {
  acceptWorkspaceInvitationById,
  declineWorkspaceInvitationById,
  fetchMyWorkspaceInvitations,
} from "../configs/notificationApi";
import {
  applyFriendRequestAcceptedToCache,
  applyFriendRequestClearedToCache,
  applyWorkspaceInvitationAcceptedToCache,
  applyWorkspaceInvitationRemovedToCache,
} from "../configs/realtimeCache";
import { formatRelativeTime } from "../configs/taskHelpers";
import {
  extractApiError,
  syncWorkspaceCaches,
} from "../configs/workspaceHelpers";
import { useNotifications } from "../coustom-hooks/useNotifications";

const CATEGORY_META = {
  task: {
    label: "Task",
    icon: FaTasks,
    badgeClass:
      "bg-brand-orange/15 text-brand-orange border border-brand-orange/30",
    iconWrapClass: "bg-brand-orange/15 text-brand-orange",
  },
  workspace: {
    label: "Workspace",
    icon: FaLayerGroup,
    badgeClass:
      "bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/30",
    iconWrapClass: "bg-brand-emerald/15 text-brand-emerald",
  },
  project: {
    label: "Project",
    icon: FaFolderOpen,
    badgeClass:
      "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30",
    iconWrapClass: "bg-brand-cyan/15 text-brand-cyan",
  },
  social: {
    label: "Social",
    icon: FaUserFriends,
    badgeClass:
      "bg-indigo-500/15 text-indigo-400 border border-indigo-500/30",
    iconWrapClass: "bg-indigo-500/15 text-indigo-400",
  },
};

const getNotificationVisual = (item) => {
  if (item.notification_type === "workspace_file_uploaded") {
    return {
      ...CATEGORY_META.project,
      label: "Files",
      icon: FaRegFileAlt,
    };
  }
  if (item.notification_type === "chat_message_received") {
    return {
      ...CATEGORY_META.social,
      label: "Chat",
      icon: FaComments,
    };
  }
  if (item.notification_type === "friend_request_received") {
    return {
      ...CATEGORY_META.social,
      label: "Friend Request",
      icon: FaUserPlus,
    };
  }
  if (item.notification_type === "friend_request_accepted") {
    return {
      ...CATEGORY_META.social,
      label: "Connected",
      icon: FaUserCheck,
    };
  }
  if (item.notification_type === "workspace_invite_received") {
    return {
      ...CATEGORY_META.workspace,
      label: "Workspace Invite",
      icon: FaLayerGroup,
    };
  }
  return CATEGORY_META[item.category] || CATEGORY_META.task;
};

const resolveNotificationDestination = (item) => {
  if (item?.target_url && item.target_url.startsWith("/")) {
    return item.target_url;
  }
  if (item?.workspace_id) {
    if (item.project_id) {
      return `/work-space/${item.workspace_id}/projects/${item.project_id}`;
    }
    return `/work-space/${item.workspace_id}`;
  }
  return "/work-space";
};

const NotificationBell = ({ workspaceId = null, buttonClassName = "" }) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const containerRef = useRef(null);

  const [isOpen, setIsOpen] = useState(false);
  const [filterTab, setFilterTab] = useState("all"); // "all" | "unread"
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [onlyThisWorkspace, setOnlyThisWorkspace] = useState(false);
  const [busyRequestIds, setBusyRequestIds] = useState(() => new Set());
  const [busyWorkspaceInviteIds, setBusyWorkspaceInviteIds] = useState(
    () => new Set()
  );

  const activeWorkspaceScope =
    workspaceId && onlyThisWorkspace ? workspaceId : null;

  const { data: friendRequestsData } = useQuery({
    queryKey: ["friend-requests"],
    queryFn: fetchFriendRequests,
    enabled: isOpen,
  });

  const pendingIncomingRequestIds = useMemo(() => {
    const incoming = Array.isArray(friendRequestsData?.incoming)
      ? friendRequestsData.incoming
      : [];
    return new Set(incoming.map((req) => String(req.id)));
  }, [friendRequestsData]);

  const { data: myWorkspaceInvitesData } = useQuery({
    queryKey: ["my-workspace-invitations"],
    queryFn: fetchMyWorkspaceInvitations,
    enabled: isOpen,
  });

  const pendingWorkspaceInviteIds = useMemo(() => {
    const invites = Array.isArray(myWorkspaceInvitesData)
      ? myWorkspaceInvitesData
      : Array.isArray(myWorkspaceInvitesData?.results)
        ? myWorkspaceInvitesData.results
        : [];
    return new Set(invites.map((inv) => String(inv.id)));
  }, [myWorkspaceInvitesData]);

  const {
    notifications,
    unreadCount,
    isLoading,
    isError,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refresh,
    markAsRead,
    markAllAsRead,
    isMarkingAllRead,
    dismissNotification,
  } = useNotifications({
    workspaceId: activeWorkspaceScope,
    filterTab,
    categoryFilter,
    isOpen,
  });

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleClickOutside = (event) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

  const handleToggleOpen = () => {
    setIsOpen((prev) => !prev);
  };

  const handleItemClick = (item) => {
    if (!item.is_read) {
      markAsRead(item);
    }
    setIsOpen(false);
    navigate(resolveNotificationDestination(item));
  };

  const handleMarkAll = () => {
    if (unreadCount === 0 || isMarkingAllRead) return;
    markAllAsRead(undefined, {
      onError: () => {
        toast.error("Unable to mark notifications as read.");
      },
    });
  };

  const handleDismiss = (event, item) => {
    event.stopPropagation();
    dismissNotification(item, {
      onError: () => {
        toast.error("Unable to dismiss notification.");
      },
    });
  };

  const handleFriendRequestAction = async (event, item, action) => {
    event.stopPropagation();
    const requestId = item?.data?.request_id ? String(item.data.request_id) : "";
    if (!requestId || busyRequestIds.has(requestId)) return;

    setBusyRequestIds((prev) => {
      const next = new Set(prev);
      next.add(requestId);
      return next;
    });

    try {
      if (action === "accept") {
        const res = await acceptFriendRequest(requestId);
        applyFriendRequestAcceptedToCache(queryClient, {
          request_id: requestId,
          friend: res?.sender
            ? {
                ...res.sender,
                relationship_status: "friends",
                request_id: null,
              }
            : null,
        });
        toast.success(
          `You are now connected with ${res?.sender?.full_name || "your teammate"}.`
        );
      } else {
        const res = await declineFriendRequest(requestId);
        applyFriendRequestClearedToCache(queryClient, {
          request_id: requestId,
          sender_id: res?.sender?.id || item?.data?.sender_id,
          receiver_id: res?.receiver?.id,
        });
        toast.info("Friend request declined.");
      }

      if (!item.is_read) {
        markAsRead(item);
      }
      queryClient.invalidateQueries({ queryKey: ["friends"] });
      queryClient.invalidateQueries({ queryKey: ["friend-requests"] });
      queryClient.invalidateQueries({
        queryKey: ["friends-discover"],
        refetchType: "all",
      });
      queryClient.invalidateQueries({ queryKey: ["chats"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err) {
      toast.error(
        extractApiError(
          err,
          action === "accept"
            ? "Unable to accept friend request."
            : "Unable to decline friend request."
        )
      );
      queryClient.invalidateQueries({ queryKey: ["friend-requests"] });
    } finally {
      setBusyRequestIds((prev) => {
        const next = new Set(prev);
        next.delete(requestId);
        return next;
      });
    }
  };

  const handleWorkspaceInviteAction = async (event, item, action) => {
    event.stopPropagation();
    const invitationId = item?.data?.invitation_id
      ? String(item.data.invitation_id)
      : "";
    if (!invitationId || busyWorkspaceInviteIds.has(invitationId)) return;

    setBusyWorkspaceInviteIds((prev) => {
      const next = new Set(prev);
      next.add(invitationId);
      return next;
    });

    try {
      let targetWorkspaceId = item?.workspace_id
        ? String(item.workspace_id)
        : item?.data?.workspace_id
          ? String(item.data.workspace_id)
          : "";

      if (action === "accept") {
        const res = await acceptWorkspaceInvitationById(invitationId);
        const joinedWorkspace = res?.workspace;
        if (joinedWorkspace?.id) {
          targetWorkspaceId = String(joinedWorkspace.id);
        }

        await syncWorkspaceCaches(queryClient, joinedWorkspace, res?.role, {
          workspaceSummary: res?.workspace_dashboard || null,
          skipInvalidate: true,
        });

        applyWorkspaceInvitationAcceptedToCache(queryClient, {
          workspace_id: targetWorkspaceId,
          workspace: res?.workspace_dashboard || joinedWorkspace,
          invitation_id: res?.invitation_id || invitationId,
        });

        toast.success(
          res?.message ||
            `Joined "${joinedWorkspace?.name || item?.workspace_name || "workspace"}".`
        );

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
        if (targetWorkspaceId) {
          keysToInvalidate.push(
            ["workspace-invitations", targetWorkspaceId],
            ["workspace-members", targetWorkspaceId],
            ["workspace-overview", targetWorkspaceId]
          );
        } else {
          keysToInvalidate.push(
            ["workspace-members"],
            ["workspace-overview"]
          );
        }
        keysToInvalidate.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "all",
          });
        });
      } else {
        await declineWorkspaceInvitationById(invitationId);
        applyWorkspaceInvitationRemovedToCache(queryClient, {
          invitation_id: invitationId,
          workspace_id: targetWorkspaceId,
        });
        toast.info("Workspace invitation declined.");

        const declineKeys = [
          ["my-workspace-invitations"],
          ["notifications-feed"],
          ["notifications-unread-count"],
        ];
        if (targetWorkspaceId) {
          declineKeys.push(["workspace-invitations", targetWorkspaceId]);
        }
        declineKeys.forEach((queryKey) => {
          queryClient.invalidateQueries({
            queryKey,
            refetchType: "active",
          });
        });
      }

      if (!item.is_read) {
        markAsRead(item);
      }
    } catch (err) {
      toast.error(
        extractApiError(
          err,
          action === "accept"
            ? "Unable to accept workspace invitation."
            : "Unable to decline workspace invitation."
        )
      );
      queryClient.invalidateQueries({
        queryKey: ["my-workspace-invitations"],
        refetchType: "active",
      });
    } finally {
      setBusyWorkspaceInviteIds((prev) => {
        const next = new Set(prev);
        next.delete(invitationId);
        return next;
      });
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggleOpen}
        aria-label="Notifications"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        className={`relative text-text-muted hover:text-text-main transition-colors p-2 rounded-full hover:bg-surface-container cursor-pointer ${buttonClassName}`}
      >
        <IoMdNotificationsOutline className="text-2xl" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-orange text-white text-[10px] font-mono font-bold flex items-center justify-center border border-panel shadow-orange-glow">
            {badgeText}
          </span>
        )}
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Notifications feed"
          className="fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:right-0 sm:top-full sm:mt-2.5 sm:w-96 md:w-[420px] rounded-2xl bg-panel dark:bg-surface-container border border-outline-variant/50 shadow-level-3 z-50 overflow-hidden flex flex-col max-h-[min(78dvh,560px)]"
        >
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-outline-variant/35 bg-surface-container-low/70 dark:bg-surface-container-low flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FaBell className="text-brand-orange text-sm" />
              <h3 className="text-body-md font-bold text-text-main">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[11px] font-mono font-bold">
                  {badgeText} unread
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleMarkAll}
              disabled={unreadCount === 0 || isMarkingAllRead}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-orange hover:text-brand-orange-light disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {isMarkingAllRead ? (
                <FaSpinner className="animate-spin text-[11px]" />
              ) : (
                <FaCheckDouble className="text-[11px]" />
              )}
              <span>Mark all read</span>
            </button>
          </div>

          {/* Filter Bar */}
          <div className="px-4 py-2.5 border-b border-outline-variant/30 flex flex-wrap items-center justify-between gap-2 bg-panel/60 dark:bg-surface-container">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-card dark:bg-surface-container-highest border border-outline-variant/40">
              <button
                type="button"
                onClick={() => setFilterTab("all")}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  filterTab === "all"
                    ? "bg-panel dark:bg-surface-container text-text-main shadow-xs"
                    : "text-text-muted hover:text-text-main"
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setFilterTab("unread")}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                  filterTab === "unread"
                    ? "bg-panel dark:bg-surface-container text-brand-orange shadow-xs"
                    : "text-text-muted hover:text-text-main"
                }`}
              >
                Unread{unreadCount > 0 ? ` (${badgeText})` : ""}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {workspaceId && (
                <button
                  type="button"
                  onClick={() => setOnlyThisWorkspace((prev) => !prev)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                    onlyThisWorkspace
                      ? "bg-brand-cyan/15 text-brand-cyan border-brand-cyan/40"
                      : "bg-surface-container-lowest text-text-muted border-outline-variant/40 hover:text-text-main"
                  }`}
                >
                  This workspace
                </button>
              )}

              <select
                aria-label="Filter notifications by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-2 py-1 rounded-lg text-[11px] font-medium bg-surface-container-lowest text-text-main border border-outline-variant/40 focus:outline-none focus:border-brand-orange cursor-pointer"
              >
                <option value="all">All types</option>
                <option value="task">Tasks</option>
                <option value="workspace">Workspaces</option>
                <option value="project">Projects</option>
                <option value="social">Social</option>
              </select>
            </div>
          </div>

          {/* Notification Items List */}
          <div className="flex-1 overflow-y-auto custom-scrollbar divide-y divide-outline-variant/25">
            {isLoading && (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((slot) => (
                  <div
                    key={slot}
                    className="flex items-start gap-3 animate-pulse"
                  >
                    <div className="w-9 h-9 rounded-xl bg-card dark:bg-surface-container-highest shrink-0" />
                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="h-3.5 w-3/4 rounded bg-card dark:bg-surface-container-highest" />
                      <div className="h-3 w-full rounded bg-card/80 dark:bg-surface-container-highest/70" />
                      <div className="h-2.5 w-1/3 rounded bg-card/60 dark:bg-surface-container-highest/50" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!isLoading && isError && (
              <div className="px-5 py-8 text-center flex flex-col items-center gap-3">
                <p className="text-body-sm text-text-muted">
                  Could not load notifications right now.
                </p>
                <button
                  type="button"
                  onClick={refresh}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-brand-orange/15 text-brand-orange border border-brand-orange/30 hover:bg-brand-orange/25 transition-colors cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {!isLoading && !isError && notifications.length === 0 && (
              <div className="px-6 py-10 text-center flex flex-col items-center gap-2">
                <div className="w-11 h-11 rounded-2xl bg-card dark:bg-surface-container-highest border border-outline-variant/40 flex items-center justify-center text-text-muted mb-1">
                  <IoMdNotificationsOutline className="text-2xl" />
                </div>
                <p className="text-body-md font-semibold text-text-main">
                  {filterTab === "unread"
                    ? "No unread notifications"
                    : "You're all caught up"}
                </p>
                <p className="text-body-sm text-text-muted max-w-[260px]">
                  {filterTab === "unread"
                    ? "Switch to All to review previously seen updates."
                    : "Task assignments, project updates, and workspace alerts will appear here."}
                </p>
              </div>
            )}

            {!isLoading &&
              !isError &&
              notifications.map((item) => {
                const visual = getNotificationVisual(item);
                const CategoryIcon = visual.icon;
                const isHigh = item.priority === "high";

                return (
                  <div
                    key={item.id}
                    role="menuitem"
                    tabIndex={0}
                    onClick={() => handleItemClick(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleItemClick(item);
                      }
                    }}
                    className={`group relative px-4 py-3.5 flex items-start gap-3 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand-orange/60 ${
                      !item.is_read
                        ? "bg-brand-orange/[0.06] hover:bg-brand-orange/[0.11]"
                        : "hover:bg-card/70 dark:hover:bg-surface-container-high/50"
                    } ${isHigh && !item.is_read ? "border-l-2 border-l-brand-orange" : ""}`}
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${visual.iconWrapClass}`}
                    >
                      <CategoryIcon className="text-sm" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-sm leading-snug line-clamp-1 break-words ${
                            !item.is_read
                              ? "font-bold text-text-main"
                              : "font-medium text-text-main/90"
                          }`}
                        >
                          {item.title}
                        </p>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!item.is_read && (
                            <span
                              title="Unread"
                              className="w-2 h-2 rounded-full bg-brand-orange shrink-0"
                            />
                          )}
                          <button
                            type="button"
                            onClick={(e) => handleDismiss(e, item)}
                            title="Dismiss notification"
                            aria-label="Dismiss notification"
                            className="p-1 rounded-md text-text-placeholder hover:text-error hover:bg-error/10 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-all cursor-pointer"
                          >
                            <FaTrashAlt className="text-[11px]" />
                          </button>
                        </div>
                      </div>

                      {item.message && (
                        <p className="text-xs text-text-muted mt-0.5 line-clamp-2 break-words leading-relaxed">
                          {item.message}
                        </p>
                      )}

                      {item.notification_type === "friend_request_received" &&
                        item.data?.request_id &&
                        pendingIncomingRequestIds.has(String(item.data.request_id)) && (
                          <div className="flex items-center gap-2 mt-2">
                            <button
                              type="button"
                              disabled={busyRequestIds.has(String(item.data.request_id))}
                              onClick={(e) => handleFriendRequestAction(e, item, "accept")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/40 hover:bg-brand-emerald/25 disabled:opacity-55 cursor-pointer transition-colors"
                            >
                              {busyRequestIds.has(String(item.data.request_id)) ? (
                                <FaSpinner className="animate-spin text-[10px]" />
                              ) : (
                                <FaCheck className="text-[10px]" />
                              )}
                              <span>Accept</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyRequestIds.has(String(item.data.request_id))}
                              onClick={(e) => handleFriendRequestAction(e, item, "decline")}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-error/15 text-error border border-error/40 hover:bg-error/25 disabled:opacity-55 cursor-pointer transition-colors"
                            >
                              <FaTimes className="text-[10px]" />
                              <span>Decline</span>
                            </button>
                          </div>
                        )}

                      {item.notification_type === "workspace_invite_received" &&
                        item.data?.invitation_id &&
                        pendingWorkspaceInviteIds.has(String(item.data.invitation_id)) && (
                          <div className="flex items-center gap-2 mt-2">
                            <button
                              type="button"
                              disabled={busyWorkspaceInviteIds.has(
                                String(item.data.invitation_id)
                              )}
                              onClick={(e) =>
                                handleWorkspaceInviteAction(e, item, "accept")
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/40 hover:bg-brand-emerald/25 disabled:opacity-55 cursor-pointer transition-colors"
                            >
                              {busyWorkspaceInviteIds.has(
                                String(item.data.invitation_id)
                              ) ? (
                                <FaSpinner className="animate-spin text-[10px]" />
                              ) : (
                                <FaCheck className="text-[10px]" />
                              )}
                              <span>Accept</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyWorkspaceInviteIds.has(
                                String(item.data.invitation_id)
                              )}
                              onClick={(e) =>
                                handleWorkspaceInviteAction(e, item, "decline")
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-error/15 text-error border border-error/40 hover:bg-error/25 disabled:opacity-55 cursor-pointer transition-colors"
                            >
                              <FaTimes className="text-[10px]" />
                              <span>Decline</span>
                            </button>
                          </div>
                        )}

                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${visual.badgeClass}`}
                        >
                          {visual.label}
                        </span>

                        {isHigh && (
                          <span className="px-1.5 py-0.5 rounded bg-error/15 text-error border border-error/30 text-[10px] font-mono font-bold uppercase">
                            High
                          </span>
                        )}

                        {item.workspace_name && (
                          <span className="text-[11px] text-text-muted truncate max-w-[140px]">
                            • {item.workspace_name}
                          </span>
                        )}

                        <span className="text-[11px] font-mono text-text-placeholder ml-auto">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>

          {/* Pagination Footer */}
          {hasNextPage && (
            <div className="p-2.5 border-t border-outline-variant/30 bg-surface-container-low/60 dark:bg-surface-container-low text-center">
              <button
                type="button"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="w-full py-2 rounded-xl text-xs font-semibold text-text-main hover:bg-card dark:hover:bg-surface-container-high border border-outline-variant/40 transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {isFetchingNextPage ? (
                  <>
                    <FaSpinner className="animate-spin text-xs" />
                    <span>Loading more...</span>
                  </>
                ) : (
                  <span>Load more notifications</span>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default NotificationBell;

