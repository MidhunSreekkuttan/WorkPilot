import { memo, useState } from "react";

const ChatAvatar = memo(({ src, name, sizeClass = "w-11 h-11" }) => {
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
        className={`${sizeClass} rounded-full object-cover ring-2 ring-surface-container-highest shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full ring-2 ring-surface-container-highest bg-brand-orange/15 text-brand-orange border border-brand-orange/30 font-mono font-bold text-xs flex items-center justify-center shrink-0`}
    >
      {initials || "U"}
    </div>
  );
});

ChatAvatar.displayName = "ChatAvatar";

export default ChatAvatar;