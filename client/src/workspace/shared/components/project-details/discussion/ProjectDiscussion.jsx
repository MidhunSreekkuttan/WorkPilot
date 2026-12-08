import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FaTimes } from "react-icons/fa";
import { toast } from "react-toastify";
import ChatAvatar from "../../../../../components/chats/ChatAvatar";
import { mergeMessages } from "../../../../../components/chats/chatUtils";
import {
  fetchProjectDiscussion,
  fetchProjectDiscussionMessages,
} from "../../../../../configs/projectDiscussionApi";
import { useGlobalUserContext } from "../../../../../context/GlobalUserContext";
import { useSocket } from "../../../../../context/SocketContext";
import DiscussionHeader from "./DiscussionHeader";
import { ImageLightboxModal } from "./AuthorizedAttachmentImage";
import MessageComposer from "./MessageComposer";
import MessageList from "./MessageList";

const ProjectDiscussion = ({
  workspaceId,
  projectId,
  projectName,
  onUnauthorized,
}) => {
  const queryClient = useQueryClient();
  const { userData } = useGlobalUserContext();
  const currentUserId = userData?.id ? String(userData.id) : "";

  const {
    isConnected,
    isUserOnline,
    subscribe,
    joinProjectDiscussion,
    leaveProjectDiscussion,
    sendProjectMessage,
    markProjectDiscussionRead,
    emitProjectTyping,
    emitProjectStopTyping,
  } = useSocket();

  const [showParticipants, setShowParticipants] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [typingUserIds, setTypingUserIds] = useState([]);
  const [showScrollToBottom, setShowScrollToBottom] = useState(false);
  const [pendingNewBelowCount, setPendingNewBelowCount] = useState(0);
  const [previewImage, setPreviewImage] = useState(null);

  const scrollContainerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const hasInitialScrolledRef = useRef(false);
  const lastMessageCountRef = useRef(0);
  const lastMarkedMsgIdRef = useRef(null);
  const typingTimersRef = useRef(new Map());

  const discussionQueryKey = useMemo(
    () => ["project-discussion", String(workspaceId), String(projectId)],
    [projectId, workspaceId]
  );
  const messagesQueryKey = useMemo(
    () => ["project-discussion-messages", String(workspaceId), String(projectId)],
    [projectId, workspaceId]
  );

  const {
    data: discussionData,
    isLoading: isLoadingDiscussion,
    error: discussionError,
    refetch: refetchDiscussion,
  } = useQuery({
    queryKey: discussionQueryKey,
    queryFn: () => fetchProjectDiscussion(workspaceId, projectId),
    enabled: Boolean(workspaceId && projectId),
    refetchOnMount: "always",
    retry: (failureCount, err) => {
      const code = err?.response?.status;
      if (code === 403 || code === 404) return false;
      return failureCount < 1;
    },
  });

  const {
    data: messagesData,
    isLoading: isLoadingMessages,
    error: messagesError,
    refetch: refetchMessages,
  } = useQuery({
    queryKey: messagesQueryKey,
    queryFn: () =>
      fetchProjectDiscussionMessages(workspaceId, projectId, { limit: 30 }),
    enabled: Boolean(workspaceId && projectId),
    refetchOnMount: "always",
    retry: (failureCount, err) => {
      const code = err?.response?.status;
      if (code === 403 || code === 404) return false;
      return failureCount < 1;
    },
  });

  useEffect(() => {
    const activeErr = discussionError || messagesError;
    const status = activeErr?.response?.status;
    if (status === 403 || status === 404) {
      onUnauthorized?.(activeErr);
    }
  }, [discussionError, messagesError, onUnauthorized]);

  const participants = useMemo(
    () =>
      Array.isArray(discussionData?.participants)
        ? discussionData.participants
        : [],
    [discussionData]
  );

  const sortedParticipants = useMemo(() => {
    return [...participants].sort((a, b) => {
      const onlineA = isUserOnline(a.id) ? 0 : 1;
      const onlineB = isUserOnline(b.id) ? 0 : 1;
      if (onlineA !== onlineB) return onlineA - onlineB;
      return (a.full_name || "").localeCompare(b.full_name || "");
    });
  }, [isUserOnline, participants]);

  const onlineParticipantCount = useMemo(
    () => participants.filter((p) => isUserOnline(p.id)).length,
    [isUserOnline, participants]
  );

  const messages = useMemo(
    () => (Array.isArray(messagesData?.results) ? messagesData.results : []),
    [messagesData]
  );

  const readStates = useMemo(() => {
    if (Array.isArray(discussionData?.read_states)) {
      return discussionData.read_states;
    }
    return Array.isArray(messagesData?.read_states)
      ? messagesData.read_states
      : [];
  }, [discussionData, messagesData]);

  const hasMore = Boolean(messagesData?.has_more);
  const nextBefore = messagesData?.next_before || null;

  // Join Socket.IO project room on mount and reconnect; leave on unmount
  useEffect(() => {
    if (!workspaceId || !projectId || !isConnected) return undefined;

    let cancelled = false;
    joinProjectDiscussion(workspaceId, projectId).then((res) => {
      if (cancelled || !res) return;
      if (!res.ok && (res.status === 403 || res.status === 404)) {
        onUnauthorized?.({
          response: {
            status: res.status,
            data: { detail: res.error },
          },
        });
      }
    });

    return () => {
      cancelled = true;
      leaveProjectDiscussion(projectId);
    };
  }, [
    isConnected,
    joinProjectDiscussion,
    leaveProjectDiscussion,
    onUnauthorized,
    projectId,
    workspaceId,
  ]);

  const clearTypingUser = useCallback((uid) => {
    const cleanUid = String(uid);
    const existingTimer = typingTimersRef.current.get(cleanUid);
    if (existingTimer) {
      clearTimeout(existingTimer);
      typingTimersRef.current.delete(cleanUid);
    }
    setTypingUserIds((prev) => prev.filter((id) => id !== cleanUid));
  }, []);

  // Typing & stop-typing real-time subscriptions
  useEffect(() => {
    const timersMap = typingTimersRef.current;

    const unsubTyping = subscribe("project-chat:typing", (payload) => {
      if (String(payload?.projectId) !== String(projectId)) return;
      const uid = payload?.userId ? String(payload.userId) : "";
      if (!uid || uid === currentUserId) return;

      const existing = timersMap.get(uid);
      if (existing) clearTimeout(existing);

      timersMap.set(
        uid,
        window.setTimeout(() => {
          clearTypingUser(uid);
        }, 4000)
      );

      setTypingUserIds((prev) => (prev.includes(uid) ? prev : [...prev, uid]));
    });

    const unsubStopTyping = subscribe("project-chat:stop_typing", (payload) => {
      if (String(payload?.projectId) !== String(projectId)) return;
      const uid = payload?.userId ? String(payload.userId) : "";
      if (uid) clearTypingUser(uid);
    });

    const unsubMessage = subscribe("project-chat:message", (payload) => {
      if (String(payload?.projectId) !== String(projectId)) return;
      const senderId = payload?.message?.sender_id;
      if (senderId) clearTypingUser(senderId);
    });

    return () => {
      unsubTyping();
      unsubStopTyping();
      unsubMessage();
      for (const timerId of timersMap.values()) {
        clearTimeout(timerId);
      }
      timersMap.clear();
    };
  }, [clearTypingUser, currentUserId, projectId, subscribe]);

  const typingUsers = useMemo(() => {
    const byId = new Map(participants.map((p) => [String(p.id), p]));
    return typingUserIds.map((uid) => ({
      user_id: uid,
      full_name: byId.get(uid)?.full_name || "Teammate",
    }));
  }, [participants, typingUserIds]);

  const scrollToBottom = useCallback((behavior = "smooth") => {
    window.requestAnimationFrame(() => {
      messagesEndRef.current?.scrollIntoView({ behavior });
    });
  }, []);

  const syncReadUpToLatest = useCallback(
    async (latestMsg) => {
      if (!latestMsg?.id || !workspaceId || !projectId) return;
      const latestId = String(latestMsg.id);
      if (lastMarkedMsgIdRef.current === latestId) return;

      lastMarkedMsgIdRef.current = latestId;
      try {
        await markProjectDiscussionRead(workspaceId, projectId, latestId);
      } catch {
        // Keep silent; allow future attempts if message read fails transiently
        if (lastMarkedMsgIdRef.current === latestId) {
          lastMarkedMsgIdRef.current = null;
        }
      }
    },
    [markProjectDiscussionRead, projectId, workspaceId]
  );

  // Initial scroll + automatic scroll & read sync on new messages
  useEffect(() => {
    if (isLoadingMessages) return;

    const latestMsg =
      messages.length > 0 ? messages[messages.length - 1] : null;

    if (!hasInitialScrolledRef.current) {
      hasInitialScrolledRef.current = true;
      lastMessageCountRef.current = messages.length;
      if (messages.length > 0) {
        scrollToBottom("auto");
        if (
          Number(discussionData?.unread_count || 0) > 0 ||
          (latestMsg && String(latestMsg.sender_id) !== currentUserId)
        ) {
          void syncReadUpToLatest(latestMsg);
        }
      }
      return;
    }

    const prevCount = lastMessageCountRef.current;
    lastMessageCountRef.current = messages.length;

    if (messages.length <= prevCount || !latestMsg) return;

    const sentByMe = String(latestMsg.sender_id) === currentUserId;
    if (sentByMe || isNearBottomRef.current) {
      scrollToBottom("smooth");
      setPendingNewBelowCount(0);
      if (!sentByMe) {
        void syncReadUpToLatest(latestMsg);
      }
    } else {
      setPendingNewBelowCount((count) => count + (messages.length - prevCount));
    }
  }, [
    currentUserId,
    discussionData?.unread_count,
    isLoadingMessages,
    messages,
    scrollToBottom,
    syncReadUpToLatest,
  ]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 120;
    isNearBottomRef.current = nearBottom;
    setShowScrollToBottom(!nearBottom && messages.length > 0);

    if (nearBottom) {
      setPendingNewBelowCount(0);
      const latestMsg =
        messages.length > 0 ? messages[messages.length - 1] : null;
      if (latestMsg && Number(discussionData?.unread_count || 0) > 0) {
        void syncReadUpToLatest(latestMsg);
      }
    }
  }, [discussionData?.unread_count, messages, syncReadUpToLatest]);

  const handleJumpToLatest = useCallback(() => {
    isNearBottomRef.current = true;
    setPendingNewBelowCount(0);
    setShowScrollToBottom(false);
    scrollToBottom("smooth");
    const latestMsg =
      messages.length > 0 ? messages[messages.length - 1] : null;
    if (latestMsg) {
      void syncReadUpToLatest(latestMsg);
    }
  }, [messages, scrollToBottom, syncReadUpToLatest]);

  const handleLoadOlder = useCallback(async () => {
    if (!hasMore || !nextBefore || isLoadingOlder) return;

    const el = scrollContainerRef.current;
    const prevHeight = el?.scrollHeight || 0;
    const prevTop = el?.scrollTop || 0;

    setIsLoadingOlder(true);
    try {
      const olderData = await fetchProjectDiscussionMessages(
        workspaceId,
        projectId,
        { limit: 30, before: nextBefore }
      );

      queryClient.setQueryData(messagesQueryKey, (oldData) => {
        if (!oldData) return olderData;
        return {
          ...oldData,
          results: mergeMessages(olderData.results || [], oldData.results || []),
          has_more: Boolean(olderData.has_more),
          next_before: olderData.next_before || null,
        };
      });

      window.requestAnimationFrame(() => {
        if (scrollContainerRef.current) {
          const newHeight = scrollContainerRef.current.scrollHeight;
          scrollContainerRef.current.scrollTop =
            newHeight - prevHeight + prevTop;
        }
      });
    } catch (err) {
      toast.error(
        err?.response?.data?.error || "Could not load earlier messages."
      );
    } finally {
      setIsLoadingOlder(false);
    }
  }, [
    hasMore,
    isLoadingOlder,
    messagesQueryKey,
    nextBefore,
    projectId,
    queryClient,
    workspaceId,
  ]);

  const handleSendMessage = useCallback(
    async (content) => {
      try {
        await sendProjectMessage(workspaceId, projectId, content);
        isNearBottomRef.current = true;
        scrollToBottom("smooth");
        return true;
      } catch (err) {
        const status = err?.response?.status || err?.status;
        if (status === 403 || status === 404) {
          onUnauthorized?.(err);
        } else {
          toast.error(
            err?.response?.data?.error ||
              err?.message ||
              "Failed to send message."
          );
        }
        return false;
      }
    },
    [onUnauthorized, projectId, scrollToBottom, sendProjectMessage, workspaceId]
  );

  const handleEmitTyping = useCallback(() => {
    emitProjectTyping(workspaceId, projectId);
  }, [emitProjectTyping, projectId, workspaceId]);

  const handleEmitStopTyping = useCallback(() => {
    emitProjectStopTyping(workspaceId, projectId);
  }, [emitProjectStopTyping, projectId, workspaceId]);

  const handleRetry = useCallback(() => {
    void refetchDiscussion();
    void refetchMessages();
  }, [refetchDiscussion, refetchMessages]);

  const handleAttachmentMissing = useCallback(() => {
    const wId = String(workspaceId);
    const pId = String(projectId);
    queryClient.invalidateQueries({
      queryKey: ["project-discussion-messages", wId, pId],
      refetchType: "all",
    });
    queryClient.invalidateQueries({
      queryKey: ["project-discussion", wId, pId],
      refetchType: "all",
    });
    queryClient.invalidateQueries({
      queryKey: ["project-files", wId, pId],
      refetchType: "all",
    });
    queryClient.invalidateQueries({
      queryKey: ["workspace-files", wId],
      refetchType: "all",
    });
  }, [projectId, queryClient, workspaceId]);

  return (
    <section
      aria-label="Project Discussion"
      className="bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 overflow-hidden flex h-[calc(100dvh-13rem)] sm:h-[calc(100dvh-16rem)] min-h-[440px] max-h-[780px] relative"
    >
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <DiscussionHeader
          projectName={projectName}
          participants={participants}
          onlineCount={onlineParticipantCount}
          isConnected={isConnected}
          isUserOnline={isUserOnline}
          showParticipants={showParticipants}
          onToggleParticipants={() => setShowParticipants((prev) => !prev)}
        />

        <MessageList
          projectName={projectName}
          messages={messages}
          readStates={readStates}
          currentUserId={currentUserId}
          hasMore={hasMore}
          isLoadingInitial={isLoadingMessages || isLoadingDiscussion}
          isLoadingOlder={isLoadingOlder}
          error={messagesError || discussionError}
          onRetry={handleRetry}
          onLoadOlder={handleLoadOlder}
          typingUsers={typingUsers}
          scrollContainerRef={scrollContainerRef}
          messagesEndRef={messagesEndRef}
          onScroll={handleScroll}
          pendingNewBelowCount={pendingNewBelowCount}
          showScrollToBottom={showScrollToBottom}
          onJumpToLatest={handleJumpToLatest}
          onPreviewImage={setPreviewImage}
          onAttachmentMissing={handleAttachmentMissing}
        />

        <MessageComposer
          projectName={projectName}
          disabled={Boolean(messagesError || discussionError)}
          onSendMessage={handleSendMessage}
          onEmitTyping={handleEmitTyping}
          onEmitStopTyping={handleEmitStopTyping}
        />
      </div>

      {showParticipants && (
        <aside
          aria-label="Project Discussion Participants"
          className="w-full max-w-[288px] sm:w-72 border-l border-outline-variant/40 bg-panel dark:bg-surface-container-low flex flex-col shrink-0 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:shadow-level-3"
        >
          <div className="px-4 py-3.5 border-b border-outline-variant/40 flex items-center justify-between">
            <div>
              <h3 className="text-label-md font-semibold text-text-main uppercase tracking-wider font-mono">
                Channel Members
              </h3>
              <p className="text-[11px] font-mono text-text-muted">
                {onlineParticipantCount} online · {participants.length} total
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowParticipants(false)}
              aria-label="Close members list"
              className="p-1.5 rounded-lg text-text-muted hover:text-text-main hover:bg-card transition-colors cursor-pointer"
            >
              <FaTimes className="text-xs" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 space-y-1.5">
            {sortedParticipants.map((member) => {
              const online = Boolean(isUserOnline(member.id));
              const isSelf = String(member.id) === currentUserId;
              return (
                <div
                  key={member.id}
                  className="flex items-center gap-2.5 p-2 rounded-xl hover:bg-card/80 dark:hover:bg-surface-container-high/70 transition-colors"
                >
                  <div className="relative shrink-0">
                    <ChatAvatar
                      src={member.avatar_url}
                      name={member.full_name}
                      sizeClass="w-8 h-8"
                    />
                    <span
                      className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-panel dark:border-surface-container-low ${
                        online ? "bg-brand-emerald" : "bg-outline-variant"
                      }`}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="text-body-sm font-medium text-text-main truncate">
                        {member.full_name}
                        {isSelf ? " (You)" : ""}
                      </p>
                      {member.is_workspace_manager && (
                        <span className="px-1.5 py-0.5 rounded bg-brand-cyan/15 text-brand-cyan text-[9px] font-mono uppercase shrink-0">
                          Manager
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-text-muted truncate">
                      {online ? "Online" : "Offline"}
                      {member.job_title ? ` · ${member.job_title}` : ""}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      )}

      <ImageLightboxModal
        preview={previewImage}
        onClose={() => setPreviewImage(null)}
      />
    </section>
  );
};

export default ProjectDiscussion;
