export const QUICK_EMOJIS = ["👍", "🔥", "🚀", "✅", "👀", "🎉", "😊", "🙏"];

export const formatMessageTime = (isoValue) => {
  if (!isoValue) return "";
  const date = new Date(isoValue);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
};

export const mergeMessages = (existing, incoming) => {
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