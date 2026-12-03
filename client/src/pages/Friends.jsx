import { useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaCheck,
  FaClock,
  FaComments,
  FaLayerGroup,
  FaPaperPlane,
  FaPlus,
  FaSearch,
  FaSpinner,
  FaTimes,
  FaUserCheck,
  FaUserFriends,
  FaUserMinus,
  FaUserPlus,
  FaUsers,
} from "react-icons/fa";
import AxiosInstance from "../configs/AxiosInstance";
import {
  acceptFriendRequest,
  cancelFriendRequest,
  declineFriendRequest,
  discoverUsers,
  fetchFriendRequests,
  fetchFriends,
  removeFriend,
  sendFriendRequest,
} from "../configs/friendsApi";
import { formatRelativeTime, getInitials } from "../configs/taskHelpers";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../configs/UseBtn";
import { extractApiError } from "../configs/workspaceHelpers";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";
import { useFetchApi, useMutateApi } from "../coustom-hooks/UseCallApi";

const normalizeTabParam = (rawTab) => {
  const value = String(rawTab || "friends").toLowerCase();
  if (value === "requests" || value === "pending") return "requests";
  if (value === "discover" || value === "find") return "discover";
  return "friends";
};

const FriendAvatar = ({ src, name, online = false, sizeClass = "w-12 h-12" }) => {
  const [failedSrc, setFailedSrc] = useState("");
  const showImage = Boolean(src) && failedSrc !== src;

  return (
    <div className="relative shrink-0">
      {showImage ? (
        <img
          src={src}
          alt={name || "User"}
          onError={() => setFailedSrc(src)}
          className={`${sizeClass} rounded-full object-cover ring-2 ring-surface-container-highest`}
        />
      ) : (
        <div
          className={`${sizeClass} rounded-full bg-brand-orange/15 text-brand-orange border border-brand-orange/30 font-mono font-bold text-sm flex items-center justify-center ring-2 ring-surface-container-highest`}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          title="Online now"
          className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-brand-emerald border-2 border-panel dark:border-surface-container-low"
        />
      )}
    </div>
  );
};

const CardSkeletonGrid = ({ count = 6 }) => (
  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
    {Array.from({ length: count }).map((_, index) => (
      <div
        key={index}
        className="h-48 rounded-xl bg-card/50 dark:bg-surface-container-low border border-outline-variant/40 p-5 animate-pulse flex flex-col justify-between"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-full bg-card dark:bg-surface-container-highest shrink-0" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-2/3 rounded bg-card dark:bg-surface-container-highest" />
            <div className="h-3 w-1/2 rounded bg-card/80 dark:bg-surface-container-highest/70" />
          </div>
        </div>
        <div className="h-3 w-4/5 rounded bg-card/70 dark:bg-surface-container-highest/60" />
        <div className="h-9 w-full rounded-lg bg-card dark:bg-surface-container-highest" />
      </div>
    ))}
  </div>
);

