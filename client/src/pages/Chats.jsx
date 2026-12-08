import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Helmet } from "react-helmet-async";
import { toast } from "react-toastify";
import { FaArrowLeft, FaCircle, FaRegComments, FaTimes } from "react-icons/fa";
import {
  fetchConversationMessages,
  fetchConversations,
  openConversation,
} from "../configs/chatsApi";
import { fetchFriends } from "../configs/friendsApi";
import { SecondaryBtn } from "../configs/UseBtn";
import { extractApiError } from "../configs/workspaceHelpers";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";
import ChatAvatar from "../components/chats/ChatAvatar";
import ChatMessageInput from "../components/chats/ChatMessageInput";
import ChatMessageList from "../components/chats/ChatMessageList";
import ConversationSidebar from "../components/chats/ConversationSidebar";
import { mergeMessages } from "../components/chats/chatUtils";

const Chats = () => {
  const location = useLocation();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const { userData, isAuthenticated } = useGlobalUserContext();
  const currentUserId = userData?.id ? String(userData.id) : null;

  const {
    socket,
    isConnected,
    isUserOnline,
    joinConversation,
    leaveConversation,
    sendChatMessage,
    markConversationRead,
    emitTyping,
    emitStopTyping,
    refreshUnreadChatCount,
  } = useSocket();

  const [openingUserId, setOpeningUserId] = useState(null);
  const [selectedConversationId, setSelectedConversationId] = useState(null);
  const [loadingOlderConvId, setLoadingOlderConvId] = useState(null);
  const [typingUsersByConv, setTypingUsersByConv] = useState({});

  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const skipAutoScrollRef = useRef(false);
  const selectedConvRef = useRef(null);
  const conversationsRef = useRef([]);
  const markReadRef = useRef(markConversationRead);
  const refreshUnreadRef = useRef(refreshUnreadChatCount);
  const emitStopTypingRef = useRef(emitStopTyping);
  const peerTypingClearRef = useRef({});
  const handledDeepLinkRef = useRef("");

  // Cached queries (staleTime: Infinity inherited from QueryClient defaults)
  const conversationsQuery = useQuery({
    queryKey: ["chats", "conversations"],
    queryFn: fetchConversations,
    enabled: Boolean(isAuthenticated),
  });

  const friendsQuery = useQuery({
    queryKey: ["friends", ""],
    queryFn: () => fetchFriends(""),
    enabled: Boolean(isAuthenticated),
  });

  const messagesQuery = useQuery({
    queryKey: ["chats", "messages", String(selectedConversationId || "")],
    queryFn: async () => {
      const page = await fetchConversationMessages(selectedConversationId, {
        limit: 50,
      });
      const fetchedMessages = Array.isArray(page?.results) ? page.results : [];
      return {
        messages: mergeMessages([], fetchedMessages),
        hasMore: Boolean(page?.has_more),
        nextBefore: page?.next_before || null,
      };
    },
    enabled: Boolean(isAuthenticated && selectedConversationId),
  });

  const conversations = useMemo(
    () => (Array.isArray(conversationsQuery.data) ? conversationsQuery.data : []),
    [conversationsQuery.data]
  );

  const friends = useMemo(
    () => (Array.isArray(friendsQuery.data) ? friendsQuery.data : []),
    [friendsQuery.data]
  );

  useEffect(() => {
    selectedConvRef.current = selectedConversationId;
    conversationsRef.current = conversations;
    markReadRef.current = markConversationRead;
    refreshUnreadRef.current = refreshUnreadChatCount;
    emitStopTypingRef.current = emitStopTyping;
  });

  const upsertConversation = useCallback(
    (conv) => {
      if (!conv?.id) return;
      const convId = String(conv.id);
      queryClient.setQueryData(["chats", "conversations"], (prev = []) => {
        const list = Array.isArray(prev) ? prev : [];
        const idx = list.findIndex((c) => String(c.id) === convId);
        if (idx === -1) return [conv, ...list];
        const next = [...list];
        next[idx] = { ...list[idx], ...conv };
        return next;
      });
    },
    [queryClient]
  );

  const handleOpenOrSelectUser = useCallback(
    async (userId) => {
      if (!userId) return;
      const targetUserId = String(userId);
      const existing = conversationsRef.current.find(
        (c) => String(c.participant?.id) === targetUserId
      );
      if (existing) {
        setSelectedConversationId(String(existing.id));
        return;
      }

      setOpeningUserId(targetUserId);
      try {
        const conv = await openConversation(targetUserId);
        upsertConversation(conv);
        queryClient.invalidateQueries({
          queryKey: ["chats", "conversations"],
          refetchType: "all",
        });
        queryClient.invalidateQueries({
          queryKey: ["friends"],
          refetchType: "all",
        });
        setSelectedConversationId(String(conv.id));
      } catch (err) {
        toast.error(
          extractApiError(err, "Unable to start conversation with this user.")
        );
      } finally {
        setOpeningUserId(null);
      }
    },
    [upsertConversation, queryClient]
  );

  const isLoadingDirectory =
    (conversationsQuery.isLoading && !conversationsQuery.data) ||
    (friendsQuery.isLoading && !friendsQuery.data);

  const directoryError =
    conversationsQuery.isError && !conversationsQuery.data
      ? extractApiError(
          conversationsQuery.error,
          "Failed to load your conversations and contacts."
        )
      : "";

  const retryDirectory = useCallback(() => {
    conversationsQuery.refetch();
    friendsQuery.refetch();
  }, [conversationsQuery, friendsQuery]);

  // Support deep linking from Friends.jsx state or NotificationBell query parameters.
  useEffect(() => {
    if (isLoadingDirectory) return;

    const preselectUser = location.state?.preselectUser || null;
    const queryUserId = searchParams.get("user");
    const queryConvId = searchParams.get("conversation");
    const deepLinkKey = `${preselectUser?.id || ""}:${queryUserId || ""}:${queryConvId || ""}`;

    if (deepLinkKey === "::" || handledDeepLinkRef.current === deepLinkKey) {
      return;
    }
    handledDeepLinkRef.current = deepLinkKey;

    Promise.resolve().then(() => {
      if (queryConvId) {
        const matchedConv = conversations.find(
          (c) => String(c.id) === String(queryConvId)
        );
        if (matchedConv) {
          setSelectedConversationId(String(matchedConv.id));
        } else if (queryUserId) {
          handleOpenOrSelectUser(queryUserId);
        }
      } else if (preselectUser?.id) {
        handleOpenOrSelectUser(preselectUser.id);
      } else if (queryUserId) {
        handleOpenOrSelectUser(queryUserId);
      }

      if (queryUserId || queryConvId) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete("user");
        nextParams.delete("conversation");
        setSearchParams(nextParams, { replace: true });
      }
    });
  }, [
    conversations,
    handleOpenOrSelectUser,
    isLoadingDirectory,
    location.state,
    searchParams,
    setSearchParams,
  ]);

  // Join Socket.io conversation room when a conversation is selected.
  useEffect(() => {
    if (!selectedConversationId) return undefined;
    const convId = String(selectedConversationId);
    joinConversation(convId);
    return () => {
      emitStopTypingRef.current(convId);
      leaveConversation(convId);
    };
  }, [selectedConversationId, joinConversation, leaveConversation]);

  const currentMessages = useMemo(
    () =>
      selectedConversationId && Array.isArray(messagesQuery.data?.messages)
        ? messagesQuery.data.messages
        : [],
    [selectedConversationId, messagesQuery.data]
  );

  // Mark unread messages as read when opening or receiving data in active session.
  useEffect(() => {
    if (!selectedConversationId || !messagesQuery.data?.messages) return;
    const convId = String(selectedConversationId);

    const unreadIncomingIds = messagesQuery.data.messages
      .filter((m) => String(m.sender_id) !== currentUserId && !m.is_read)
      .map((m) => String(m.id));

    const matchedConv = conversationsRef.current.find(
      (c) => String(c.id) === convId
    );
    if (unreadIncomingIds.length === 0 && (matchedConv?.unread_count || 0) === 0) {
      return;
    }

    let active = true;
    const syncRead = async () => {
      try {
        await markReadRef.current(
          convId,
          unreadIncomingIds.length > 0 ? unreadIncomingIds : undefined
        );
        if (!active) return;
        queryClient.setQueryData(["chats", "conversations"], (prev = []) =>
          Array.isArray(prev)
            ? prev.map((c) =>
                String(c.id) === convId ? { ...c, unread_count: 0 } : c
              )
            : prev
        );
        queryClient.setQueryData(["chats", "messages", convId], (prev) => {
          if (!prev || !Array.isArray(prev.messages)) return prev;
          return {
            ...prev,
            messages: prev.messages.map((m) =>
              String(m.sender_id) !== currentUserId ? { ...m, is_read: true } : m
            ),
          };
        });
        refreshUnreadRef.current();
      } catch {
        // Silent; will sync on next read receipt
      }
    };

    void syncRead();
    return () => {
      active = false;
    };
  }, [selectedConversationId, messagesQuery.data?.messages, currentUserId, queryClient]);

  // Listen to real-time chat events from SocketContext and sync TanStack cache.
  useEffect(() => {
    if (!socket) return undefined;

    const handleIncomingMessage = async (msg) => {
      if (!msg?.id || !msg?.conversation_id) return;
      const convId = String(msg.conversation_id);
      const isFromMe = String(msg.sender_id) === currentUserId;
      const isViewingThisConv = selectedConvRef.current === convId;

      skipAutoScrollRef.current = false;
      queryClient.setQueryData(["chats", "messages", convId], (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          messages: mergeMessages(prev.messages || [], [msg]),
        };
      });

      setTypingUsersByConv((prev) => {
        if (!prev[convId]) return prev;
        const next = { ...prev };
        delete next[convId];
        return next;
      });

      const foundInList = conversationsRef.current.some(
        (c) => String(c.id) === convId
      );
      if (foundInList) {
        queryClient.setQueryData(["chats", "conversations"], (prev = []) =>
          Array.isArray(prev)
            ? prev.map((c) => {
                if (String(c.id) !== convId) return c;
                const nextUnread =
                  isFromMe || isViewingThisConv
                    ? 0
                    : (Number(c.unread_count) || 0) + 1;
                return {
                  ...c,
                  last_message: msg,
                  last_message_at: msg.created_at,
                  unread_count: nextUnread,
                };
              })
            : prev
        );
      } else {
        queryClient.invalidateQueries({
          queryKey: ["chats", "conversations"],
          refetchType: "all",
        });
      }

      if (!isFromMe && isViewingThisConv) {
        await markConversationRead(convId, [String(msg.id)]);
        refreshUnreadChatCount();
      }
    };

    const handleTyping = (payload) => {
      const convId = String(payload?.conversationId || "");
      const typerId = String(payload?.userId || "");
      if (!convId || !typerId || typerId === currentUserId) return;

      setTypingUsersByConv((prev) => ({ ...prev, [convId]: true }));
      if (peerTypingClearRef.current[convId]) {
        clearTimeout(peerTypingClearRef.current[convId]);
      }
      peerTypingClearRef.current[convId] = setTimeout(() => {
        setTypingUsersByConv((prev) => {
          const next = { ...prev };
          delete next[convId];
          return next;
        });
      }, 3500);
    };

    const handleStopTyping = (payload) => {
      const convId = String(payload?.conversationId || "");
      const typerId = String(payload?.userId || "");
      if (!convId || !typerId || typerId === currentUserId) return;
      if (peerTypingClearRef.current[convId]) {
        clearTimeout(peerTypingClearRef.current[convId]);
        delete peerTypingClearRef.current[convId];
      }
      setTypingUsersByConv((prev) => {
        if (!prev[convId]) return prev;
        const next = { ...prev };
        delete next[convId];
        return next;
      });
    };

    const handleReadReceipt = (payload) => {
      const convId = String(payload?.conversationId || "");
      const readerId = String(payload?.readerId || "");
      if (!convId || readerId === currentUserId) return;

      const readSet = new Set(
        Array.isArray(payload?.messageIds) ? payload.messageIds.map(String) : []
      );
      if (readSet.size === 0) return;

      queryClient.setQueryData(["chats", "messages", convId], (prev) => {
        if (!prev || !Array.isArray(prev.messages)) return prev;
        return {
          ...prev,
          messages: prev.messages.map((m) =>
            readSet.has(String(m.id))
              ? { ...m, is_read: true, read_at: payload?.readAt || m.read_at }
              : m
          ),
        };
      });
    };

    socket.on("chat:message", handleIncomingMessage);
    socket.on("chat:typing", handleTyping);
    socket.on("chat:stop_typing", handleStopTyping);
    socket.on("chat:read_receipt", handleReadReceipt);

    return () => {
      socket.off("chat:message", handleIncomingMessage);
      socket.off("chat:typing", handleTyping);
      socket.off("chat:stop_typing", handleStopTyping);
      socket.off("chat:read_receipt", handleReadReceipt);
    };
  }, [socket, currentUserId, markConversationRead, refreshUnreadChatCount, queryClient]);

  // Build unified contacts directory (conversations + friends not yet messaged).
  const contacts = useMemo(() => {
    const convContacts = [];
    const seenUserIds = new Set();

    for (const conv of conversations) {
      const p = conv.participant;
      if (!p?.id) continue;
      const uid = String(p.id);
      seenUserIds.add(uid);

      const handle = p.username ? `@${p.username}` : p.email || "";
      const sharedWs = Array.isArray(p.shared_workspaces) ? p.shared_workspaces[0] : null;

      convContacts.push({
        key: `conv:${conv.id}`,
        conversationId: String(conv.id),
        userId: uid,
        name: p.full_name || p.email || "Teammate",
        role: p.job_title || handle || "Teammate",
        avatar: p.avatar_url || "",
        workspace: sharedWs?.name || (p.is_friend ? "Direct Friend" : "Teammate"),
        workspaceVariant: sharedWs ? "squad" : "marketing",
        handle,
        online: isUserOnline(uid),
        unread: Number(conv.unread_count) || 0,
        lastMessage: conv.last_message || null,
        lastActivityTs: conv.last_message_at
          ? new Date(conv.last_message_at).getTime()
          : new Date(conv.updated_at || conv.created_at || 0).getTime(),
      });
    }

    convContacts.sort((a, b) => b.lastActivityTs - a.lastActivityTs);

    const friendOnlyContacts = [];
    for (const friend of friends) {
      const uid = String(friend.id);
      if (seenUserIds.has(uid)) continue;
      const handle = friend.username ? `@${friend.username}` : friend.email || "";
      const sharedWs = Array.isArray(friend.shared_workspaces)
        ? friend.shared_workspaces[0]
        : null;

      friendOnlyContacts.push({
        key: `user:${uid}`,
        conversationId: null,
        userId: uid,
        name: friend.full_name || friend.email || "Friend",
        role: friend.job_title || handle || "Friend",
        avatar: friend.avatar_url || "",
        workspace: sharedWs?.name || "Direct Friend",
        workspaceVariant: sharedWs ? "squad" : "marketing",
        handle,
        online: isUserOnline(uid),
        unread: 0,
        lastMessage: null,
        lastActivityTs: 0,
      });
    }

    friendOnlyContacts.sort((a, b) => {
      const onlineDiff = Number(b.online) - Number(a.online);
      if (onlineDiff !== 0) return onlineDiff;
      return a.name.localeCompare(b.name);
    });

    return [...convContacts, ...friendOnlyContacts];
  }, [conversations, friends, isUserOnline]);

  const selectedContact = useMemo(
    () =>
      contacts.find(
        (c) =>
          selectedConversationId &&
          c.conversationId === String(selectedConversationId)
      ) || null,
    [contacts, selectedConversationId]
  );

  const currentPagination = useMemo(
    () =>
      selectedConversationId && messagesQuery.data
        ? {
            hasMore: Boolean(messagesQuery.data.hasMore),
            nextBefore: messagesQuery.data.nextBefore || null,
          }
        : { hasMore: false, nextBefore: null },
    [selectedConversationId, messagesQuery.data]
  );

  const isPeerTyping = Boolean(
    selectedConversationId && typingUsersByConv[selectedConversationId]
  );

  useEffect(() => {
    if (!skipAutoScrollRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    skipAutoScrollRef.current = false;
  }, [selectedConversationId, currentMessages.length, isPeerTyping]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        setSelectedConversationId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const activeTimers = peerTypingClearRef.current;
    return () => {
      for (const timer of Object.values(activeTimers)) {
        clearTimeout(timer);
      }
    };
  }, []);

  const handleSelectContact = useCallback(
    (contact) => {
      if (contact.conversationId) {
        setSelectedConversationId(contact.conversationId);
      } else {
        handleOpenOrSelectUser(contact.userId);
      }
    },
    [handleOpenOrSelectUser]
  );

  const handleLoadOlderMessages = useCallback(async () => {
    if (
      !selectedConversationId ||
      !currentPagination.hasMore ||
      !currentPagination.nextBefore ||
      loadingOlderConvId === selectedConversationId
    ) {
      return;
    }

    const convId = String(selectedConversationId);
    const container = scrollContainerRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    setLoadingOlderConvId(convId);

    try {
      const page = await fetchConversationMessages(convId, {
        limit: 50,
        before: currentPagination.nextBefore,
      });
      const olderMsgs = Array.isArray(page?.results) ? page.results : [];
      skipAutoScrollRef.current = true;
      queryClient.setQueryData(["chats", "messages", convId], (prev) => ({
        messages: mergeMessages(prev?.messages || [], olderMsgs),
        hasMore: Boolean(page?.has_more),
        nextBefore: page?.next_before || null,
      }));

      requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight;
        }
      });
    } catch (err) {
      toast.error(extractApiError(err, "Failed to load earlier messages."));
    } finally {
      setLoadingOlderConvId(null);
    }
  }, [
    selectedConversationId,
    currentPagination.hasMore,
    currentPagination.nextBefore,
    loadingOlderConvId,
    queryClient,
  ]);

  const handleSend = useCallback(
    async (convId, content) => {
      try {
        const saved = await sendChatMessage(convId, content);
        if (saved?.id) {
          skipAutoScrollRef.current = false;
          queryClient.setQueryData(["chats", "messages", convId], (prev) => ({
            messages: mergeMessages(prev?.messages || [], [saved]),
            hasMore: Boolean(prev?.hasMore),
            nextBefore: prev?.nextBefore || null,
          }));
          queryClient.setQueryData(["chats", "conversations"], (prev = []) =>
            Array.isArray(prev)
              ? prev.map((c) =>
                  String(c.id) === convId
                    ? {
                        ...c,
                        last_message: saved,
                        last_message_at: saved.created_at,
                        unread_count: 0,
                      }
                    : c
                )
              : prev
          );
          queryClient.invalidateQueries({
            queryKey: ["chats", "conversations"],
            refetchType: "all",
          });
          refreshUnreadRef.current();
        }
        return true;
      } catch (err) {
        toast.error(
          extractApiError(err, "Unable to send message. Please try again.")
        );
        return false;
      }
    },
    [sendChatMessage, queryClient]
  );

  const onlineCount = useMemo(
    () => contacts.filter((c) => c.online).length,
    [contacts]
  );
  const unreadTotal = useMemo(
    () => contacts.reduce((sum, c) => sum + c.unread, 0),
    [contacts]
  );

  return (
    <>
      <Helmet>
        <title>WorkPilot | Chats</title>
      </Helmet>

      <div className="min-h-[calc(100dvh-4.5rem)] surface-level-0 text-text-main flex flex-col w-full flex-1 min-w-0 selection:bg-brand-orange selection:text-white">
        <main className="flex-1 min-w-0 px-3 sm:px-6 lg:px-8 py-3 sm:py-4 max-w-[1440px] w-full mx-auto flex flex-col">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 h-[calc(100dvh-5.75rem)] sm:h-[calc(100dvh-6.5rem)] min-h-[440px] w-full min-w-0 flex-1">
            {/* LEFT COLUMN: ACTIVE CHAT SESSION (8 COLS) */}
            <section
              className={`${
                selectedContact ? "flex" : "hidden lg:flex"
              } lg:col-span-8 min-w-0 w-full min-h-0 bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 flex-col overflow-hidden relative`}
            >
              {selectedContact ? (
                <>
                  <header className="px-3.5 sm:px-5 py-3 sm:py-3.5 bg-panel/90 dark:bg-surface-container-high/60 border-b border-outline-variant/40 flex items-center justify-between gap-2.5 sm:gap-4 shrink-0">
                    <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setSelectedConversationId(null)}
                        aria-label="Back to contacts"
                        className="lg:hidden p-2 -ml-1 rounded-lg text-text-muted hover:text-text-main hover:bg-card transition-colors cursor-pointer shrink-0 min-w-[38px] min-h-[38px] flex items-center justify-center"
                      >
                        <FaArrowLeft className="text-sm" />
                      </button>

                      <div className="relative shrink-0">
                        <ChatAvatar
                          src={selectedContact.avatar}
                          name={selectedContact.name}
                          sizeClass="w-9 h-9 sm:w-11 sm:h-11"
                        />
                        <span
                          title={selectedContact.online ? "Online" : "Offline"}
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-panel dark:border-surface-container ${
                            selectedContact.online
                              ? "bg-brand-emerald"
                              : "bg-text-placeholder"
                          }`}
                        />
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                          <h2 className="text-title-md font-bold text-text-main truncate max-w-full">
                            {selectedContact.name}
                          </h2>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-medium max-w-[140px] sm:max-w-none truncate ${
                              selectedContact.workspaceVariant === "marketing"
                                ? "bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/30"
                                : "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30"
                            }`}
                          >
                            {selectedContact.workspace}
                          </span>
                          {selectedContact.handle && (
                            <span className="hidden sm:inline-flex px-2 py-0.5 rounded bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[11px] font-mono font-semibold">
                              {selectedContact.handle}
                            </span>
                          )}
                        </div>
                        <p className="text-body-sm text-text-muted truncate mt-0.5">
                          {selectedContact.role} •{" "}
                          {isPeerTyping ? (
                            <span className="text-brand-orange font-medium animate-pulse">
                              Typing...
                            </span>
                          ) : (
                            <span
                              className={
                                selectedContact.online
                                  ? "text-brand-emerald font-medium"
                                  : "text-text-placeholder"
                              }
                            >
                              {selectedContact.online ? "Active now" : "Offline"}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${
                          isConnected
                            ? "bg-brand-emerald/10 border-brand-emerald/30 text-brand-emerald"
                            : "bg-amber-500/10 border-amber-500/30 text-amber-400"
                        }`}
                      >
                        <FaCircle className="text-[7px]" />
                        {isConnected ? "Live Sync" : "Reconnecting"}
                      </span>

                      <button
                        type="button"
                        onClick={() => setSelectedConversationId(null)}
                        aria-label="Close chat session"
                        title="Close session (Esc)"
                        className="hidden lg:inline-flex p-2.5 rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                      >
                        <FaTimes className="text-sm" />
                      </button>
                    </div>
                  </header>

                  <ChatMessageList
                    selectedContact={selectedContact}
                    currentUserId={currentUserId}
                    messages={currentMessages}
                    hasMore={currentPagination.hasMore}
                    isLoadingInitial={
                      messagesQuery.isLoading && !messagesQuery.data
                    }
                    isLoadingOlder={loadingOlderConvId === selectedConversationId}
                    isPeerTyping={isPeerTyping}
                    onLoadOlder={handleLoadOlderMessages}
                    scrollContainerRef={scrollContainerRef}
                    messagesEndRef={messagesEndRef}
                  />

                  <ChatMessageInput
                    conversationId={selectedConversationId}
                    recipientName={selectedContact.name}
                    onSendMessage={handleSend}
                    onEmitTyping={emitTyping}
                    onEmitStopTyping={emitStopTyping}
                  />
                </>
              ) : (
                <div className="flex-1 min-w-0 flex flex-col items-center justify-center p-8 text-center relative overflow-hidden select-none">
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-72 h-72 bg-brand-orange/10 rounded-full blur-3xl pointer-events-none" />
                  <div className="absolute top-1/3 left-1/3 w-48 h-48 bg-brand-cyan/10 rounded-full blur-2xl pointer-events-none" />

                  <div className="relative flex items-center justify-center w-24 h-24 mb-6">
                    <div className="absolute inset-0 rounded-full border border-dashed border-brand-orange/40 animate-[spin_25s_linear_infinite]" />
                    <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-orange/20 to-brand-cyan/10 border border-outline-variant/40 flex items-center justify-center text-brand-orange shadow-level-2">
                      <FaRegComments className="text-3xl" />
                    </div>
                  </div>

                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/40 mb-3">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isConnected
                          ? "bg-brand-emerald animate-pulse"
                          : "bg-amber-400"
                      }`}
                    />
                    <span className="text-label-caps text-text-muted font-mono">
                      {isConnected ? "SOCKET LIVE" : "SYNCING SOCKET"} •{" "}
                      {onlineCount} CONTACTS ONLINE
                    </span>
                  </div>

                  <h2 className="text-headline-md text-text-main font-bold tracking-tight">
                    No conversation selected
                  </h2>
                  <p className="text-body-md text-text-muted mt-2 leading-relaxed max-w-md">
                    Select a connection or workspace teammate from the{" "}
                    <span className="text-text-main font-semibold">
                      Contacts Directory
                    </span>{" "}
                    on the right to start collaborating in real time.
                  </p>

                  {contacts.length > 0 && (
                    <div className="mt-7 flex flex-col items-center gap-2.5">
                      <span className="text-label-caps text-text-placeholder">
                        Quick Connect
                      </span>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {contacts.slice(0, 3).map((person) => (
                          <SecondaryBtn
                            key={person.key}
                            type="button"
                            disabled={openingUserId === person.userId}
                            onClick={() => handleSelectContact(person)}
                            text={person.name}
                            icon={
                              <ChatAvatar
                                src={person.avatar}
                                name={person.name}
                                sizeClass="w-5 h-5"
                              />
                            }
                            position="left"
                            className="px-3.5 py-1.5 rounded-full text-label-md"
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* RIGHT COLUMN: CONTACTS DIRECTORY (4 COLS) */}
            <ConversationSidebar
              className={selectedContact ? "hidden lg:flex" : "flex"}
              contacts={contacts}
              onlineCount={onlineCount}
              unreadTotal={unreadTotal}
              selectedConversationId={selectedConversationId}
              openingUserId={openingUserId}
              typingUsersByConv={typingUsersByConv}
              currentUserId={currentUserId}
              isLoadingDirectory={isLoadingDirectory}
              directoryError={directoryError}
              onRetryDirectory={retryDirectory}
              onSelectContact={handleSelectContact}
            />
          </div>
        </main>
      </div>
    </>
  );
};

export default Chats;