import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import {
  FaClock,
  FaPaperPlane,
  FaPlus,
  FaSearch,
  FaSpinner,
  FaTimes,
  FaUserFriends,
  FaUserPlus,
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
import {
  applyFriendRemovedToCache,
  applyFriendRequestAcceptedToCache,
  applyFriendRequestClearedToCache,
  applyFriendRequestSentToCache,
  updateFriendWorkspaceMembershipInCache,
} from "../configs/realtimeCache";
import { GhostBtn, PrimaryBtn, SecondaryBtn } from "../configs/UseBtn";
import { extractApiError } from "../configs/workspaceHelpers";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";
import { useFetchApi, useMutateApi } from "../coustom-hooks/UseCallApi";
import DiscoverPeopleTab from "../components/friends/DiscoverPeopleTab";
import FriendCard from "../components/friends/FriendCard";
import FriendRequestCard from "../components/friends/FriendRequestCard";
import { CardSkeletonGrid } from "../components/friends/FriendSharedUI";
import InviteToWorkspaceModal from "../components/friends/InviteToWorkspaceModal";

const normalizeTabParam = (rawTab) => {
  const value = String(rawTab || "friends").toLowerCase();
  if (value === "requests" || value === "pending") return "requests";
  if (value === "discover" || value === "find") return "discover";
  return "friends";
};

/**
 * Isolated debounced search input so typing keystrokes never re-render the
 * surrounding Friends tabs or grids.
 */
const DebouncedSearchInput = memo(
  ({ placeholder, initialValue = "", onDebouncedChange, className = "" }) => {
    const [value, setValue] = useState(initialValue);

    useEffect(() => {
      const timer = setTimeout(() => {
        onDebouncedChange(value.trim());
      }, 300);
      return () => clearTimeout(timer);
    }, [value, onDebouncedChange]);

    return (
      <div className={`relative ${className}`}>
        <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted text-xs" />
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          className="input-kinetic pl-9 h-9 text-xs"
        />
      </div>
    );
  }
);

DebouncedSearchInput.displayName = "DebouncedSearchInput";

const AddFriendModal = memo(({ isOpen, isPending, serverError, onClose, onSubmit, onClearError }) => {
  const [identifier, setIdentifier] = useState("");
  const [localError, setLocalError] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const displayError = localError || serverError;

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = identifier.trim();
    if (!cleaned) {
      setLocalError("Enter a WorkPilot email address or username.");
      return;
    }
    setLocalError("");
    onSubmit(cleaned);
  };

  return (
    <div
      onClick={() => {
        if (!isPending) onClose();
      }}
      className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-end sm:items-center justify-center p-2.5 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/50 shadow-level-3 flex flex-col w-full max-w-md max-h-[90dvh] overflow-hidden"
      >
        <div className="shrink-0 flex items-start justify-between gap-3 p-5 sm:p-6 border-b border-outline-variant/30">
          <div>
            <h2 className="text-headline-sm font-bold text-text-main">
              Add Friend by Email or Username
            </h2>
            <p className="text-body-sm text-text-muted mt-0.5">
              Send a connection request directly to any active WorkPilot account.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
          >
            <FaTimes />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-5 sm:p-6 flex flex-col gap-4">
            {displayError && (
              <div className="p-3 rounded-xl bg-error/10 border border-error/30 text-xs text-error font-medium">
                {displayError}
              </div>
            )}

            <input
              ref={inputRef}
              type="text"
              value={identifier}
              onChange={(e) => {
                setIdentifier(e.target.value);
                setLocalError("");
                onClearError();
              }}
              placeholder="teammate@company.com or username..."
              className="input-kinetic"
            />
          </div>

          <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 px-5 sm:px-6 py-4 border-t border-outline-variant/30 bg-panel/95 dark:bg-surface-container">
            <GhostBtn
              type="button"
              disabled={isPending}
              onClick={onClose}
              text="Cancel"
              className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
            />
            <PrimaryBtn
              type="submit"
              disabled={isPending}
              text={isPending ? "Sending..." : "Send Request"}
              icon={
                isPending ? (
                  <FaSpinner className="animate-spin text-xs" />
                ) : (
                  <FaPaperPlane className="text-xs" />
                )
              }
              position="left"
              className="px-5 py-2.5 rounded-lg text-xs justify-center disabled:opacity-55"
            />
          </div>
        </form>
      </div>
    </div>
  );
});