const Friends = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useGlobalUserContext();
  const { isUserOnline } = useSocket();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = normalizeTabParam(searchParams.get("tab"));

  // Search states + 300ms debounced values
  const [friendsSearchInput, setFriendsSearchInput] = useState("");
  const [debouncedFriendsSearch, setDebouncedFriendsSearch] = useState("");
  const [discoverInput, setDiscoverInput] = useState("");
  const [debouncedDiscoverQuery, setDebouncedDiscoverQuery] = useState("");

  // Modals & per-row pending tracking
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [identifierInput, setIdentifierInput] = useState("");
  const [addModalError, setAddModalError] = useState("");
  const [friendToRemove, setFriendToRemove] = useState(null);
  const [inviteTargetFriend, setInviteTargetFriend] = useState(null);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [inviteRole, setInviteRole] = useState("member");
  const [inviteModalError, setInviteModalError] = useState("");
  const [pendingActionIds, setPendingActionIds] = useState(() => new Set());

  const inviteInputRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmedQuery = friendsSearchInput.trim()
      setDebouncedFriendsSearch(trimmedQuery);
      setSearchParams((prev) => {
        if (trimmedQuery) {
          prev.set("search-friend", trimmedQuery)
        } else {
          prev.delete("search-friend")
        }
        return prev
      })
    }, 300);
    return () => clearTimeout(timer);
  }, [friendsSearchInput]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmedQuery = discoverInput.trim()
      setDebouncedDiscoverQuery(trimmedQuery);
      setSearchParams((prev) => {
        if (trimmedQuery) {
          prev.set("search", trimmedQuery)
        } else {
          prev.delete("search")
        }
        return prev
      })
    }, 300);
    return () => clearTimeout(timer);
  }, [discoverInput]);

  useEffect(() => {
    const anyModalOpen = Boolean(
      isAddModalOpen || friendToRemove || inviteTargetFriend
    );
    document.body.style.overflow = anyModalOpen ? "hidden" : "";
    if (isAddModalOpen) {
      inviteInputRef.current?.focus();
    }

    const handleEsc = (e) => {
      if (e.key === "Escape") {
        setIsAddModalOpen(false);
        setFriendToRemove(null);
        setInviteTargetFriend(null);
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleEsc);
    };
  }, [isAddModalOpen, friendToRemove, inviteTargetFriend]);

  // Data queries
  const friendsQuery = useFetchApi(["friends", debouncedFriendsSearch], "/friends/", {
    enabled: Boolean(isAuthenticated),
    queryFn: () => fetchFriends(debouncedFriendsSearch),
    staleTime: 20 * 1000,
  });

  const requestsQuery = useFetchApi(["friend-requests"], "/friends/requests/", {
    enabled: Boolean(isAuthenticated),
    queryFn: fetchFriendRequests,
    staleTime: 15 * 1000,
  });

  const discoverQuery = useFetchApi(
    ["friends-discover", debouncedDiscoverQuery],
    "/friends/discover/",
    {
      enabled: Boolean(isAuthenticated && activeTab === "discover"),
      queryFn: () => discoverUsers(debouncedDiscoverQuery),
      staleTime: 15 * 1000,
    }
  );

  const workspacesQuery = useFetchApi(["managed-workspaces"], "/workspaces/", {
    enabled: Boolean(isAuthenticated),
    staleTime: 60 * 1000,
  });

  const friends = Array.isArray(friendsQuery.data) ? friendsQuery.data : [];
  const incomingRequests = Array.isArray(requestsQuery.data?.incoming)
    ? requestsQuery.data.incoming
    : [];
  const outgoingRequests = Array.isArray(requestsQuery.data?.outgoing)
    ? requestsQuery.data.outgoing
    : [];
  const discoverResults = Array.isArray(discoverQuery.data)
    ? discoverQuery.data
    : [];

  const allWorkspaces = Array.isArray(workspacesQuery.data?.data)
    ? workspacesQuery.data.data
    : [];
  const managedWorkspaces = allWorkspaces.filter(
    (ws) => ws.role === "manager"
  );

  const markPending = (id, active) => {
    const key = String(id);
    setPendingActionIds((prev) => {
      const next = new Set(prev);
      if (active) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  const invalidateSocialQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["friends"] });
    queryClient.invalidateQueries({ queryKey: ["friend-requests"] });
    queryClient.invalidateQueries({ queryKey: ["friends-discover"] });
    queryClient.invalidateQueries({ queryKey: ["notifications-unread-count"] });
    queryClient.invalidateQueries({ queryKey: ["notifications-feed"] });
  };

  const sendRequestMutation = useMutateApi(
    ({ payload }) => sendFriendRequest(payload),
    {
      onMutate: ({ actionKey }) => {
        if (actionKey) markPending(actionKey, true);
      },
      onSuccess: (data, { onSuccessClose }) => {
        invalidateSocialQueries();
        if (data?.auto_accepted) {
          const peerName =
            data?.sender?.full_name || data?.receiver?.full_name || "them";
          toast.success(
            `Friend request accepted automatically! You and ${peerName} are now connected.`
          );
        } else if (data?.already_pending) {
          toast.info("Friend request is already pending.");
        } else {
          toast.success("Friend request sent.");
        }
        onSuccessClose?.();
      },
      onError: (err, { onErrorInline }) => {
        const message = extractApiError(
          err,
          "Unable to send friend request right now."
        );
        onErrorInline?.(message);
        toast.error(message);
      },
      onSettled: (_data, _err, { actionKey }) => {
        if (actionKey) markPending(actionKey, false);
      },
    }
  );

  const acceptMutation = useMutateApi((requestId) => acceptFriendRequest(requestId), {
    onMutate: (requestId) => markPending(requestId, true),
    onSuccess: (data) => {
      invalidateSocialQueries();
      toast.success(
        `You are now connected with ${data?.sender?.full_name || "your teammate"}.`
      );
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Unable to accept friend request."));
    },
    onSettled: (_data, _err, requestId) => markPending(requestId, false),
  });

  const declineMutation = useMutateApi(
    (requestId) => declineFriendRequest(requestId),
    {
      onMutate: (requestId) => markPending(requestId, true),
      onSuccess: () => {
        invalidateSocialQueries();
        toast.info("Friend request declined.");
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to decline friend request."));
      },
      onSettled: (_data, _err, requestId) => markPending(requestId, false),
    }
  );

  const cancelMutation = useMutateApi((requestId) => cancelFriendRequest(requestId), {
    onMutate: (requestId) => markPending(requestId, true),
    onSuccess: () => {
      invalidateSocialQueries();
      toast.info("Friend request cancelled.");
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Unable to cancel friend request."));
    },
    onSettled: (_data, _err, requestId) => markPending(requestId, false),
  });

  const removeFriendMutation = useMutateApi((friend) => removeFriend(friend.id), {
    onMutate: async (friend) => {
      await queryClient.cancelQueries({ queryKey: ["friends"] });
      const previousFriends = queryClient.getQueriesData({
        queryKey: ["friends"],
      });
      queryClient.setQueriesData({ queryKey: ["friends"] }, (oldList) =>
        Array.isArray(oldList)
          ? oldList.filter((item) => String(item.id) !== String(friend.id))
          : oldList
      );
      return { previousFriends };
    },
    onSuccess: (_res, friend) => {
      setFriendToRemove(null);
      invalidateSocialQueries();
      toast.info(`Removed ${friend.full_name || "friend"} from your connections.`);
    },
    onError: (err, _friend, context) => {
      context?.previousFriends?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
      toast.error(extractApiError(err, "Unable to remove friend."));
    },
  });

  const inviteWorkspaceMutation = useMutateApi(
    ({ workspaceId, email, role }) =>
      AxiosInstance.post(`/workspaces/${workspaceId}/invitations/`, {
        email,
        role,
      }),
    {
      onSuccess: (_res, { workspaceName, friendName }) => {
        setInviteTargetFriend(null);
        setInviteModalError("");
        queryClient.invalidateQueries({ queryKey: ["workspace-overview"] });
        toast.success(`Invited ${friendName} to ${workspaceName}.`);
      },
      onError: (err) => {
        const msg = extractApiError(
          err,
          "Unable to send workspace invitation."
        );
        setInviteModalError(msg);
        toast.error(msg);
      },
    }
  );

  const handleSelectTab = (tabId) => {
    setSearchParams((prev) => {
      if (tabId === "friends") {
        prev.delete("tab")
      } else {
        prev.set("tab", tabId)
      }
      return prev
    })
  };

  const handleOpenAddModal = () => {
    setIdentifierInput("");
    setAddModalError("");
    setIsAddModalOpen(true);
  };

  const handleAddByIdentifier = (e) => {
    e.preventDefault();
    const cleaned = identifierInput.trim();
    if (!cleaned) {
      setAddModalError("Enter a WorkPilot email address or username.");
      return;
    }
    setAddModalError("");
    sendRequestMutation.mutate({
      actionKey: "modal-invite",
      payload: { identifier: cleaned },
      onSuccessClose: () => {
        setIdentifierInput("");
        setIsAddModalOpen(false);
      },
      onErrorInline: (msg) => setAddModalError(msg),
    });
  };

  const handleOpenWorkspaceInvite = (friend) => {
    if (managedWorkspaces.length === 0) return;
    const sharedIds = new Set(
      (friend.shared_workspaces || []).map((ws) => String(ws.id))
    );
    const firstNonShared =
      managedWorkspaces.find((ws) => !sharedIds.has(String(ws.id))) ||
      managedWorkspaces[0];

    setSelectedWorkspaceId(String(firstNonShared.id));
    setInviteRole("member");
    setInviteModalError("");
    setInviteTargetFriend(friend);
  };

  const handleSubmitWorkspaceInvite = (e) => {
    e.preventDefault();
    if (!inviteTargetFriend || !selectedWorkspaceId || inviteWorkspaceMutation.isPending) {
      return;
    }
    const targetWs = managedWorkspaces.find(
      (ws) => String(ws.id) === String(selectedWorkspaceId)
    );
    inviteWorkspaceMutation.mutate({
      workspaceId: selectedWorkspaceId,
      workspaceName: targetWs?.name || "workspace",
      email: inviteTargetFriend.email,
      friendName: inviteTargetFriend.full_name || inviteTargetFriend.email,
      role: inviteRole,
    });
  };

  const handleMessageFriend = (friend) => {
    navigate("/chats", { state: { preselectUser: friend } });
  };

  const tabs = [
    {
      id: "friends",
      label: "My Friends",
      count: !debouncedFriendsSearch ? friends.length : null,
      icon: FaUserFriends,
    },
    {
      id: "requests",
      label: "Requests",
      count: incomingRequests.length,
      highlightBadge: incomingRequests.length > 0,
      icon: FaClock,
    },
    {
      id: "discover",
      label: "Find People",
      count: null,
      icon: FaUserPlus,
    },
  ];

  const renderSharedBadges = (person) => {
    const sharedList = Array.isArray(person.shared_workspaces)
      ? person.shared_workspaces
      : [];
    const mutualCount = Number(person.mutual_friends_count) || 0;

    return (
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        {sharedList.length > 0 ? (
          <>
            {sharedList.slice(0, 2).map((ws) => (
              <span
                key={ws.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-brand-cyan/12 text-brand-cyan border border-brand-cyan/30 font-medium max-w-[150px] truncate"
              >
                <FaLayerGroup className="text-[10px] shrink-0" />
                <span className="truncate">{ws.name}</span>
              </span>
            ))}
            {sharedList.length > 2 && (
              <span className="px-1.5 py-0.5 rounded-md bg-card dark:bg-surface-container-highest text-text-muted font-mono">
                +{sharedList.length - 2} more
              </span>
            )}
          </>
        ) : (
          <span className="text-text-placeholder">No shared workspaces yet</span>
        )}

        {mutualCount > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-brand-emerald/12 text-brand-emerald border border-brand-emerald/30 font-mono">
            <FaUsers className="text-[10px]" />
            {mutualCount} mutual
          </span>
        )}
      </div>
    );
  };

  return (
    <>
      <Helmet>
        <title>WorkPilot | Friends &amp; Connections</title>
      </Helmet>

      <div className="relative min-h-[calc(100vh-4.5rem)] surface-level-0 text-text-main flex selection:bg-brand-orange selection:text-white">
        <main className="flex-1 min-w-0 px-4 sm:px-8 py-6 max-w-[1440px] w-full mx-auto">
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-5 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-6">
            {/* Top Header & Primary CTA */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-outline-variant/40 pb-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-card/80 dark:bg-surface-container-high border border-outline-variant/40 mb-2">
                  <FaUserFriends className="text-brand-orange text-xs" />
                  <span className="text-label-caps text-text-muted font-mono">
                    CONNECTIONS • WORKPILOT NETWORK
                  </span>
                </div>
                <h1 className="text-headline-sm sm:text-headline-md font-extrabold text-text-main tracking-tight">
                  Friends &amp; Teammates
                </h1>
                <p className="text-body-sm text-text-muted mt-0.5">
                  Manage your connections, respond to incoming requests, and
                  discover teammates across workspaces.
                </p>
              </div>

              <PrimaryBtn
                type="button"
                onClick={handleOpenAddModal}
                text="Add Friend"
                icon={<FaPlus className="text-xs" />}
                position="left"
                className="px-4 py-2.5 rounded-xl text-label-md shadow-orange-glow self-start md:self-auto shrink-0"
              />
            </div>

            {/* Responsive URL-Synced Tabs */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-outline-variant/30 pb-1">
              <nav
                aria-label="Friends sections"
                className="flex items-center gap-4 sm:gap-6 overflow-x-auto no-scrollbar"
              >
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectTab(tab.id)}
                      className={`relative pb-3 inline-flex items-center gap-2 text-body-md font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${isActive
                        ? "text-brand-orange font-semibold border-b-2 border-brand-orange"
                        : "text-text-muted hover:text-text-main"
                        }`}
                    >
                      <Icon className="text-xs shrink-0" />
                      <span>{tab.label}</span>
                      {tab.count !== null && tab.count !== undefined && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-bold ${isActive || tab.highlightBadge
                            ? "bg-brand-orange/20 text-brand-orange"
                            : "bg-card dark:bg-surface-container-highest text-text-muted"
                            }`}
                        >
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Tab-Contextual Search Input */}
              {activeTab === "friends" && (
                <div className="relative w-full sm:w-72 mb-2 sm:mb-1">
                  <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
                  <input
                    type="text"
                    value={friendsSearchInput}
                    onChange={(e) => setFriendsSearchInput(e.target.value)}
                    placeholder="Search friends by name or email..."
                    className="input-kinetic pl-9 h-9 text-xs"
                  />
                </div>
              )}

              {activeTab === "discover" && (
                <div className="relative w-full sm:w-80 mb-2 sm:mb-1">
                  <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
                  <input
                    type="text"
                    value={discoverInput}
                    onChange={(e) => setDiscoverInput(e.target.value)}
                    placeholder="Search people by name, username, or email..."
                    className="input-kinetic pl-9 h-9 text-xs"
                  />
                </div>
              )}
            </div>

            {/* =========================================================
                TAB 1: MY FRIENDS
               ========================================================= */}
            {activeTab === "friends" && (
              <>
                {friendsQuery.isLoading ? (
                  <CardSkeletonGrid count={6} />
                ) : friendsQuery.isError ? (
                  <div className="py-12 text-center flex flex-col items-center gap-3">
                    <p className="text-body-md text-text-muted">
                      {extractApiError(
                        friendsQuery.error,
                        "Unable to load your friends list."
                      )}
                    </p>
                    <SecondaryBtn
                      type="button"
                      onClick={() => friendsQuery.refetch()}
                      text="Retry"
                      className="px-4 py-2 rounded-lg text-xs"
                    />
                  </div>
                ) : friends.length === 0 ? (
                  <div className="py-14 px-6 text-center rounded-2xl border border-dashed border-outline-variant/50 bg-card/30 dark:bg-surface-container-low flex flex-col items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-brand-orange/15 text-brand-orange border border-brand-orange/30 flex items-center justify-center">
                      <FaUserFriends className="text-xl" />
                    </div>
                    <h2 className="text-title-md font-bold text-text-main">
                      {debouncedFriendsSearch
                        ? "No matching friends found"
                        : "No connections yet"}
                    </h2>
                    <p className="text-body-sm text-text-muted max-w-[40vw]">
                      {debouncedFriendsSearch
                        ? "Try a different name, username, or email search."
                        : "Find teammates from your shared workspaces or add collaborators directly to start building your network."}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                      {debouncedFriendsSearch ? (
                        <SecondaryBtn
                          type="button"
                          onClick={() => setFriendsSearchInput("")}
                          text="Clear Search"
                          className="px-4 py-2 rounded-lg text-xs"
                        />
                      ) : (
                        <PrimaryBtn
                          type="button"
                          onClick={() => handleSelectTab("discover")}
                          text="Find People"
                          icon={<FaUserPlus className="text-xs" />}
                          position="left"
                          className="px-4 py-2 rounded-lg text-xs"
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {friends.map((friend) => (
                      <div
                        key={friend.id}
                        className="bg-card/50 dark:bg-surface-container-low rounded-xl p-4 sm:p-5 border border-outline-variant/40 shadow-level-2 card-kinetic-interactive flex flex-col justify-between gap-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3.5 min-w-0">
                            <FriendAvatar
                              src={friend.avatar_url}
                              name={friend.full_name}
                              online={isUserOnline(friend.id)}
                            />
                            <div className="min-w-0">
                              <h2 className="text-title-md font-bold text-text-main truncate leading-snug">
                                {friend.full_name}
                              </h2>
                              <p className="text-xs font-mono text-text-muted truncate">
                                @{friend.username}
                                {friend.job_title ? ` • ${friend.job_title}` : ""}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setFriendToRemove(friend)}
                            title="Remove friend"
                            aria-label={`Remove ${friend.full_name}`}
                            className="p-2 rounded-lg text-text-placeholder hover:text-error hover:bg-error/10 transition-colors cursor-pointer shrink-0"
                          >
                            <FaUserMinus className="text-xs" />
                          </button>
                        </div>

                        {renderSharedBadges(friend)}

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleMessageFriend(friend)}
                            className="flex-1 inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-panel/80 dark:bg-surface-container border border-outline-variant/40 text-label-md font-semibold text-text-main hover:border-brand-orange hover:text-brand-orange hover:bg-brand-orange/5 transition-all cursor-pointer"
                          >
                            <FaComments className="text-xs" />
                            <span>Message</span>
                          </button>

                          {managedWorkspaces.length > 0 && (
                            <button
                              type="button"
                              onClick={() => handleOpenWorkspaceInvite(friend)}
                              title="Invite to Workspace"
                              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-brand-cyan/12 text-brand-cyan border border-brand-cyan/30 hover:bg-brand-cyan/20 text-xs font-semibold transition-all cursor-pointer shrink-0"
                            >
                              <FaLayerGroup className="text-xs" />
                              <span>Invite</span>
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}

            {/* =========================================================
                TAB 2: REQUESTS (INCOMING + SENT)
               ========================================================= */}
            {activeTab === "requests" && (
              <>
                {requestsQuery.isLoading ? (
                  <CardSkeletonGrid count={3} />
                ) : requestsQuery.isError ? (
                  <div className="py-12 text-center flex flex-col items-center gap-3">
                    <p className="text-body-md text-text-muted">
                      {extractApiError(
                        requestsQuery.error,
                        "Unable to load friend requests."
                      )}
                    </p>
                    <SecondaryBtn
                      type="button"
                      onClick={() => requestsQuery.refetch()}
                      text="Retry"
                      className="px-4 py-2 rounded-lg text-xs"
                    />
                  </div>
                ) : (
                  <div className="flex flex-col gap-7">
                    {/* Incoming Requests */}
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-title-md font-bold text-text-main">
                          Incoming Requests ({incomingRequests.length})
                        </h2>
                      </div>

                      {incomingRequests.length === 0 ? (
                        <div className="py-8 px-5 text-center rounded-xl border border-dashed border-outline-variant/50 bg-card/30 dark:bg-surface-container-low">
                          <p className="text-body-sm text-text-muted">
                            No incoming friend requests right now.
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {incomingRequests.map((req) => {
                            const sender = req.sender;
                            const isBusy = pendingActionIds.has(String(req.id));
                            return (
                              <div
                                key={req.id}
                                className="bg-card/60 dark:bg-surface-container-low rounded-xl p-4 sm:px-5 border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                              >
                                <div className="flex items-center gap-3.5 min-w-0">
                                  <FriendAvatar
                                    src={sender.avatar_url}
                                    name={sender.full_name}
                                    online={isUserOnline(sender.id)}
                                  />
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="text-title-md font-bold text-text-main truncate">
                                        {sender.full_name}
                                      </p>
                                      <span className="text-xs font-mono text-text-muted">
                                        @{sender.username}
                                      </span>
                                      <span className="text-[11px] font-mono text-text-placeholder">
                                        • {formatRelativeTime(req.created_at)}
                                      </span>
                                    </div>
                                    {sender.job_title && (
                                      <p className="text-xs text-text-muted truncate">
                                        {sender.job_title}
                                      </p>
                                    )}
                                    {renderSharedBadges(sender)}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2.5 self-end sm:self-center shrink-0">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => acceptMutation.mutate(req.id)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/40 hover:bg-brand-emerald/25 disabled:opacity-55 disabled:cursor-not-allowed transition-all cursor-pointer"
                                  >
                                    {isBusy && acceptMutation.isPending ? (
                                      <FaSpinner className="animate-spin text-xs" />
                                    ) : (
                                      <FaCheck className="text-xs" />
                                    )}
                                    <span>Accept</span>
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => declineMutation.mutate(req.id)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-error/15 text-error border border-error/40 hover:bg-error/25 disabled:opacity-55 disabled:cursor-not-allowed transition-all cursor-pointer"
                                  >
                                    <FaTimes className="text-xs" />
                                    <span>Decline</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Sent / Outgoing Requests */}
                    <div className="flex flex-col gap-3">
                      <h2 className="text-title-md font-bold text-text-main">
                        Sent Requests ({outgoingRequests.length})
                      </h2>

                      {outgoingRequests.length === 0 ? (
                        <div className="py-8 px-5 text-center rounded-xl border border-dashed border-outline-variant/50 bg-card/30 dark:bg-surface-container-low">
                          <p className="text-body-sm text-text-muted">
                            You have no pending outgoing requests.
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {outgoingRequests.map((req) => {
                            const receiver = req.receiver;
                            const isBusy = pendingActionIds.has(String(req.id));
                            return (
                              <div
                                key={req.id}
                                className="bg-card/40 dark:bg-surface-container-low rounded-xl p-4 sm:px-5 border border-outline-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                              >
                                <div className="flex items-center gap-3.5 min-w-0">
                                  <FriendAvatar
                                    src={receiver.avatar_url}
                                    name={receiver.full_name}
                                    online={isUserOnline(receiver.id)}
                                  />
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <p className="text-title-md font-bold text-text-main truncate">
                                        {receiver.full_name}
                                      </p>
                                      <span className="text-xs font-mono text-text-muted">
                                        @{receiver.username}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full bg-brand-orange/12 text-brand-orange border border-brand-orange/30 text-[10px] font-mono font-semibold">
                                        Pending
                                      </span>
                                    </div>
                                    <p className="text-xs text-text-muted">
                                      Sent {formatRelativeTime(req.created_at)}
                                      {receiver.job_title
                                        ? ` • ${receiver.job_title}`
                                        : ""}
                                    </p>
                                  </div>
                                </div>

                                <GhostBtn
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => cancelMutation.mutate(req.id)}
                                  text={isBusy ? "Cancelling..." : "Cancel Request"}
                                  icon={
                                    isBusy ? (
                                      <FaSpinner className="animate-spin text-xs" />
                                    ) : (
                                      <FaTimes className="text-xs" />
                                    )
                                  }
                                  position="left"
                                  className="text-xs px-3.5 py-2 border border-outline-variant/40 rounded-lg text-error hover:text-error self-end sm:self-center disabled:opacity-55 disabled:cursor-not-allowed"
                                />
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* =========================================================
                TAB 3: FIND PEOPLE (DISCOVER + SEARCH)
               ========================================================= */}
            {activeTab === "discover" && (
              <div className="flex flex-col gap-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-title-md font-bold text-text-main">
                    {debouncedDiscoverQuery
                      ? `Search Results for "${debouncedDiscoverQuery}"`
                      : "Suggested People"}
                  </h2>
                  <span className="text-xs font-mono text-text-muted">
                    Prioritized by shared workspaces &amp; mutuals
                  </span>
                </div>

                {discoverQuery.isLoading ? (
                  <CardSkeletonGrid count={6} />
                ) : discoverQuery.isError ? (
                  <div className="py-12 text-center flex flex-col items-center gap-3">
                    <p className="text-body-md text-text-muted">
                      {extractApiError(
                        discoverQuery.error,
                        "Unable to search WorkPilot directory."
                      )}
                    </p>
                    <SecondaryBtn
                      type="button"
                      onClick={() => discoverQuery.refetch()}
                      text="Retry"
                      className="px-4 py-2 rounded-lg text-xs"
                    />
                  </div>
                ) : discoverResults.length === 0 ? (
                  <div className="py-14 px-6 text-center rounded-2xl border border-dashed border-outline-variant/50 bg-card/30 dark:bg-surface-container-low flex flex-col items-center gap-2">
                    <FaUserPlus className="text-2xl text-text-muted mb-1" />
                    <p className="text-title-md font-bold text-text-main">
                      {debouncedDiscoverQuery
                        ? "No matching users found"
                        : "No new suggestions right now"}
                    </p>
                    <p className="text-body-sm text-text-muted max-w-[40vw]">
                      {debouncedDiscoverQuery
                        ? "Try searching with a different name, username, or email."
                        : "Invite collaborators via email or username using Add Friend above."}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {discoverResults.map((person) => {
                      const status = person.relationship_status;
                      const reqId = person.request_id;
                      const isBusy =
                        pendingActionIds.has(String(person.id)) ||
                        (reqId && pendingActionIds.has(String(reqId)));

                      return (
                        <div
                          key={person.id}
                          className="bg-card/50 dark:bg-surface-container-low rounded-xl p-4 sm:p-5 border border-outline-variant/40 shadow-level-2 flex flex-col justify-between gap-4"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <FriendAvatar
                              src={person.avatar_url}
                              name={person.full_name}
                              online={isUserOnline(person.id)}
                            />
                            <div className="min-w-0">
                              <h3 className="text-title-md font-bold text-text-main truncate">
                                {person.full_name}
                              </h3>
                              <p className="text-xs font-mono text-text-muted truncate">
                                @{person.username}
                                {person.job_title ? ` • ${person.job_title}` : ""}
                              </p>
                            </div>
                          </div>

                          {renderSharedBadges(person)}

                          <div className="pt-1">
                            {status === "friends" ? (
                              <span className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/30 text-xs font-semibold">
                                <FaUserCheck className="text-xs" />
                                Friends
                              </span>
                            ) : status === "outgoing_pending" ? (
                              <div className="flex items-center gap-2">
                                <span className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-brand-orange/12 text-brand-orange border border-brand-orange/30 text-xs font-semibold">
                                  <FaClock className="text-xs" />
                                  Requested
                                </span>
                                <button
                                  type="button"
                                  disabled={isBusy || !reqId}
                                  onClick={() => cancelMutation.mutate(reqId)}
                                  className="py-2 px-3 rounded-lg bg-panel dark:bg-surface-container border border-outline-variant/40 text-xs font-semibold text-error hover:bg-error/10 disabled:opacity-55 cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : status === "incoming_pending" ? (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={isBusy || !reqId}
                                  onClick={() => acceptMutation.mutate(reqId)}
                                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/40 hover:bg-brand-emerald/25 text-xs font-semibold disabled:opacity-55 cursor-pointer"
                                >
                                  <FaCheck className="text-xs" />
                                  Accept
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy || !reqId}
                                  onClick={() => declineMutation.mutate(reqId)}
                                  className="py-2 px-3 rounded-lg bg-error/15 text-error border border-error/40 hover:bg-error/25 text-xs font-semibold disabled:opacity-55 cursor-pointer"
                                >
                                  Decline
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  sendRequestMutation.mutate({
                                    actionKey: String(person.id),
                                    payload: { receiver_id: person.id },
                                  })
                                }
                                className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-gradient-to-r from-brand-orange to-brand-orange-dark text-white text-xs font-semibold shadow-orange-glow hover:brightness-105 disabled:opacity-55 disabled:cursor-not-allowed transition-all cursor-pointer"
                              >
                                {isBusy ? (
                                  <FaSpinner className="animate-spin text-xs" />
                                ) : (
                                  <FaUserPlus className="text-xs" />
                                )}
                                <span>{isBusy ? "Sending..." : "Add Friend"}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>
        </main>

        {/* =========================================================
            MODAL 1: ADD FRIEND BY EMAIL OR USERNAME
           ========================================================= */}
        {isAddModalOpen && (
          <div
            onClick={() => {
              if (!sendRequestMutation.isPending) setIsAddModalOpen(false);
            }}
            className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-panel dark:bg-surface-container rounded-2xl p-6 border border-outline-variant/50 shadow-level-3 flex flex-col gap-4 w-full max-w-[40vw]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-headline-sm font-bold text-text-main">
                    Add Friend by Email or Username
                  </h2>
                  <p className="text-body-sm text-text-muted mt-0.5">
                    Send a connection request directly to any active WorkPilot
                    account.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setIsAddModalOpen(false)}
                  className="text-text-muted hover:text-text-main p-1 rounded-lg cursor-pointer"
                >
                  <FaTimes />
                </button>
              </div>

              {addModalError && (
                <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-xs text-error font-medium">
                  {addModalError}
                </div>
              )}

              <form onSubmit={handleAddByIdentifier} className="flex flex-col gap-4">
                <input
                  ref={inviteInputRef}
                  type="text"
                  value={identifierInput}
                  onChange={(e) => {
                    setIdentifierInput(e.target.value);
                    setAddModalError("");
                  }}
                  placeholder="teammate@company.com or username..."
                  className="input-kinetic"
                />

                <div className="flex items-center justify-end gap-2.5">
                  <GhostBtn
                    type="button"
                    disabled={sendRequestMutation.isPending}
                    onClick={() => setIsAddModalOpen(false)}
                    text="Cancel"
                    className="px-4 py-2 rounded-lg"
                  />
                  <PrimaryBtn
                    type="submit"
                    disabled={sendRequestMutation.isPending}
                    text={
                      sendRequestMutation.isPending
                        ? "Sending..."
                        : "Send Request"
                    }
                    icon={
                      sendRequestMutation.isPending ? (
                        <FaSpinner className="animate-spin text-xs" />
                      ) : (
                        <FaPaperPlane className="text-xs" />
                      )
                    }
                    position="left"
                    className="px-5 py-2.5 rounded-lg text-xs disabled:opacity-55"
                  />
                </div>
              </form>
            </div>
          </div>
        )}

        {/* =========================================================
            MODAL 2: CONFIRM REMOVE FRIEND
           ========================================================= */}
        {friendToRemove && (
          <div
            onClick={() => {
              if (!removeFriendMutation.isPending) setFriendToRemove(null);
            }}
            className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-panel dark:bg-surface-container rounded-2xl p-6 border border-outline-variant/50 shadow-level-3 flex flex-col gap-4 w-full max-w-[40vw]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-headline-sm font-bold text-text-main">
                    Remove Friend
                  </h2>
                  <p className="text-body-sm text-text-muted mt-1">
                    Remove{" "}
                    <strong className="text-text-main">
                      {friendToRemove.full_name}
                    </strong>{" "}
                    from your connections? Shared workspace memberships will not
                    be affected.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setFriendToRemove(null)}
                  className="text-text-muted hover:text-text-main p-1 rounded-lg cursor-pointer"
                >
                  <FaTimes />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant/30">
                <GhostBtn
                  type="button"
                  disabled={removeFriendMutation.isPending}
                  onClick={() => setFriendToRemove(null)}
                  text="Cancel"
                  className="px-4 py-2 rounded-lg"
                />
                <button
                  type="button"
                  disabled={removeFriendMutation.isPending}
                  onClick={() => removeFriendMutation.mutate(friendToRemove)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-error text-white text-xs font-semibold hover:opacity-90 disabled:opacity-55 cursor-pointer"
                >
                  {removeFriendMutation.isPending && (
                    <FaSpinner className="animate-spin text-xs" />
                  )}
                  <span>
                    {removeFriendMutation.isPending ? "Removing..." : "Remove Friend"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================
            MODAL 3: INVITE FRIEND TO MANAGED WORKSPACE
           ========================================================= */}
        {inviteTargetFriend && (
          <div
            onClick={() => {
              if (!inviteWorkspaceMutation.isPending) setInviteTargetFriend(null);
            }}
            className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-panel dark:bg-surface-container rounded-2xl p-6 border border-outline-variant/50 shadow-level-3 flex flex-col gap-4 w-full max-w-[40vw]"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-headline-sm font-bold text-text-main">
                    Invite to Workspace
                  </h2>
                  <p className="text-body-sm text-text-muted mt-0.5">
                    Send an invitation to{" "}
                    <strong className="text-text-main">
                      {inviteTargetFriend.full_name}
                    </strong>{" "}
                    ({inviteTargetFriend.email}).
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close modal"
                  onClick={() => setInviteTargetFriend(null)}
                  className="text-text-muted hover:text-text-main p-1 rounded-lg cursor-pointer"
                >
                  <FaTimes />
                </button>
              </div>

              {inviteModalError && (
                <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-xs text-error font-medium">
                  {inviteModalError}
                </div>
              )}

              <form
                onSubmit={handleSubmitWorkspaceInvite}
                className="flex flex-col gap-4"
              >
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="inviteWorkspaceSelect"
                    className="text-label-md text-text-main font-semibold"
                  >
                    Managed Workspace
                  </label>
                  <select
                    id="inviteWorkspaceSelect"
                    value={selectedWorkspaceId}
                    onChange={(e) => {
                      setSelectedWorkspaceId(e.target.value);
                      setInviteModalError("");
                    }}
                    className="input-kinetic cursor-pointer"
                  >
                    {managedWorkspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="inviteRoleSelect"
                    className="text-label-md text-text-main font-semibold"
                  >
                    Workspace Role
                  </label>
                  <select
                    id="inviteRoleSelect"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value)}
                    className="input-kinetic cursor-pointer"
                  >
                    <option value="member">Member</option>
                    <option value="manager">Manager</option>
                  </select>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant/30">
                  <GhostBtn
                    type="button"
                    disabled={inviteWorkspaceMutation.isPending}
                    onClick={() => setInviteTargetFriend(null)}
                    text="Cancel"
                    className="px-4 py-2 rounded-lg"
                  />
                  <PrimaryBtn
                    type="submit"
                    disabled={inviteWorkspaceMutation.isPending}
                    text={
                      inviteWorkspaceMutation.isPending
                        ? "Inviting..."
                        : "Send Invite"
                    }
                    icon={
                      inviteWorkspaceMutation.isPending ? (
                        <FaSpinner className="animate-spin text-xs" />
                      ) : (
                        <FaPaperPlane className="text-xs" />
                      )
                    }
                    position="left"
                    className="px-5 py-2.5 rounded-lg text-xs disabled:opacity-55"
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

export default Friends;