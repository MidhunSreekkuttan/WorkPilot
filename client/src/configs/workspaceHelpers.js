export const extractApiError = (error, fallback) => {
  const data = error?.response?.data;
  if (!data) return fallback;
  if (typeof data.detail === "string") return data.detail;
  if (typeof data.message === "string") return data.message;
  if (Array.isArray(data) && data[0]) return String(data[0]);
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    if (Array.isArray(val) && val[0]) return String(val[0]);
    if (typeof val === "string") return val;
  }
  return fallback;
};

export const getWorkspaceInvalidationKeys = (
  workspaceId = null,
  { includeNotifications = false, includeSocial = false } = {}
) => {
  const keys = [
    ["dashboard"],
    ["workspace"],
    ["workspace-dashboard"],
  ];

  if (workspaceId !== null && workspaceId !== undefined && workspaceId !== "") {
    const wId = String(workspaceId);
    keys.push(
      ["workspace-detail", wId],
      ["workspace-overview", wId],
      ["workspace-members", wId],
      ["workspace-projects", wId],
      ["workspace-tasks", wId],
      ["my-tasks", wId],
      ["workspace-files", wId],
      ["workspace-invitations", wId],
      ["project-details", wId],
      ["project-tasks", wId]
    );
  }

  if (includeSocial) {
    keys.push(["friends"], ["friends-discover"], ["chats"]);
  }

  if (includeNotifications) {
    keys.push(["notifications-unread-count"], ["notifications-feed"]);
  }

  return keys;
};

export const invalidateWorkspaceQueries = async (
  queryClient,
  workspaceId = null,
  options = {}
) => {
  const { refetchType = "active", ...keyOptions } = options;
  const keys = getWorkspaceInvalidationKeys(workspaceId, keyOptions);
  await Promise.all(
    keys.map((queryKey) =>
      queryClient.invalidateQueries({ queryKey, refetchType })
    )
  );
};

export const syncWorkspaceCaches = async (
  queryClient,
  workspace,
  role,
  { skipInvalidate = false } = {}
) => {
  const workspaceId = workspace?.id ? String(workspace.id) : null;

  if (workspaceId) {
    queryClient.setQueryData(["workspace"], (oldResponse) => {
      if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
      const nextEntry = {
        ...workspace,
        role: role || workspace.role || "member",
      };
      const exists = oldResponse.data.some(
        (ws) => String(ws.id) === workspaceId
      );
      return {
        ...oldResponse,
        data: exists
          ? oldResponse.data.map((ws) =>
              String(ws.id) === workspaceId ? { ...ws, ...nextEntry } : ws
            )
          : [nextEntry, ...oldResponse.data],
      };
    });
  }

  if (!skipInvalidate) {
    await invalidateWorkspaceQueries(queryClient, workspaceId, {
      includeNotifications: true,
      includeSocial: true,
    });
  }
};

export const removeWorkspaceFromCaches = async (
  queryClient,
  workspaceId,
  { skipInvalidate = false } = {}
) => {
  const targetId = String(workspaceId);

  const scopedPrefixes = [
    ["workspace-overview", targetId],
    ["workspace-detail", targetId],
    ["workspace-members", targetId],
    ["workspace-projects", targetId],
    ["workspace-tasks", targetId],
    ["my-tasks", targetId],
    ["workspace-files", targetId],
    ["workspace-invitations", targetId],
    ["project-details", targetId],
    ["project-tasks", targetId],
    ["task-comments", targetId],
    ["task-attachments", targetId],
  ];

  await Promise.all(
    scopedPrefixes.map((queryKey) => queryClient.cancelQueries({ queryKey }))
  );

  queryClient.setQueryData(["workspace"], (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    return {
      ...oldResponse,
      data: oldResponse.data.filter((ws) => String(ws.id) !== targetId),
    };
  });

  queryClient.setQueryData(["workspace-dashboard"], (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    return {
      ...oldResponse,
      data: oldResponse.data.filter((ws) => String(ws.id) !== targetId),
    };
  });

  queryClient.setQueriesData({ queryKey: ["dashboard"] }, (oldData) => {
    if (!oldData || typeof oldData !== "object") return oldData;
    const nextWorkspaces = Array.isArray(oldData.workspaces)
      ? oldData.workspaces.filter((ws) => String(ws.id) !== targetId)
      : oldData.workspaces;
    const nextActivities = Array.isArray(oldData.recent_activities)
      ? oldData.recent_activities.filter(
          (item) => String(item?.workspace_id || "") !== targetId
        )
      : oldData.recent_activities;
    const nextStats =
      oldData.stats && Array.isArray(nextWorkspaces)
        ? {
            ...oldData.stats,
            total_workspaces: nextWorkspaces.length,
          }
        : oldData.stats;
    return {
      ...oldData,
      workspaces: nextWorkspaces,
      recent_activities: nextActivities,
      stats: nextStats,
    };
  });

  scopedPrefixes.forEach((queryKey) => {
    queryClient.removeQueries({ queryKey, type: "inactive" });
  });
  setTimeout(() => {
    scopedPrefixes.forEach((queryKey) => {
      queryClient.removeQueries({ queryKey, type: "inactive" });
    });
  }, 50);

  if (!skipInvalidate) {
    await invalidateWorkspaceQueries(queryClient, null, {
      includeNotifications: true,
      includeSocial: true,
    });
  }
};

