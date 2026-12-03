import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { toast } from "react-toastify";
import {
  FaCheck,
  FaCheckDouble,
  FaCircle,
  FaCode,
  FaComments,
  FaPaperPlane,
  FaRegComments,
  FaSearch,
  FaSmile,
  FaSpinner,
  FaTimes,
} from "react-icons/fa";
import {
  fetchConversationMessages,
  fetchConversations,
  openConversation,
} from "../configs/chatsApi";
import { fetchFriends } from "../configs/friendsApi";
import { PrimaryBtn, SecondaryBtn } from "../configs/UseBtn";
import { extractApiError } from "../configs/workspaceHelpers";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";

const QUICK_EMOJIS = ["👍", "🔥", "🚀", "✅", "👀", "🎉", "😊", "🙏"];

const ChatAvatar = ({ src, name, sizeClass = "w-11 h-11" }) => {
  const [failedSrc, setFailedSrc] = useState("");
  const showImage = Boolean(src) && failedSrc !== src;
  const initials = (name || "U")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  if (showImage) {
    return (
      <img
        src={src}
        alt={name || "User"}
        onError={() => setFailedSrc(src)}
        className={`${sizeClass} rounded-full object-cover ring-2 ring-surface-container-highest`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full ring-2 ring-surface-container-highest bg-brand-orange/15 text-brand-orange border border-brand-orange/30 font-mono font-bold text-xs flex items-center justify-center`}
    >
      {initials || "U"}
    </div>
  );
};

const formatMessageTime = (isoValue) => {
  if (!isoValue) return "";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

const SKELETON_ROWS = [
  { id: "sk-1", isMe: false, widthClass: "w-48 sm:w-64", heightClass: "h-11", delay: "0ms" },
  { id: "sk-2", isMe: true, widthClass: "w-40 sm:w-56", heightClass: "h-10", delay: "120ms" },
  { id: "sk-3", isMe: false, widthClass: "w-56 sm:w-80", heightClass: "h-16", delay: "240ms" },
  { id: "sk-4", isMe: true, widthClass: "w-36 sm:w-52", heightClass: "h-10", delay: "360ms" },
  { id: "sk-5", isMe: false, widthClass: "w-44 sm:w-60", heightClass: "h-12", delay: "480ms" },
];

const ChatSessionLoader = () => (
  <div
    role="status"
    aria-label="Syncing message history"
    className="py-4 space-y-5 select-none"
  >
    <div className="flex justify-center">
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-card/80 dark:bg-surface-container-low border border-outline-variant/30 text-[11px] font-mono text-text-muted animate-pulse">
        <span className="inline-flex gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce" />
          <span
            className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce"
            style={{ animationDelay: "120ms" }}
          />
          <span
            className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce"
            style={{ animationDelay: "240ms" }}
          />
        </span>
        <span>Syncing conversation...</span>
      </div>
    </div>

    {SKELETON_ROWS.map((row) => (
      <div
        key={row.id}
        className={`flex flex-col ${row.isMe ? "items-end" : "items-start"} animate-pulse`}
        style={{ animationDelay: row.delay }}
      >
        <div className="flex items-end gap-2.5">
          {!row.isMe && (
            <div className="w-7 h-7 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/30 shrink-0 mb-1" />
          )}
          <div
            className={`${row.widthClass} ${row.heightClass} rounded-2xl border ${
              row.isMe
                ? "bg-brand-orange/15 border-brand-orange/25 rounded-br-xs"
                : "bg-card/80 dark:bg-surface-container-high/80 border-outline-variant/35 rounded-bl-xs"
            }`}
          />
        </div>
        <div
          className={`h-2.5 w-12 rounded-full bg-outline-variant/25 mt-1.5 ${
            row.isMe ? "mr-1" : "ml-9"
          }`}
        />
      </div>
    ))}
  </div>
);

const CONTACT_SKELETON_ROWS = [
  { id: "csk-1", nameWidth: "w-32", roleWidth: "w-36", previewWidth: "w-44", hasBadge: true, delay: "0ms" },
  { id: "csk-2", nameWidth: "w-28", roleWidth: "w-32", previewWidth: "w-40", hasBadge: false, delay: "100ms" },
  { id: "csk-3", nameWidth: "w-36", roleWidth: "w-28", previewWidth: "w-48", hasBadge: true, delay: "200ms" },
  { id: "csk-4", nameWidth: "w-24", roleWidth: "w-36", previewWidth: "w-36", hasBadge: false, delay: "300ms" },
  { id: "csk-5", nameWidth: "w-32", roleWidth: "w-30", previewWidth: "w-44", hasBadge: false, delay: "400ms" },
];

const ContactsListLoader = () => (
  <div
    role="status"
    aria-label="Loading contacts"
    className="divide-y divide-outline-variant/25 select-none"
  >
    {CONTACT_SKELETON_ROWS.map((row) => (
      <div
        key={row.id}
        className="p-4 flex items-start gap-3.5 animate-pulse"
        style={{ animationDelay: row.delay }}
      >
        <div className="relative shrink-0 mt-0.5">
          <div className="w-11 h-11 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/35" />
          <div className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-outline-variant/40 border-2 border-panel dark:border-surface-container" />
        </div>

        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className={`h-3.5 ${row.nameWidth} rounded-full bg-outline-variant/35`} />
            <div className="h-2.5 w-10 rounded-full bg-outline-variant/25 shrink-0" />
          </div>

          <div className="flex items-center gap-2">
            <div className={`h-2.5 ${row.roleWidth} rounded-full bg-outline-variant/25`} />
            <div className="h-2.5 w-14 rounded-full bg-brand-cyan/20" />
          </div>

          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className={`h-3 ${row.previewWidth} rounded-full bg-outline-variant/25`} />
            {row.hasBadge && (
              <div className="h-4 w-5 rounded-full bg-brand-orange/25 shrink-0" />
            )}
          </div>
        </div>
      </div>
    ))}
  </div>
);

const mergeMessages = (existing, incoming) => {
  const byId = new Map();
  for (const msg of existing) {
    byId.set(String(msg.id), msg);
  }
  for (const msg of incoming) {
    byId.set(String(msg.id), msg);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const timeDiff =
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return String(a.id).localeCompare(String(b.id));
  });
};

const Chats = () => {
  const location = useLocation();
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

  const [conversations, setConversations] = useState([]);
  const [friends, setFriends] = useState([]);
  const [isLoadingDirectory, setIsLoadingDirectory] = useState(true);
  const [directoryError, setDirectoryError] = useState("");
  const [openingUserId, setOpeningUserId] = useState(null);

  const [selectedConversationId, setSelectedConversationId] = useState(null);
  const [messagesByConv, setMessagesByConv] = useState({});
  const [paginationByConv, setPaginationByConv] = useState({});
  const [loadingMessagesConvId, setLoadingMessagesConvId] = useState(null);
  const [loadingOlderConvId, setLoadingOlderConvId] = useState(null);

  const [typingUsersByConv, setTypingUsersByConv] = useState({});
  const [contactFilter, setContactFilter] = useState("all"); // "all" | "online" | "unread"
  const [searchQuery, setSearchQuery] = useState("");
  const [messageText, setMessageText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const messagesEndRef = useRef(null);
  const scrollContainerRef = useRef(null);
  const skipAutoScrollRef = useRef(false);
  const inputRef = useRef(null);
  const selectedConvRef = useRef(null);
  const conversationsRef = useRef([]);
  const markReadRef = useRef(markConversationRead);
  const refreshUnreadRef = useRef(refreshUnreadChatCount);
  const emitStopTypingRef = useRef(emitStopTyping);
  const typingStopTimerRef = useRef(null);
  const lastTypingEmitRef = useRef(0);
  const peerTypingClearRef = useRef({});
  const handledDeepLinkRef = useRef("");

  useEffect(() => {
    selectedConvRef.current = selectedConversationId;
    conversationsRef.current = conversations;
    markReadRef.current = markConversationRead;
    refreshUnreadRef.current = refreshUnreadChatCount;
    emitStopTypingRef.current = emitStopTyping;
  });

  const loadDirectory = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoadingDirectory(true);
    setDirectoryError("");
    try {
      const [convList, friendList] = await Promise.all([
        fetchConversations(),
        fetchFriends(),
      ]);
      setConversations(Array.isArray(convList) ? convList : []);
      setFriends(Array.isArray(friendList) ? friendList : []);
    } catch (err) {
      setDirectoryError(
        extractApiError(err, "Failed to load your conversations and contacts.")
      );
    } finally {
      setIsLoadingDirectory(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let active = true;
    Promise.all([fetchConversations(), fetchFriends()])
      .then(([convList, friendList]) => {
        if (!active) return;
        setDirectoryError("");
        setConversations(Array.isArray(convList) ? convList : []);
        setFriends(Array.isArray(friendList) ? friendList : []);
      })
      .catch((err) => {
        if (!active) return;
        setDirectoryError(
          extractApiError(err, "Failed to load your conversations and contacts.")
        );
      })
      .finally(() => {
        if (active) {
          setIsLoadingDirectory(false);
        }
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  const upsertConversation = useCallback((conv) => {
    if (!conv?.id) return;
    const convId = String(conv.id);
    setConversations((prev) => {
      const idx = prev.findIndex((c) => String(c.id) === convId);
      if (idx === -1) {
        return [conv, ...prev];
      }
      const next = [...prev];
      next[idx] = { ...prev[idx], ...conv };
      return next;
    });
  }, []);

  const handleOpenOrSelectUser = useCallback(
    async (userId) => {
      if (!userId) return;
      const targetUserId = String(userId);
      const existing = conversations.find(
        (c) => String(c.participant?.id) === targetUserId
      );
      if (existing) {
        setSelectedConversationId(String(existing.id));
        setTimeout(() => inputRef.current?.focus(), 80);
        return;
      }

      setOpeningUserId(targetUserId);
      try {
        const conv = await openConversation(targetUserId);
        upsertConversation(conv);
        setSelectedConversationId(String(conv.id));
        setTimeout(() => inputRef.current?.focus(), 80);
      } catch (err) {
        toast.error(
          extractApiError(err, "Unable to start conversation with this user.")
        );
      } finally {
        setOpeningUserId(null);
      }
    },
    [conversations, upsertConversation]
  );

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

  // Fetch initial paginated messages & join Socket.io room when a conversation is selected.
  useEffect(() => {
    if (!selectedConversationId) return undefined;

    const convId = String(selectedConversationId);
    let active = true;

    joinConversation(convId);

    const loadMessagesAndMarkRead = async () => {
      setLoadingMessagesConvId(convId);
      try {
        const page = await fetchConversationMessages(convId, { limit: 50 });
        if (!active) return;

        const fetchedMessages = Array.isArray(page?.results) ? page.results : [];
        skipAutoScrollRef.current = false;
        setMessagesByConv((prev) => ({
          ...prev,
          [convId]: mergeMessages(prev[convId] || [], fetchedMessages),
        }));
        setPaginationByConv((prev) => ({
          ...prev,
          [convId]: {
            hasMore: Boolean(page?.has_more),
            nextBefore: page?.next_before || null,
          },
        }));

        const unreadIncomingIds = fetchedMessages
          .filter((m) => String(m.sender_id) !== currentUserId && !m.is_read)
          .map((m) => String(m.id));

        const matchedConv = conversationsRef.current.find(
          (c) => String(c.id) === convId
        );
        if (unreadIncomingIds.length > 0 || (matchedConv?.unread_count || 0) > 0) {
          await markReadRef.current(
            convId,
            unreadIncomingIds.length > 0 ? unreadIncomingIds : undefined
          );
          if (!active) return;
          setConversations((prev) =>
            prev.map((c) =>
              String(c.id) === convId ? { ...c, unread_count: 0 } : c
            )
          );
          refreshUnreadRef.current();
        }
      } catch (err) {
        if (active) {
          toast.error(extractApiError(err, "Failed to load message history."));
        }
      } finally {
        if (active) {
          setLoadingMessagesConvId((curr) => (curr === convId ? null : curr));
        }
      }
    };

    loadMessagesAndMarkRead();

    return () => {
      active = false;
      emitStopTypingRef.current(convId);
      leaveConversation(convId);
    };
  }, [selectedConversationId, currentUserId, joinConversation, leaveConversation]);

  // Listen to real-time chat events from SocketContext.
  useEffect(() => {
    if (!socket) return undefined;

    const handleIncomingMessage = async (msg) => {
      if (!msg?.id || !msg?.conversation_id) return;
      const convId = String(msg.conversation_id);
      const isFromMe = String(msg.sender_id) === currentUserId;
      const isViewingThisConv = selectedConvRef.current === convId;

      skipAutoScrollRef.current = false;
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: mergeMessages(prev[convId] || [], [msg]),
      }));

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
        setConversations((prev) =>
          prev.map((c) => {
            if (String(c.id) !== convId) return c;
            const nextUnread = isFromMe || isViewingThisConv
              ? 0
              : (Number(c.unread_count) || 0) + 1;
            return {
              ...c,
              last_message: msg,
              last_message_at: msg.created_at,
              unread_count: nextUnread,
            };
          })
        );
      } else {
        try {
          const freshConvs = await fetchConversations();
          if (Array.isArray(freshConvs)) {
            setConversations(freshConvs);
          }
        } catch {
          // Non-fatal; directory syncs on next visit.
        }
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

      setMessagesByConv((prev) => {
        const list = prev[convId];
        if (!list) return prev;
        return {
          ...prev,
          [convId]: list.map((m) =>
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
  }, [socket, currentUserId, markConversationRead, refreshUnreadChatCount]);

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

  const currentMessages = selectedConversationId
    ? messagesByConv[selectedConversationId] || []
    : [];
  const currentPagination = selectedConversationId
    ? paginationByConv[selectedConversationId] || { hasMore: false, nextBefore: null }
    : { hasMore: false, nextBefore: null };
  const isPeerTyping = Boolean(
    selectedConversationId && typingUsersByConv[selectedConversationId]
  );

  // Scroll to bottom when switching chat or appending new messages (unless prepending older pages).
  useEffect(() => {
    if (!skipAutoScrollRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
    skipAutoScrollRef.current = false;
  }, [selectedConversationId, currentMessages.length, isPeerTyping]);

  // Escape closes active session cleanly.
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        if (showEmojiPicker) {
          setShowEmojiPicker(false);
        } else {
          setSelectedConversationId(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [showEmojiPicker]);

  // Clean up local typing timers on unmount.
  useEffect(() => {
    const activeTimers = peerTypingClearRef.current;
    return () => {
      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
      }
      for (const timer of Object.values(activeTimers)) {
        clearTimeout(timer);
      }
    };
  }, []);

  const handleSelectContact = (contact) => {
    setShowEmojiPicker(false);
    if (contact.conversationId) {
      setSelectedConversationId(contact.conversationId);
      setTimeout(() => inputRef.current?.focus(), 80);
    } else {
      handleOpenOrSelectUser(contact.userId);
    }
  };

  const handleLoadOlderMessages = async () => {
    if (
      !selectedConversationId ||
      !currentPagination.hasMore ||
      !currentPagination.nextBefore ||
      loadingOlderConvId === selectedConversationId
    ) {
      return;
    }

    const container = scrollContainerRef.current;
    const prevScrollHeight = container?.scrollHeight || 0;
    setLoadingOlderConvId(selectedConversationId);

    try {
      const page = await fetchConversationMessages(selectedConversationId, {
        limit: 50,
        before: currentPagination.nextBefore,
      });
      const olderMsgs = Array.isArray(page?.results) ? page.results : [];
      skipAutoScrollRef.current = true;
      setMessagesByConv((prev) => ({
        ...prev,
        [selectedConversationId]: mergeMessages(
          prev[selectedConversationId] || [],
          olderMsgs
        ),
      }));
      setPaginationByConv((prev) => ({
        ...prev,
        [selectedConversationId]: {
          hasMore: Boolean(page?.has_more),
          nextBefore: page?.next_before || null,
        },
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
  };

  const handleMessageInputChange = (e) => {
    const val = e.target.value;
    setMessageText(val);

    if (!selectedConversationId) return;
    if (val.trim()) {
      const now = Date.now();
      if (now - lastTypingEmitRef.current > 1200) {
        emitTyping(selectedConversationId);
        lastTypingEmitRef.current = now;
      }
      if (typingStopTimerRef.current) {
        clearTimeout(typingStopTimerRef.current);
      }
      typingStopTimerRef.current = setTimeout(() => {
        emitStopTyping(selectedConversationId);
      }, 1800);
    } else {
      emitStopTyping(selectedConversationId);
    }
  };

  const handleInsertSnippet = () => {
    setMessageText((prev) => {
      const suffix = prev && !prev.endsWith(" ") ? " " : "";
      return `${prev}${suffix}\`code\``;
    });
    inputRef.current?.focus();
  };

  const handleInsertEmoji = (emoji) => {
    setMessageText((prev) => `${prev}${emoji}`);
    setShowEmojiPicker(false);
    inputRef.current?.focus();
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const trimmed = messageText.trim();
    if (!trimmed || !selectedConversationId || isSending) return;

    const convId = String(selectedConversationId);
    setIsSending(true);
    setShowEmojiPicker(false);

    if (typingStopTimerRef.current) {
      clearTimeout(typingStopTimerRef.current);
      typingStopTimerRef.current = null;
    }
    emitStopTyping(convId);

    try {
      const saved = await sendChatMessage(convId, trimmed);
      setMessageText("");
      if (saved?.id) {
        skipAutoScrollRef.current = false;
        setMessagesByConv((prev) => ({
          ...prev,
          [convId]: mergeMessages(prev[convId] || [], [saved]),
        }));
        setConversations((prev) =>
          prev.map((c) =>
            String(c.id) === convId
              ? {
                ...c,
                last_message: saved,
                last_message_at: saved.created_at,
                unread_count: 0,
              }
              : c
          )
        );
      }
      inputRef.current?.focus();
    } catch (err) {
      toast.error(extractApiError(err, "Unable to send message. Please try again."));
    } finally {
      setIsSending(false);
    }
  };

  const filteredContacts = contacts.filter((contact) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      contact.name.toLowerCase().includes(q) ||
      contact.role.toLowerCase().includes(q) ||
      contact.workspace.toLowerCase().includes(q) ||
      contact.handle.toLowerCase().includes(q);

    if (!matchesSearch) return false;
    if (contactFilter === "online") return contact.online;
    if (contactFilter === "unread") return contact.unread > 0;
    return true;
  });

  const onlineCount = contacts.filter((c) => c.online).length;
  const unreadTotal = contacts.reduce((sum, c) => sum + c.unread, 0);

  return (
    <>
      <Helmet>
        <title>WorkPilot | Chats</title>
      </Helmet>

      <div className="min-h-[calc(100vh-4.5rem)] surface-level-0 text-text-main flex selection:bg-brand-orange selection:text-white">
        <main className="flex-1 px-4 sm:px-8 py-4 max-w-[1440px] w-full mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[calc(100vh-6.5rem)] min-h-[580px]">
            {/* LEFT COLUMN: ACTIVE CHAT SESSION (8 COLS) */}
            <section className="lg:col-span-8 bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 flex flex-col overflow-hidden relative">
              {selectedContact ? (
                <>
                  {/* 1. Active Chat Header */}
                  <header className="px-5 py-3.5 bg-panel/90 dark:bg-surface-container-high/60 border-b border-outline-variant/40 flex items-center justify-between gap-4 shrink-0">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative shrink-0">
                        <ChatAvatar
                          src={selectedContact.avatar}
                          name={selectedContact.name}
                          sizeClass="w-11 h-11"
                        />
                        <span
                          title={selectedContact.online ? "Online" : "Offline"}
                          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-panel dark:border-surface-container ${selectedContact.online
                              ? "bg-brand-emerald"
                              : "bg-text-placeholder"
                            }`}
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-title-md font-bold text-text-main truncate">
                            {selectedContact.name}
                          </h2>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-medium ${selectedContact.workspaceVariant === "marketing"
                                ? "bg-brand-emerald/15 text-brand-emerald border border-brand-emerald/30"
                                : "bg-brand-cyan/15 text-brand-cyan border border-brand-cyan/30"
                              }`}
                          >
                            {selectedContact.workspace}
                          </span>
                          {selectedContact.handle && (
                            <span className="px-2 py-0.5 rounded bg-brand-orange/15 text-brand-orange border border-brand-orange/30 text-[11px] font-mono font-semibold">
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
                        className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${isConnected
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
                        className="p-2.5 rounded-lg text-text-muted hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                      >
                        <FaTimes className="text-sm" />
                      </button>
                    </div>
                  </header>

                  {/* 2. Messages Stream */}
                  <div
                    ref={scrollContainerRef}
                    className="flex-1 overflow-y-auto p-5 space-y-4 bg-canvas/40 dark:bg-surface-container-lowest/40"
                  >
                    <div className="flex items-center justify-center my-1">
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-card/80 dark:bg-surface-container-low border border-outline-variant/30 text-[11px] font-mono text-text-muted">
                        <FaComments className="text-[10px] text-brand-cyan" />
                        <span>
                          DIRECT CHANNEL •{" "}
                          {selectedContact.workspace.toUpperCase()}
                        </span>
                      </div>
                    </div>

                    {currentPagination.hasMore && (
                      <div className="flex justify-center">
                        <SecondaryBtn
                          type="button"
                          onClick={handleLoadOlderMessages}
                          disabled={loadingOlderConvId === selectedConversationId}
                          text={
                            loadingOlderConvId === selectedConversationId
                              ? "Loading..."
                              : "Load earlier messages"
                          }
                          className="px-3.5 py-1.5 rounded-full text-xs font-mono"
                        />
                      </div>
                    )}

                    {loadingMessagesConvId === selectedConversationId &&
                      currentMessages.length === 0 ? (
                      <ChatSessionLoader />
                    ) : currentMessages.length === 0 ? (
                      <div className="py-16 text-center flex flex-col items-center gap-2">
                        <p className="text-title-md font-semibold text-text-main">
                          Start the conversation with {selectedContact.name}
                        </p>
                        <p className="text-body-sm text-text-muted max-w-[40vw]">
                          Messages are saved persistently and delivered in real
                          time when teammates are online.
                        </p>
                      </div>
                    ) : (
                      currentMessages.map((msg) => {
                        const isMe = String(msg.sender_id) === currentUserId;
                        return (
                          <div
                            key={msg.id}
                            className={`flex flex-col ${isMe ? "items-end" : "items-start"
                              }`}
                          >
                            <div className="flex items-end gap-2.5 max-w-[82%] sm:max-w-[70%]">
                              {!isMe && (
                                <ChatAvatar
                                  src={
                                    msg.sender_avatar_url ||
                                    selectedContact.avatar
                                  }
                                  name={selectedContact.name}
                                  sizeClass="w-7 h-7"
                                />
                              )}

                              <div
                                className={`px-4 py-3 rounded-2xl text-body-md leading-relaxed shadow-xs whitespace-pre-wrap break-words ${isMe
                                    ? "bg-gradient-to-r from-brand-orange-light to-brand-orange-dark text-white rounded-br-xs shadow-orange-glow"
                                    : "bg-card dark:bg-surface-container-high text-text-main border border-outline-variant/40 rounded-bl-xs"
                                  }`}
                              >
                                <p>{msg.content}</p>
                              </div>
                            </div>

                            <div
                              className={`flex items-center gap-1.5 mt-1 text-[11px] font-mono text-text-muted ${isMe ? "pr-1" : "pl-9"
                                }`}
                            >
                              <span>{formatMessageTime(msg.created_at)}</span>
                              {isMe &&
                                (msg.is_read ? (
                                  <FaCheckDouble
                                    title="Read"
                                    className="text-[10px] text-brand-cyan"
                                  />
                                ) : (
                                  <FaCheck
                                    title="Sent"
                                    className="text-[10px] text-text-placeholder"
                                  />
                                ))}
                            </div>
                          </div>
                        );
                      })
                    )}

                    {isPeerTyping && (
                      <div className="flex items-center gap-2 pl-9 text-xs font-mono text-text-muted">
                        <span className="inline-flex gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce" />
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce"
                            style={{ animationDelay: "120ms" }}
                          />
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-brand-orange animate-bounce"
                            style={{ animationDelay: "240ms" }}
                          />
                        </span>
                        <span>{selectedContact.name} is typing...</span>
                      </div>
                    )}

                    <div ref={messagesEndRef} />
                  </div>

                  {/* 3. Message Composer Footer */}
                  <form
                    onSubmit={handleSendMessage}
                    className="p-3.5 sm:p-4 bg-panel dark:bg-surface-container border-t border-outline-variant/40 flex items-center gap-2.5 shrink-0 relative"
                  >
                    {showEmojiPicker && (
                      <div className="absolute bottom-16 right-4 z-20 p-2 rounded-xl bg-panel dark:bg-surface-container-high border border-outline-variant/50 shadow-level-3 flex items-center gap-1.5">
                        {QUICK_EMOJIS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => handleInsertEmoji(emoji)}
                            className="w-8 h-8 rounded-lg hover:bg-card flex items-center justify-center text-base cursor-pointer transition-transform hover:scale-110"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={handleInsertSnippet}
                      aria-label="Insert inline code"
                      title="Insert inline code"
                      className="p-2.5 rounded-lg text-text-muted hover:text-brand-cyan hover:bg-card transition-colors cursor-pointer shrink-0 hidden sm:inline-flex"
                    >
                      <FaCode className="text-sm" />
                    </button>

                    <div className="relative flex-1 flex items-center">
                      <input
                        ref={inputRef}
                        type="text"
                        name="messageText"
                        value={messageText}
                        onChange={handleMessageInputChange}
                        maxLength={4000}
                        placeholder={`Message ${selectedContact.name}...`}
                        className="input-kinetic pr-10 bg-surface-container-lowest"
                      />
                      <button
                        type="button"
                        onClick={() => setShowEmojiPicker((prev) => !prev)}
                        aria-label="Add emoji"
                        title="Insert emoji"
                        className="absolute right-3 text-text-muted hover:text-brand-orange transition-colors cursor-pointer"
                      >
                        <FaSmile className="text-base" />
                      </button>
                    </div>

                    <PrimaryBtn
                      type="submit"
                      disabled={!messageText.trim() || isSending}
                      text={isSending ? "Sending" : "Send"}
                      icon={
                        isSending ? (
                          <FaSpinner className="animate-spin text-xs" />
                        ) : (
                          <FaPaperPlane className="text-xs" />
                        )
                      }
                      position="right"
                      className="px-4 py-2.5 rounded-lg text-label-md shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                  </form>
                </>
              ) : (
                /* EMPTY STATE: NO CONTACT SELECTED */
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center relative overflow-hidden select-none">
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
                      className={`w-2 h-2 rounded-full ${isConnected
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
                  <p className="text-body-md text-text-muted mt-2 leading-relaxed max-w-[40vw]">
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
            <aside className="lg:col-span-4 bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 flex flex-col overflow-hidden">
              {/* Directory Header */}
              <div className="p-5 border-b border-outline-variant/40 flex flex-col gap-4 shrink-0">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-headline-sm text-text-main font-bold tracking-tight">
                      Contacts
                    </h2>
                    <p className="text-body-sm text-text-muted">
                      Direct channels &amp; accepted connections
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-emerald/15 border border-brand-emerald/30 text-brand-emerald text-label-caps">
                    <FaCircle className="text-[7px]" />
                    <span>{onlineCount} Online</span>
                  </div>
                </div>

                {/* Search Input */}
                <div className="relative flex items-center">
                  <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search name, role, or workspace..."
                    className="input-kinetic pl-9 bg-surface-container-lowest h-9 text-body-sm"
                  />
                </div>

                {/* Filter Tabs */}
                <div className="grid grid-cols-3 gap-1.5 bg-card/70 dark:bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
                  {[
                    { id: "all", label: "All", count: contacts.length },
                    { id: "online", label: "Online", count: onlineCount },
                    { id: "unread", label: "Unread", count: unreadTotal },
                  ].map((tab) => {
                    const active = contactFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setContactFilter(tab.id)}
                        className={`py-1.5 px-2 rounded-lg text-label-md font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${active
                            ? "bg-panel dark:bg-surface-container-high text-brand-orange font-semibold shadow-xs"
                            : "text-text-muted hover:text-text-main"
                          }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${active
                              ? "bg-brand-orange/20 text-brand-orange"
                              : "bg-surface-container-highest/60 text-text-muted"
                            }`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Contacts List */}
              <div className="flex-1 overflow-y-auto divide-y divide-outline-variant/25 no-scrollbar">
                {isLoadingDirectory ? (
                  <ContactsListLoader />
                ) : directoryError ? (
                  <div className="p-8 text-center flex flex-col items-center gap-3">
                    <p className="text-title-md text-text-main font-semibold">
                      Could not load contacts
                    </p>
                    <p className="text-body-sm text-text-muted">
                      {directoryError}
                    </p>
                    <SecondaryBtn
                      type="button"
                      onClick={loadDirectory}
                      text="Retry"
                      className="px-4 py-1.5 rounded-lg text-xs"
                    />
                  </div>
                ) : filteredContacts.length > 0 ? (
                  filteredContacts.map((contact) => {
                    const isSelected =
                      Boolean(selectedConversationId) &&
                      contact.conversationId === selectedConversationId;
                    const lastMsg = contact.lastMessage;
                    const isOpening = openingUserId === contact.userId;
                    const isTypingHere = Boolean(
                      contact.conversationId &&
                      typingUsersByConv[contact.conversationId]
                    );

                    return (
                      <button
                        key={contact.key}
                        type="button"
                        disabled={isOpening}
                        onClick={() => handleSelectContact(contact)}
                        className={`w-full p-4 flex items-start gap-3.5 text-left transition-all cursor-pointer disabled:opacity-60 ${isSelected
                            ? "bg-brand-orange/10 dark:bg-brand-orange/15 priority-bar-left"
                            : "hover:bg-row-hover"
                          }`}
                      >
                        {/* Avatar + Live Socket Online Indicator */}
                        <div className="relative shrink-0 mt-0.5">
                          <ChatAvatar
                            src={contact.avatar}
                            name={contact.name}
                            sizeClass="w-11 h-11"
                          />
                          <span
                            title={contact.online ? "Online" : "Offline"}
                            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-panel dark:border-surface-container ${contact.online
                                ? "bg-brand-emerald"
                                : "bg-text-placeholder"
                              }`}
                          />
                        </div>

                        {/* Contact Details & Last Message Preview */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <h3
                              className={`text-title-md truncate ${isSelected
                                  ? "text-brand-orange font-bold"
                                  : "text-text-main font-semibold"
                                }`}
                            >
                              {contact.name}
                            </h3>
                            {isOpening ? (
                              <FaSpinner className="animate-spin text-xs text-brand-orange shrink-0" />
                            ) : (
                              lastMsg?.created_at && (
                                <span className="text-[11px] font-mono text-text-muted shrink-0">
                                  {formatMessageTime(lastMsg.created_at)}
                                </span>
                              )
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 mt-0.5">
                            <span className="text-body-sm text-text-muted truncate">
                              {contact.role}
                            </span>
                            <span className="text-text-placeholder">•</span>
                            <span className="text-[11px] font-mono text-brand-cyan font-medium shrink-0 truncate max-w-[120px]">
                              {contact.workspace}
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 mt-1.5">
                            <p className="text-body-sm text-text-muted truncate">
                              {isTypingHere ? (
                                <span className="text-brand-orange font-medium italic">
                                  Typing...
                                </span>
                              ) : lastMsg ? (
                                <>
                                  {String(lastMsg.sender_id) === currentUserId && (
                                    <span className="text-text-main font-medium">
                                      You:{" "}
                                    </span>
                                  )}
                                  {lastMsg.content}
                                </>
                              ) : (
                                <span className="italic text-text-placeholder">
                                  No messages yet
                                </span>
                              )}
                            </p>

                            {contact.unread > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-brand-orange text-white text-[10px] font-mono font-bold shrink-0 shadow-orange-glow">
                                {contact.unread}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="p-8 text-center flex flex-col items-center gap-2">
                    <p className="text-title-md text-text-main font-semibold">
                      {contacts.length === 0
                        ? "No contacts yet"
                        : "No matches found"}
                    </p>
                    <p className="text-body-sm text-text-muted">
                      {contacts.length === 0
                        ? "Add friends or join a workspace to start chatting."
                        : "Try clearing your search or switching filter tabs."}
                    </p>
                  </div>
                )}
              </div>
            </aside>
          </div>
        </main>
      </div>
    </>
  );
};

export default Chats;