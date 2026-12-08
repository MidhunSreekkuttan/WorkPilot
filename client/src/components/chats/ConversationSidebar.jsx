import { memo, useCallback, useMemo, useState } from "react";
import { FaCircle, FaSearch, FaSpinner } from "react-icons/fa";
import { SecondaryBtn } from "../../configs/UseBtn";
import ChatAvatar from "./ChatAvatar";
import { formatMessageTime } from "./chatUtils";
import { useSearchParams } from "react-router-dom";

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

const ContactRow = memo(
  ({ contact, isSelected, isOpening, isTypingHere, currentUserId, onSelect }) => {
    const lastMsg = contact.lastMessage;
    return (
      <button
        type="button"
        disabled={isOpening}
        onClick={() => onSelect(contact)}
        className={`w-full p-4 flex items-start gap-3.5 text-left transition-all cursor-pointer disabled:opacity-60 ${isSelected
          ? "bg-brand-orange/10 dark:bg-brand-orange/15 priority-bar-left"
          : "hover:bg-row-hover"
          }`}
      >
        <div className="relative shrink-0 mt-0.5">
          <ChatAvatar src={contact.avatar} name={contact.name} sizeClass="w-11 h-11" />
          <span
            title={contact.online ? "Online" : "Offline"}
            className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-panel dark:border-surface-container ${contact.online ? "bg-brand-emerald" : "bg-text-placeholder"
              }`}
          />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3
              className={`text-title-md truncate ${isSelected ? "text-brand-orange font-bold" : "text-text-main font-semibold"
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
            <span className="text-body-sm text-text-muted truncate">{contact.role}</span>
            <span className="text-text-placeholder">•</span>
            <span className="text-[11px] font-mono text-brand-cyan font-medium shrink-0 truncate max-w-[120px]">
              {contact.workspace}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 mt-1.5">
            <p className="text-body-sm text-text-muted truncate">
              {isTypingHere ? (
                <span className="text-brand-orange font-medium italic">Typing...</span>
              ) : lastMsg ? (
                <>
                  {String(lastMsg.sender_id) === currentUserId && (
                    <span className="text-text-main font-medium">You: </span>
                  )}
                  {lastMsg.content}
                </>
              ) : (
                <span className="italic text-text-placeholder">No messages yet</span>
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
  }
);

ContactRow.displayName = "ContactRow";

const ConversationSidebar = memo(
  ({
    contacts,
    onlineCount,
    unreadTotal,
    selectedConversationId,
    openingUserId,
    typingUsersByConv,
    currentUserId,
    isLoadingDirectory,
    directoryError,
    onRetryDirectory,
    onSelectContact,
    className = "flex",
  }) => {
    const [contactFilter, setContactFilter] = useState("all");
    const [searchQueryParams, setSearchQueryParams] = useSearchParams()
    const [searchQuery, setSearchQuery] = useState(() => searchQueryParams.get("search-contact") || "");

    const handleSearchQuery = useCallback((searchQuery) => {
      setSearchQuery(searchQuery?.trim())
      setSearchQueryParams((prev) => {
        if (searchQuery) {
          prev.set("search-contact", searchQuery)
        } else {
          prev.delete("search-contact")
        }
        return prev
      })
    }, [setSearchQueryParams])

    const filteredContacts = useMemo(() => {
      const q = searchQuery.trim().toLowerCase();
      return contacts.filter((contact) => {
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
    }, [contacts, searchQuery, contactFilter]);

    const filterTabs = useMemo(
      () => [
        { id: "all", label: "All", count: contacts.length },
        { id: "online", label: "Online", count: onlineCount },
        { id: "unread", label: "Unread", count: unreadTotal },
      ],
      [contacts.length, onlineCount, unreadTotal]
    );

    return (
      <aside className={`lg:col-span-4 min-w-0 w-full min-h-0 bg-panel dark:bg-surface-container rounded-2xl border border-outline-variant/40 shadow-level-2 flex-col overflow-hidden ${className}`}>
        <div className="p-4 sm:p-5 border-b border-outline-variant/40 flex flex-col gap-3 sm:gap-4 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h2 className="text-headline-sm text-text-main font-bold tracking-tight">
                Contacts
              </h2>
              <p className="text-body-sm text-text-muted">
                Direct channels &amp; accepted connections
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-brand-emerald/15 border border-brand-emerald/30 text-brand-emerald text-label-caps">
                <FaCircle className="text-[7px]" />
                <span>{onlineCount} Online</span>
              </div>
            </div>
          </div>

          <div className="relative flex items-center">
            <FaSearch className="absolute left-3.5 text-text-muted text-xs pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => handleSearchQuery(e.target.value)}
              placeholder="Search name, role, or workspace..."
              className="input-kinetic pl-9 bg-surface-container-lowest h-9 text-body-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-1.5 bg-card/70 dark:bg-surface-container-lowest p-1 rounded-xl border border-outline-variant/30">
            {filterTabs.map((tab) => {
              const active = contactFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setContactFilter(tab.id)}
                  className={`py-2 sm:py-1.5 px-2 min-h-[36px] rounded-lg text-xs sm:text-label-md font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${active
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

        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-outline-variant/25 custom-scrollbar">
          {isLoadingDirectory ? (
            <ContactsListLoader />
          ) : directoryError ? (
            <div className="p-8 text-center flex flex-col items-center gap-3">
              <p className="text-title-md text-text-main font-semibold">
                Could not load contacts
              </p>
              <p className="text-body-sm text-text-muted">{directoryError}</p>
              <SecondaryBtn
                type="button"
                onClick={onRetryDirectory}
                text="Retry"
                className="px-4 py-1.5 rounded-lg text-xs"
              />
            </div>
          ) : filteredContacts.length > 0 ? (
            filteredContacts.map((contact) => {
              const isSelected =
                Boolean(selectedConversationId) &&
                contact.conversationId === selectedConversationId;
              const isOpening = openingUserId === contact.userId;
              const isTypingHere = Boolean(
                contact.conversationId && typingUsersByConv[contact.conversationId]
              );

              return (
                <ContactRow
                  key={contact.key}
                  contact={contact}
                  isSelected={isSelected}
                  isOpening={isOpening}
                  isTypingHere={isTypingHere}
                  currentUserId={currentUserId}
                  onSelect={onSelectContact}
                />
              );
            })
          ) : (
            <div className="p-8 text-center flex flex-col items-center gap-2">
              <p className="text-title-md text-text-main font-semibold">
                {contacts.length === 0 ? "No contacts yet" : "No matches found"}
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
    );
  }
);

ConversationSidebar.displayName = "ConversationSidebar";

export default ConversationSidebar;