import { memo } from "react";

const formatTypingText = (typingUsers) => {
  if (!Array.isArray(typingUsers) || typingUsers.length === 0) return "";
  const names = typingUsers.map(
    (user) => (user.full_name || "Teammate").split(" ")[0]
  );
  if (names.length === 1) return `${names[0]} is typing...`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing...`;
  return `${names[0]}, ${names[1]}, and ${names.length - 2} other${
    names.length - 2 > 1 ? "s" : ""
  } are typing...`;
};

const TypingIndicator = memo(({ typingUsers = [] }) => {
  if (!typingUsers.length) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2.5 px-4 py-1.5 text-xs font-mono text-text-muted"
    >
      <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-card dark:bg-surface-container-high border border-outline-variant/40">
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
      <span className="truncate">{formatTypingText(typingUsers)}</span>
    </div>
  );
});

TypingIndicator.displayName = "TypingIndicator";

export default TypingIndicator;