AddFriendModal.displayName = "AddFriendModal";

const Friends = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAuthenticated } = useGlobalUserContext();
  const { isUserOnline } = useSocket();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab = normalizeTabParam(searchParams.get("tab"));

  const [debouncedFriendsSearch, setDebouncedFriendsSearch] = useState(
    () => searchParams.get("search-friend") || ""
  );
  const [debouncedDiscoverQuery, setDebouncedDiscoverQuery] = useState(
    () => searchParams.get("search") || ""
  );
  const [searchResetCounter, setSearchResetCounter] = useState(0);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addModalError, setAddModalError] = useState("");
  const [friendToRemove, setFriendToRemove] = useState(null);
  const [inviteTargetFriend, setInviteTargetFriend] = useState(null);
  const [inviteModalError, setInviteModalError] = useState("");
  const [pendingActionIds, setPendingActionIds] = useState(() => new Set());

  const handleFriendsSearchDebounced = useCallback(
    (trimmedQuery) => {
      setDebouncedFriendsSearch(trimmedQuery);
      setSearchParams((prev) => {
        if (trimmedQuery) {
          prev.set("search-friend", trimmedQuery)
        } else {
          prev.delete("search-friend")
        }
        return prev
      });
    },
    [setSearchParams]
  );

  const handleDiscoverSearchDebounced = useCallback(
    (trimmedQuery) => {
      setDebouncedDiscoverQuery(trimmedQuery);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (trimmedQuery) {
            next.set("search", trimmedQuery);
          } else {
            next.delete("search");
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  useEffect(() => {
    const anyModalOpen = Boolean(
      isAddModalOpen || friendToRemove || inviteTargetFriend
    );
    document.body.style.overflow = anyModalOpen ? "hidden" : "";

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

  // Queries inherit global staleTime: Infinity
  const friendsQuery = useFetchApi(
    ["friends", debouncedFriendsSearch],
    "/friends/",
    {
      enabled: Boolean(isAuthenticated),
      queryFn: () => fetchFriends(debouncedFriendsSearch),
    }
  );

  const requestsQuery = useFetchApi(["friend-requests"], "/friends/requests/", {
    enabled: Boolean(isAuthenticated),
    queryFn: fetchFriendRequests,
  });

  const discoverQuery = useFetchApi(
    ["friends-discover", debouncedDiscoverQuery],
    "/friends/discover/",
    {
      enabled: Boolean(isAuthenticated && activeTab === "discover"),
      queryFn: () => discoverUsers(debouncedDiscoverQuery),
    }
  );

  const workspacesQuery = useFetchApi(["workspace"], "workspaces/", {
    enabled: Boolean(isAuthenticated),
  });

  const friends = useMemo(
    () => (Array.isArray(friendsQuery.data) ? friendsQuery.data : []),
    [friendsQuery.data]
  );
  const incomingRequests = useMemo(
    () =>
      Array.isArray(requestsQuery.data?.incoming)
        ? requestsQuery.data.incoming
        : [],
    [requestsQuery.data]
  );
  const outgoingRequests = useMemo(
    () =>
      Array.isArray(requestsQuery.data?.outgoing)
        ? requestsQuery.data.outgoing
        : [],
    [requestsQuery.data]
  );
  const discoverResults = useMemo(
    () => (Array.isArray(discoverQuery.data) ? discoverQuery.data : []),
    [discoverQuery.data]
  );

  const managedWorkspaces = useMemo(() => {
    const allWorkspaces = Array.isArray(workspacesQuery.data?.data)
      ? workspacesQuery.data.data
      : [];
    return allWorkspaces.filter((ws) => ws.role === "manager");
  }, [workspacesQuery.data]);

  const markPending = useCallback((id, active) => {
    const key = String(id);
    setPendingActionIds((prev) => {
      const next = new Set(prev);
      if (active) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const socialInvalidateKeys = [
    ["friends"],
    ["friend-requests"],
    ["friends-discover"],
    ["chats"],
    ["dashboard"],
    ["notifications-unread-count"],
    ["notifications-feed"],
  ];

  const sendRequestMutation = useMutateApi(
    ({ payload }) => sendFriendRequest(payload),
    {
      invalidateKeys: socialInvalidateKeys,
      onMutate: ({ actionKey }) => {
        if (actionKey) markPending(actionKey, true);
      },
      onSuccess: (data, { onSuccessClose }) => {
        if (data?.id) {
          if (data.auto_accepted) {
            applyFriendRequestAcceptedToCache(queryClient, {
              request_id: data.id,
              friend: data?.sender
                ? {
                  ...data.sender,
                  relationship_status: "friends",
                  request_id: null,
                }
                : null,
            });
            queryClient.invalidateQueries({
              queryKey: ["friends-discover"],
              refetchType: "all",
            });
          } else if (!data.already_pending) {
            applyFriendRequestSentToCache(queryClient, data);
          }
        }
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
    invalidateKeys: socialInvalidateKeys,
    onMutate: (requestId) => markPending(requestId, true),
    onSuccess: (data, requestId) => {
      applyFriendRequestAcceptedToCache(queryClient, {
        request_id: requestId,
        friend: data?.sender
          ? {
            ...data.sender,
            relationship_status: "friends",
            request_id: null,
          }
          : null,
      });
      queryClient.invalidateQueries({
        queryKey: ["friends-discover"],
        refetchType: "all",
      });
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
      invalidateKeys: socialInvalidateKeys,
      onMutate: (requestId) => markPending(requestId, true),
      onSuccess: (data, requestId) => {
        applyFriendRequestClearedToCache(queryClient, {
          request_id: requestId,
          sender_id: data?.sender?.id,
          receiver_id: data?.receiver?.id,
        });
        toast.info("Friend request declined.");
      },
      onError: (err) => {
        toast.error(extractApiError(err, "Unable to decline friend request."));
      },
      onSettled: (_data, _err, requestId) => markPending(requestId, false),
    }
  );

  const cancelMutation = useMutateApi((requestId) => cancelFriendRequest(requestId), {
    invalidateKeys: socialInvalidateKeys,
    onMutate: (requestId) => markPending(requestId, true),
    onSuccess: (_data, requestId) => {
      applyFriendRequestClearedToCache(queryClient, { request_id: requestId });
      toast.info("Friend request cancelled.");
    },
    onError: (err) => {
      toast.error(extractApiError(err, "Unable to cancel friend request."));
    },
    onSettled: (_data, _err, requestId) => markPending(requestId, false),
  });

  const removeFriendMutation = useMutateApi((friend) => removeFriend(friend.id), {
    invalidateKeys: socialInvalidateKeys,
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
      applyFriendRemovedToCache(queryClient, { friend_id: friend.id });
      queryClient.invalidateQueries({
        queryKey: ["friends-discover"],
        refetchType: "all",
      });
      setFriendToRemove(null);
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
      invalidateKeys: (_res, { workspaceId }) => {
        const targetId = workspaceId ? String(workspaceId) : null;
        return [
          targetId
            ? ["workspace-overview", targetId]
            : ["workspace-overview"],
          targetId
            ? ["workspace-invitations", targetId]
            : ["workspace-invitations"],
          targetId
            ? ["workspace-members", targetId]
            : ["workspace-members"],
          ["workspace-dashboard"],
          ["dashboard"],
          ["friends"],
          ["notifications-unread-count"],
          ["notifications-feed"],
        ];
      },
      onSuccess: (
        _res,
        { friendId, workspaceId, workspaceName, friendName }
      ) => {
        if (friendId && workspaceId) {
          updateFriendWorkspaceMembershipInCache(queryClient, {
            friendUserId: friendId,
            workspace: { id: workspaceId, name: workspaceName },
            mode: "invite_pending",
          });
        }
        setInviteTargetFriend(null);
        setInviteModalError("");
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

  const handleSelectTab = useCallback(
    (tabId) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (tabId === "friends") {
          next.delete("tab");
        } else {
          next.set("tab", tabId);
        }
        return next;
      });
    },
    [setSearchParams]
  );

  const handleOpenAddModal = useCallback(() => {
    setAddModalError("");
    setIsAddModalOpen(true);
  }, []);

  const handleAddByIdentifier = useCallback(
    (identifier) => {
      setAddModalError("");
      sendRequestMutation.mutate({
        actionKey: "modal-invite",
        payload: { identifier },
        onSuccessClose: () => {
          setIsAddModalOpen(false);
        },
        onErrorInline: (msg) => setAddModalError(msg),
      });
    },
    [sendRequestMutation]
  );

  const handleSendDiscoverRequest = useCallback(
    (receiverId) => {
      sendRequestMutation.mutate({
        actionKey: String(receiverId),
        payload: { receiver_id: receiverId },
      });
    },
    [sendRequestMutation]
  );

  const handleAcceptRequest = useCallback(
    (requestId) => acceptMutation.mutate(requestId),
    [acceptMutation]
  );

  const handleDeclineRequest = useCallback(
    (requestId) => declineMutation.mutate(requestId),
    [declineMutation]
  );

  const handleCancelRequest = useCallback(
    (requestId) => cancelMutation.mutate(requestId),
    [cancelMutation]
  );

  const getFriendInviteEligibility = useCallback(
    (friend) => {
      if (managedWorkspaces.length === 0) {
        return {
          invitableWorkspaces: [],
          canInvite: false,
          inviteDisabledReason: "Create a workspace to invite",
        };
      }

      const memberWorkspaceIds = new Set([
        ...(Array.isArray(friend?.shared_workspaces)
          ? friend.shared_workspaces.map((ws) => String(ws?.id ?? ws))
          : []),
        ...(Array.isArray(friend?.shared_workspace_ids)
          ? friend.shared_workspace_ids.map((id) => String(id))
          : []),
      ]);
      const pendingInviteIds = new Set(
        (friend?.pending_workspace_invite_ids || []).map((id) => String(id))
      );

      const invitableWorkspaces = managedWorkspaces.filter((ws) => {
        const wsId = String(ws?.id);
        return !memberWorkspaceIds.has(wsId) && !pendingInviteIds.has(wsId);
      });

      if (invitableWorkspaces.length > 0) {
        return {
          invitableWorkspaces,
          canInvite: true,
          inviteDisabledReason: "",
        };
      }

      const hasPending = managedWorkspaces.some((ws) =>
        pendingInviteIds.has(String(ws?.id))
      );
      const hasMember = managedWorkspaces.some((ws) =>
        memberWorkspaceIds.has(String(ws?.id))
      );

      let inviteDisabledReason = "Already a member of all your workspaces";
      if (hasPending && !hasMember) {
        inviteDisabledReason = "Invitation already pending";
      } else if (hasPending && hasMember) {
        inviteDisabledReason =
          "Already a member or has a pending invitation for all your workspaces";
      }

      return {
        invitableWorkspaces: [],
        canInvite: false,
        inviteDisabledReason,
      };
    },
    [managedWorkspaces]
  );

  const invitableWorkspacesForTarget = useMemo(
    () =>
      inviteTargetFriend
        ? getFriendInviteEligibility(inviteTargetFriend).invitableWorkspaces
        : [],
    [inviteTargetFriend, getFriendInviteEligibility]
  );

  const handleOpenWorkspaceInvite = useCallback(
    (friend) => {
      const { canInvite } = getFriendInviteEligibility(friend);
      if (!canInvite) return;
      setInviteModalError("");
      setInviteTargetFriend(friend);
    },
    [getFriendInviteEligibility]
  );

  const handleSubmitWorkspaceInvite = useCallback(
    ({ friend, workspaceId, role }) => {
      const targetWs = managedWorkspaces.find(
        (ws) => String(ws.id) === String(workspaceId)
      );
      inviteWorkspaceMutation.mutate({
        friendId: friend.id,
        workspaceId,
        workspaceName: targetWs?.name || "workspace",
        email: friend.email,
        friendName: friend.full_name || friend.email,
        role,
      });
    },
    [managedWorkspaces, inviteWorkspaceMutation]
  );

  const handleMessageFriend = useCallback(
    (friend) => {
      navigate("/chats", { state: { preselectUser: friend } });
    },
    [navigate]
  );

  const handleClearFriendsSearch = useCallback(() => {
    setSearchResetCounter((c) => c + 1);
    handleFriendsSearchDebounced("");
  }, [handleFriendsSearchDebounced]);

  const tabs = useMemo(
    () => [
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
    ],
    [debouncedFriendsSearch, friends.length, incomingRequests.length]
  );

  return (
    <>
      <Helmet>
        <title>WorkPilot | Friends &amp; Connections</title>
      </Helmet>

      <div className="relative min-h-[calc(100dvh-4.5rem)] surface-level-0 text-text-main flex flex-col w-full flex-1 min-w-0 selection:bg-brand-orange selection:text-white">
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-4 sm:py-6 max-w-[1440px] w-full mx-auto">
          <section className="bg-panel dark:bg-surface-container rounded-2xl p-4 sm:p-6 border border-outline-variant/40 shadow-level-2 flex flex-col gap-5 sm:gap-6">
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

              <div className="flex flex-wrap items-center gap-3 self-start md:self-auto shrink-0">
                <PrimaryBtn
                  type="button"
                  onClick={handleOpenAddModal}
                  text="Add Friend"
                  icon={<FaPlus className="text-xs" />}
                  position="left"
                  className="px-4 py-2.5 rounded-xl text-label-md shadow-orange-glow shrink-0"
                />
              </div>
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
                      className={`relative pb-3 pt-1 inline-flex items-center gap-2 text-body-md font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 min-h-[40px] ${isActive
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

              {activeTab === "friends" && (
                <DebouncedSearchInput
                  key={`friends-search-${searchResetCounter}`}
                  initialValue={debouncedFriendsSearch}
                  onDebouncedChange={handleFriendsSearchDebounced}
                  placeholder="Search friends by name or email..."
                  className="w-full sm:w-72 mb-2 sm:mb-1"
                />
              )}

              {activeTab === "discover" && (
                <DebouncedSearchInput
                  key="discover-search"
                  initialValue={debouncedDiscoverQuery}
                  onDebouncedChange={handleDiscoverSearchDebounced}
                  placeholder="Search workspace teammates by name, username, or email..."
                  className="w-full sm:w-80 mb-2 sm:mb-1"
                />
              )}
            </div>

            {/* TAB 1: MY FRIENDS */}
            {activeTab === "friends" && (
              <>
                {friendsQuery.isLoading && !friendsQuery.data ? (
                  <CardSkeletonGrid count={6} />
                ) : friendsQuery.isError && friends.length === 0 ? (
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
                    <p className="text-body-sm text-text-muted max-w-md">
                      {debouncedFriendsSearch
                        ? "Try a different name, username, or email search."
                        : "Find teammates from your shared workspaces or add collaborators directly to start building your network."}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5 mt-1">
                      {debouncedFriendsSearch ? (
                        <SecondaryBtn
                          type="button"
                          onClick={handleClearFriendsSearch}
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
                    {friends.map((friend) => {
                      const {
                        invitableWorkspaces,
                        canInvite,
                        inviteDisabledReason,
                      } = getFriendInviteEligibility(friend);
                      return (
                        <FriendCard
                          key={friend.id}
                          friend={friend}
                          isOnline={isUserOnline(friend.id)}
                          invitableWorkspaces={invitableWorkspaces}
                          canInvite={canInvite}
                          inviteDisabledReason={inviteDisabledReason}
                          onMessage={handleMessageFriend}
                          onInvite={handleOpenWorkspaceInvite}
                          onRemove={setFriendToRemove}
                        />
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {/* TAB 2: REQUESTS (INCOMING + SENT) */}
            {activeTab === "requests" && (
              <>
                {requestsQuery.isLoading && !requestsQuery.data ? (
                  <CardSkeletonGrid count={3} />
                ) : requestsQuery.isError && !requestsQuery.data ? (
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
                          {incomingRequests.map((req) => (
                            <FriendRequestCard
                              key={req.id}
                              req={req}
                              variant="incoming"
                              isOnline={isUserOnline(req.sender?.id)}
                              isBusy={pendingActionIds.has(String(req.id))}
                              isAcceptPending={acceptMutation.isPending}
                              onAccept={handleAcceptRequest}
                              onDecline={handleDeclineRequest}
                            />
                          ))}
                        </div>
                      )}
                    </div>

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
                          {outgoingRequests.map((req) => (
                            <FriendRequestCard
                              key={req.id}
                              req={req}
                              variant="outgoing"
                              isOnline={isUserOnline(req.receiver?.id)}
                              isBusy={pendingActionIds.has(String(req.id))}
                              onCancel={handleCancelRequest}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* TAB 3: FIND PEOPLE */}
            {activeTab === "discover" && (
              <DiscoverPeopleTab
                debouncedDiscoverQuery={debouncedDiscoverQuery}
                isLoading={discoverQuery.isLoading && !discoverQuery.data}
                isError={discoverQuery.isError && !discoverQuery.data}
                error={discoverQuery.error}
                discoverResults={discoverResults}
                onRetry={discoverQuery.refetch}
                isUserOnline={isUserOnline}
                pendingActionIds={pendingActionIds}
                onAccept={handleAcceptRequest}
                onDecline={handleDeclineRequest}
                onCancel={handleCancelRequest}
                onSendRequest={handleSendDiscoverRequest}
                onOpenAddModal={handleOpenAddModal}
              />
            )}
          </section>
        </main>

        <AddFriendModal
          key={isAddModalOpen ? "add-friend-open" : "add-friend-closed"}
          isOpen={isAddModalOpen}
          isPending={sendRequestMutation.isPending}
          serverError={addModalError}
          onClose={() => setIsAddModalOpen(false)}
          onSubmit={handleAddByIdentifier}
          onClearError={() => setAddModalError("")}
        />

        {/* MODAL 2: CONFIRM REMOVE FRIEND */}
        {friendToRemove && (
          <div
            onClick={() => {
              if (!removeFriendMutation.isPending) setFriendToRemove(null);
            }}
            className="fixed inset-0 z-50 bg-background/80 backdrop-blur-md flex items-end sm:items-center justify-center p-2.5 sm:p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/50 shadow-level-3 flex flex-col w-full max-w-md max-h-[90dvh] overflow-hidden"
            >
              <div className="shrink-0 flex items-start justify-between gap-3 p-5 sm:p-6 border-b border-outline-variant/30">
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
                  className="text-text-muted hover:text-text-main p-2 rounded-lg cursor-pointer shrink-0"
                >
                  <FaTimes />
                </button>
              </div>

              <div className="shrink-0 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-2.5 px-5 sm:px-6 py-4 bg-panel/95 dark:bg-surface-container">
                <GhostBtn
                  type="button"
                  disabled={removeFriendMutation.isPending}
                  onClick={() => setFriendToRemove(null)}
                  text="Cancel"
                  className="px-4 py-2.5 sm:py-2 rounded-lg justify-center"
                />
                <button
                  type="button"
                  disabled={removeFriendMutation.isPending}
                  onClick={() => removeFriendMutation.mutate(friendToRemove)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 rounded-lg bg-error text-white text-xs font-semibold hover:opacity-90 disabled:opacity-55 cursor-pointer"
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

        <InviteToWorkspaceModal
          key={inviteTargetFriend?.id || "invite-closed"}
          friend={inviteTargetFriend}
          managedWorkspaces={invitableWorkspacesForTarget}
          isPending={inviteWorkspaceMutation.isPending}
          serverError={inviteModalError}
          onClose={() => setInviteTargetFriend(null)}
          onSubmit={handleSubmitWorkspaceInvite}
          onClearError={() => setInviteModalError("")}
        />
      </div>
    </>
  );
};

export default Friends;