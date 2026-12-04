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

export const syncWorkspaceCaches = async (queryClient, workspace, role) => {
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

  const invalidations = [
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    queryClient.invalidateQueries({ queryKey: ["workspace"] }),
    queryClient.invalidateQueries({ queryKey: ["workspace-dashboard"] }),
  ];

  if (workspaceId) {
    invalidations.push(
      queryClient.invalidateQueries({
        queryKey: ["workspace-overview", workspaceId],
      })
    );
  }

  await Promise.all(invalidations);
};

export const removeWorkspaceFromCaches = async (queryClient, workspaceId) => {
  const targetId = String(workspaceId);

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

  queryClient.removeQueries({
    queryKey: ["workspace-overview", targetId],
    exact: true,
  });

  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    queryClient.invalidateQueries({ queryKey: ["workspace"] }),
    queryClient.invalidateQueries({ queryKey: ["workspace-dashboard"] }),
  ]);
};

