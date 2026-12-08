import { evictAuthorizedPreview } from "./projectDiscussionApi";

export const doesNotificationMatchFeedKey = (notification, queryKey) => {
  if (!notification) return false;
  const filter =
    Array.isArray(queryKey) && queryKey[1] && typeof queryKey[1] === "object"
      ? queryKey[1]
      : {};

  const workspaceFilter = filter.workspaceId || "all";
  if (workspaceFilter !== "all") {
    if (String(notification.workspace_id || "") !== String(workspaceFilter)) {
      return false;
    }
  }

  const isReadFilter = filter.isRead;
  if (isReadFilter === false || isReadFilter === "false") {
    if (notification.is_read) return false;
  } else if (isReadFilter === true || isReadFilter === "true") {
    if (!notification.is_read) return false;
  }

  const categoryFilter = filter.category || "all";
  if (categoryFilter !== "all" && notification.category !== categoryFilter) {
    return false;
  }

  return true;
};

export const applyIncomingNotificationToCache = (queryClient, payload) => {
  const notification =
    payload?.notification || (payload?.id ? payload : null);
  if (!notification?.id) return { inserted: false };
 
  const targetId = String(notification.id);
  const serverUnreadCount =
    typeof payload?.unread_count === "number" ? payload.unread_count : null;
  const notifWorkspaceId = notification.workspace_id
    ? String(notification.workspace_id)
    : null;

  let alreadyExisted = false;
  const feedQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["notifications-feed"] });

  for (const query of feedQueries) {
    const oldData = query.state?.data;
    if (!oldData || !Array.isArray(oldData.pages) || oldData.pages.length === 0) {
      continue;
    }

    const existsInPages = oldData.pages.some(
      (page) =>
        Array.isArray(page?.results) &&
        page.results.some((item) => String(item.id) === targetId)
    );
    if (existsInPages) {
      alreadyExisted = true;
    }

    const matches = doesNotificationMatchFeedKey(notification, query.queryKey);

    if (existsInPages) {
      const nextPages = oldData.pages.map((page) => ({
        ...page,
        results: Array.isArray(page.results)
          ? matches
            ? page.results.map((item) =>
                String(item.id) === targetId ? { ...item, ...notification } : item
              )
            : page.results.filter((item) => String(item.id) !== targetId)
          : [],
      }));
      queryClient.setQueryData(query.queryKey, {
        ...oldData,
        pages: nextPages,
      });
    } else if (matches) {
      const firstPage = oldData.pages[0] || {};
      const firstResults = Array.isArray(firstPage.results)
        ? firstPage.results
        : [];
      const nextPages = [
        {
          ...firstPage,
          count:
            typeof firstPage.count === "number"
              ? firstPage.count + 1
              : firstPage.count,
          results: [notification, ...firstResults],
        },
        ...oldData.pages.slice(1),
      ];
      queryClient.setQueryData(query.queryKey, {
        ...oldData,
        pages: nextPages,
      });
    }
  }

  const countQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["notifications-unread-count"] });

  for (const query of countQueries) {
    const scope = query.queryKey?.[1] || "all";
    const oldData = query.state?.data;

    if (scope === "all") {
      if (serverUnreadCount !== null) {
        queryClient.setQueryData(query.queryKey, {
          ...(oldData || {}),
          unread_count: serverUnreadCount,
        });
      } else if (!notification.is_read && !alreadyExisted && oldData) {
        queryClient.setQueryData(query.queryKey, {
          ...oldData,
          unread_count: (Number(oldData.unread_count) || 0) + 1,
        });
      }
    } else if (
      notifWorkspaceId &&
      String(scope) === notifWorkspaceId &&
      !notification.is_read &&
      !alreadyExisted &&
      oldData
    ) {
      queryClient.setQueryData(query.queryKey, {
        ...oldData,
        unread_count: (Number(oldData.unread_count) || 0) + 1,
      });
    }
  }

  return { inserted: !alreadyExisted, notification };
};

export const applyNotificationReadToCache = (queryClient, payload) => {
  const idSet = new Set();
  if (payload?.notification_id !== undefined && payload?.notification_id !== null) {
    idSet.add(String(payload.notification_id));
  }
  if (Array.isArray(payload?.notification_ids)) {
    for (const id of payload.notification_ids) {
      if (id !== undefined && id !== null) {
        idSet.add(String(id));
      }
    }
  }
  if (idSet.size === 0) return;

  const readAtIso = payload?.read_at || new Date().toISOString();
  const serverUnreadCount =
    typeof payload?.unread_count === "number" ? payload.unread_count : null;

  const newlyReadWorkspaces = new Map();

  const feedQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["notifications-feed"] });

  for (const query of feedQueries) {
    const oldData = query.state?.data;
    if (!oldData || !Array.isArray(oldData.pages)) continue;

    const filter =
      Array.isArray(query.queryKey) &&
      query.queryKey[1] &&
      typeof query.queryKey[1] === "object"
        ? query.queryKey[1]
        : {};
    const unreadOnlyFeed =
      filter.isRead === false || filter.isRead === "false";

    let touched = false;
    const nextPages = oldData.pages.map((page) => {
      const results = Array.isArray(page?.results) ? page.results : [];
      let pageRemovedCount = 0;

      const nextResults = [];
      for (const item of results) {
        if (!idSet.has(String(item.id))) {
          nextResults.push(item);
          continue;
        }

        const itemIdStr = String(item.id);
        if (!item.is_read && !newlyReadWorkspaces.has(itemIdStr)) {
          newlyReadWorkspaces.set(
            itemIdStr,
            item.workspace_id ? String(item.workspace_id) : null
          );
        }

        touched = true;
        if (unreadOnlyFeed) {
          pageRemovedCount += 1;
        } else {
          nextResults.push({
            ...item,
            is_read: true,
            read_at: item.read_at || readAtIso,
          });
        }
      }

      if (unreadOnlyFeed && pageRemovedCount > 0) {
        return {
          ...page,
          count:
            typeof page.count === "number"
              ? Math.max(0, page.count - pageRemovedCount)
              : page.count,
          results: nextResults,
        };
      }

      return {
        ...page,
        results: nextResults,
      };
    });

    if (touched) {
      queryClient.setQueryData(query.queryKey, {
        ...oldData,
        pages: nextPages,
      });
    }
  }

  const newlyReadCount = newlyReadWorkspaces.size;
  const newlyReadByWorkspace = new Map();
  for (const wsKey of newlyReadWorkspaces.values()) {
    if (wsKey) {
      newlyReadByWorkspace.set(wsKey, (newlyReadByWorkspace.get(wsKey) || 0) + 1);
    }
  }

  const payloadWorkspaceId = payload?.workspace_id
    ? String(payload.workspace_id)
    : null;

  const countQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["notifications-unread-count"] });

  for (const query of countQueries) {
    const scope = query.queryKey?.[1] || "all";
    const oldData = query.state?.data;

    if (scope === "all") {
      if (serverUnreadCount !== null) {
        queryClient.setQueryData(query.queryKey, {
          ...(oldData || {}),
          unread_count: serverUnreadCount,
        });
      } else if (newlyReadCount > 0 && oldData) {
        queryClient.setQueryData(query.queryKey, {
          ...oldData,
          unread_count: Math.max(
            0,
            (Number(oldData.unread_count) || 0) - newlyReadCount
          ),
        });
      }
    } else if (oldData && typeof oldData.unread_count === "number") {
      const scopeStr = String(scope);
      const decrement =
        newlyReadByWorkspace.get(scopeStr) ||
        (payloadWorkspaceId === scopeStr ? 1 : 0);
      if (decrement > 0) {
        queryClient.setQueryData(query.queryKey, {
          ...oldData,
          unread_count: Math.max(0, oldData.unread_count - decrement),
        });
      }
    }
  }
};

export const applyNotificationReadAllToCache = (queryClient, payload) => {
  const workspaceScope = payload?.workspace_id
    ? String(payload.workspace_id)
    : null;
  const readAtIso = payload?.read_at || new Date().toISOString();
  const serverUnreadCount =
    typeof payload?.unread_count === "number" ? payload.unread_count : null;
  const workspaceUnreadCount =
    typeof payload?.workspace_unread_count === "number"
      ? payload.workspace_unread_count
      : 0;

  const feedQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["notifications-feed"] });

  for (const query of feedQueries) {
    const oldData = query.state?.data;
    if (!oldData || !Array.isArray(oldData.pages)) continue;

    const filter =
      Array.isArray(query.queryKey) &&
      query.queryKey[1] &&
      typeof query.queryKey[1] === "object"
        ? query.queryKey[1]
        : {};
    const queryWs = filter.workspaceId || "all";
    const unreadOnlyFeed =
      filter.isRead === false || filter.isRead === "false";

    if (workspaceScope && queryWs !== "all" && String(queryWs) !== workspaceScope) {
      continue;
    }

    if (unreadOnlyFeed) {
      if (!workspaceScope || String(queryWs) === workspaceScope) {
        const firstPage = oldData.pages[0] || {};
        queryClient.setQueryData(query.queryKey, {
          ...oldData,
          pages: [
            {
              ...firstPage,
              count: 0,
              next: null,
              previous: null,
              results: [],
            },
          ],
          pageParams: oldData.pageParams?.slice(0, 1) || [1],
        });
      } else {
        let removedTotal = 0;
        const nextPages = oldData.pages.map((page) => {
          const results = Array.isArray(page?.results) ? page.results : [];
          const filtered = results.filter(
            (item) => String(item.workspace_id || "") !== workspaceScope
          );
          removedTotal += results.length - filtered.length;
          return {
            ...page,
            count:
              typeof page.count === "number"
                ? Math.max(0, page.count - (results.length - filtered.length))
                : page.count,
            results: filtered,
          };
        });
        if (removedTotal > 0) {
          queryClient.setQueryData(query.queryKey, {
            ...oldData,
            pages: nextPages,
          });
        }
      }
      continue;
    }

    const nextPages = oldData.pages.map((page) => ({
      ...page,
      results: Array.isArray(page?.results)
        ? page.results.map((item) => {
            if (
              workspaceScope &&
              String(item.workspace_id || "") !== workspaceScope
            ) {
              return item;
            }
            return {
              ...item,
              is_read: true,
              read_at: item.read_at || readAtIso,
            };
          })
        : [],
    }));
    queryClient.setQueryData(query.queryKey, {
      ...oldData,
      pages: nextPages,
    });
  }

  const countQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["notifications-unread-count"] });

  for (const query of countQueries) {
    const scope = query.queryKey?.[1] || "all";
    const oldData = query.state?.data;

    if (!workspaceScope) {
      queryClient.setQueryData(query.queryKey, {
        ...(oldData || {}),
        unread_count: 0,
      });
    } else if (scope === "all") {
      if (serverUnreadCount !== null) {
        queryClient.setQueryData(query.queryKey, {
          ...(oldData || {}),
          unread_count: serverUnreadCount,
        });
      }
    } else if (String(scope) === workspaceScope) {
      queryClient.setQueryData(query.queryKey, {
        ...(oldData || {}),
        unread_count: workspaceUnreadCount,
      });
    }
  }
};

export const applyNotificationDeletedToCache = (queryClient, payload) => {
  const targetId = payload?.notification_id;
  if (targetId === undefined || targetId === null) return;

  const targetIdStr = String(targetId);
  const serverUnreadCount =
    typeof payload?.unread_count === "number" ? payload.unread_count : null;
  let removedUnreadFromCache = false;
  let removedWorkspaceId = payload?.workspace_id
    ? String(payload.workspace_id)
    : null;

  const feedQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["notifications-feed"] });

  for (const query of feedQueries) {
    const oldData = query.state?.data;
    if (!oldData || !Array.isArray(oldData.pages)) continue;

    let removedInQuery = false;
    const nextPages = oldData.pages.map((page) => {
      const results = Array.isArray(page?.results) ? page.results : [];
      const matched = results.find((item) => String(item.id) === targetIdStr);
      if (!matched) return page;

      removedInQuery = true;
      if (!matched.is_read) {
        removedUnreadFromCache = true;
      }
      if (!removedWorkspaceId && matched.workspace_id) {
        removedWorkspaceId = String(matched.workspace_id);
      }

      return {
        ...page,
        count:
          typeof page.count === "number"
            ? Math.max(0, page.count - 1)
            : page.count,
        results: results.filter((item) => String(item.id) !== targetIdStr),
      };
    });

    if (removedInQuery) {
      queryClient.setQueryData(query.queryKey, {
        ...oldData,
        pages: nextPages,
      });
    }
  }

  const countQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["notifications-unread-count"] });

  for (const query of countQueries) {
    const scope = query.queryKey?.[1] || "all";
    const oldData = query.state?.data;

    if (scope === "all") {
      if (serverUnreadCount !== null) {
        queryClient.setQueryData(query.queryKey, {
          ...(oldData || {}),
          unread_count: serverUnreadCount,
        });
      } else if (
        (payload?.was_unread || removedUnreadFromCache) &&
        oldData &&
        typeof oldData.unread_count === "number"
      ) {
        queryClient.setQueryData(query.queryKey, {
          ...oldData,
          unread_count: Math.max(0, oldData.unread_count - 1),
        });
      }
    } else if (
      removedWorkspaceId &&
      String(scope) === removedWorkspaceId &&
      (payload?.was_unread || removedUnreadFromCache) &&
      oldData &&
      typeof oldData.unread_count === "number"
    ) {
      queryClient.setQueryData(query.queryKey, {
        ...oldData,
        unread_count: Math.max(0, oldData.unread_count - 1),
      });
    }
  }
};

const matchesFriendSearch = (person, rawSearch) => {
  const cleaned = String(rawSearch || "").trim().toLowerCase();
  if (!cleaned) return true;
  const haystacks = [
    person?.first_name,
    person?.last_name,
    person?.full_name,
    person?.email,
    person?.username,
    person?.job_title,
  ]
    .filter(Boolean)
    .map((val) => String(val).toLowerCase());

  return haystacks.some((val) => val.includes(cleaned));
};

const updateDiscoverStatusInCache = (
  queryClient,
  { personId = null, matchRequestId = null, status, requestId = null }
) => {
  const discoverQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["friends-discover"] });

  for (const query of discoverQueries) {
    const oldList = query.state?.data;
    if (!Array.isArray(oldList)) continue;

    let changed = false;
    const nextList = oldList.map((person) => {
      const idMatches = personId && String(person.id) === String(personId);
      const reqMatches =
        matchRequestId &&
        person.request_id &&
        String(person.request_id) === String(matchRequestId);
      if (!idMatches && !reqMatches) return person;
      changed = true;
      return {
        ...person,
        relationship_status: status,
        request_id: requestId,
      };
    });

    if (changed) {
      queryClient.setQueryData(query.queryKey, nextList);
    }
  }
};

export const removePersonFromDiscoverCache = (
  queryClient,
  { personId = null, matchRequestId = null }
) => {
  const discoverQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["friends-discover"] });

  for (const query of discoverQueries) {
    const oldList = query.state?.data;
    if (!Array.isArray(oldList)) continue;

    const nextList = oldList.filter((person) => {
      const idMatches = personId && String(person.id) === String(personId);
      const reqMatches =
        matchRequestId &&
        person.request_id &&
        String(person.request_id) === String(matchRequestId);
      return !idMatches && !reqMatches;
    });

    if (nextList.length !== oldList.length) {
      queryClient.setQueryData(query.queryKey, nextList);
    }
  }
};

export const upsertFriendInCache = (queryClient, friend) => {
  if (!friend?.id) return;
  const friendIdStr = String(friend.id);
  const friendQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["friends"] });

  for (const query of friendQueries) {
    const searchParam = query.queryKey?.[1] || "";
    const oldList = query.state?.data;
    if (!Array.isArray(oldList)) continue;
    if (!matchesFriendSearch(friend, searchParam)) continue;

    const exists = oldList.some((item) => String(item.id) === friendIdStr);
    const nextList = exists
      ? oldList.map((item) =>
          String(item.id) === friendIdStr ? { ...item, ...friend } : item
        )
      : [...oldList, friend];

    nextList.sort((a, b) =>
      String(a?.full_name || "").localeCompare(String(b?.full_name || ""))
    );
    queryClient.setQueryData(query.queryKey, nextList);
  }
};

export const applyFriendRequestReceivedToCache = (queryClient, request) => {
  if (!request?.id) return;
  const reqIdStr = String(request.id);

  queryClient.setQueryData(["friend-requests"], (oldData) => {
    const incoming = Array.isArray(oldData?.incoming) ? oldData.incoming : [];
    const outgoing = Array.isArray(oldData?.outgoing) ? oldData.outgoing : [];
    if (incoming.some((r) => String(r.id) === reqIdStr)) {
      return oldData || { incoming, outgoing };
    }
    return {
      ...(oldData || {}),
      incoming: [request, ...incoming],
      outgoing,
    };
  });

  if (request.sender?.id) {
    updateDiscoverStatusInCache(queryClient, {
      personId: request.sender.id,
      status: "incoming_pending",
      requestId: reqIdStr,
    });
  }
};

export const applyFriendRequestSentToCache = (queryClient, request) => {
  if (!request?.id) return;
  const reqIdStr = String(request.id);

  queryClient.setQueryData(["friend-requests"], (oldData) => {
    const incoming = Array.isArray(oldData?.incoming) ? oldData.incoming : [];
    const outgoing = Array.isArray(oldData?.outgoing) ? oldData.outgoing : [];
    if (outgoing.some((r) => String(r.id) === reqIdStr)) {
      return oldData || { incoming, outgoing };
    }
    return {
      ...(oldData || {}),
      incoming,
      outgoing: [request, ...outgoing],
    };
  });

  if (request.receiver?.id) {
    updateDiscoverStatusInCache(queryClient, {
      personId: request.receiver.id,
      status: "outgoing_pending",
      requestId: reqIdStr,
    });
  }
};

export const applyFriendRequestAcceptedToCache = (queryClient, payload) => {
  const reqIdStr = payload?.request_id ? String(payload.request_id) : null;
  const friend = payload?.friend || null;
  const friendIdStr = friend?.id ? String(friend.id) : null;

  queryClient.setQueryData(["friend-requests"], (oldData) => {
    if (!oldData) return oldData;
    const incoming = Array.isArray(oldData.incoming) ? oldData.incoming : [];
    const outgoing = Array.isArray(oldData.outgoing) ? oldData.outgoing : [];

    const keepRequest = (req) => {
      if (reqIdStr && String(req.id) === reqIdStr) return false;
      if (
        friendIdStr &&
        (String(req.sender?.id || "") === friendIdStr ||
          String(req.receiver?.id || "") === friendIdStr)
      ) {
        return false;
      }
      return true;
    };

    return {
      ...oldData,
      incoming: incoming.filter(keepRequest),
      outgoing: outgoing.filter(keepRequest),
    };
  });

  if (friend) {
    upsertFriendInCache(queryClient, friend);
  }

  removePersonFromDiscoverCache(queryClient, {
    personId: friendIdStr,
    matchRequestId: reqIdStr,
  });
};

export const applyFriendRequestClearedToCache = (queryClient, payload) => {
  const reqIdStr = payload?.request_id ? String(payload.request_id) : null;
  const senderIdStr = payload?.sender_id ? String(payload.sender_id) : null;
  const receiverIdStr = payload?.receiver_id
    ? String(payload.receiver_id)
    : null;

  queryClient.setQueryData(["friend-requests"], (oldData) => {
    if (!oldData) return oldData;
    const incoming = Array.isArray(oldData.incoming) ? oldData.incoming : [];
    const outgoing = Array.isArray(oldData.outgoing) ? oldData.outgoing : [];

    return {
      ...oldData,
      incoming: reqIdStr
        ? incoming.filter((req) => String(req.id) !== reqIdStr)
        : incoming,
      outgoing: reqIdStr
        ? outgoing.filter((req) => String(req.id) !== reqIdStr)
        : outgoing,
    };
  });

  if (senderIdStr) {
    updateDiscoverStatusInCache(queryClient, {
      personId: senderIdStr,
      matchRequestId: reqIdStr,
      status: "none",
      requestId: null,
    });
  }
  if (receiverIdStr) {
    updateDiscoverStatusInCache(queryClient, {
      personId: receiverIdStr,
      matchRequestId: reqIdStr,
      status: "none",
      requestId: null,
    });
  }
  if (!senderIdStr && !receiverIdStr && reqIdStr) {
    updateDiscoverStatusInCache(queryClient, {
      matchRequestId: reqIdStr,
      status: "none",
      requestId: null,
    });
  }
};

export const applyFriendRemovedToCache = (queryClient, payload) => {
  const friendIdStr = payload?.friend_id ? String(payload.friend_id) : null;
  const cancelledIds = new Set(
    Array.isArray(payload?.cancelled_request_ids)
      ? payload.cancelled_request_ids.map(String)
      : []
  );

  if (friendIdStr) {
    const friendQueries = queryClient
      .getQueryCache()
      .findAll({ queryKey: ["friends"] });
    for (const query of friendQueries) {
      const oldList = query.state?.data;
      if (!Array.isArray(oldList)) continue;
      const nextList = oldList.filter(
        (item) => String(item.id) !== friendIdStr
      );
      if (nextList.length !== oldList.length) {
        queryClient.setQueryData(query.queryKey, nextList);
      }
    }
  }

  queryClient.setQueryData(["friend-requests"], (oldData) => {
    if (!oldData) return oldData;
    const incoming = Array.isArray(oldData.incoming) ? oldData.incoming : [];
    const outgoing = Array.isArray(oldData.outgoing) ? oldData.outgoing : [];

    const keepRequest = (req) => {
      if (cancelledIds.has(String(req.id))) return false;
      if (
        friendIdStr &&
        (String(req.sender?.id || "") === friendIdStr ||
          String(req.receiver?.id || "") === friendIdStr)
      ) {
        return false;
      }
      return true;
    };

    return {
      ...oldData,
      incoming: incoming.filter(keepRequest),
      outgoing: outgoing.filter(keepRequest),
    };
  });

  if (friendIdStr) {
    updateDiscoverStatusInCache(queryClient, {
      personId: friendIdStr,
      status: "none",
      requestId: null,
    });
  }
};

export const upsertWorkspaceIntoCaches = (
  queryClient,
  workspace,
  roleOverride = null
) => {
  if (!workspace?.id) return;
  const wsId = String(workspace.id);
  const role = roleOverride || workspace.role || "member";

  const listEntry = {
    id: wsId,
    name: workspace.name || "Workspace",
    slug: workspace.slug || workspace.code || "",
    description: workspace.description ?? workspace.subtitle ?? "",
    avatar_color: workspace.avatar_color || "#ff6a00",
    role,
    member_count: Number(workspace.member_count) || 1,
    project_count:
      Number(workspace.project_count ?? workspace.projects_count) || 0,
    created_at: workspace.created_at || new Date().toISOString(),
  };

  const dashboardEntry = {
    id: wsId,
    code: workspace.code || workspace.slug || "",
    name: workspace.name || "Workspace",
    subtitle: workspace.subtitle ?? workspace.description ?? "",
    avatar_color: workspace.avatar_color || "#ff6a00",
    role,
    is_pinned: Boolean(workspace.is_pinned),
    member_count: Number(workspace.member_count) || 1,
    projects_count:
      Number(workspace.projects_count ?? workspace.project_count) || 0,
    total_tasks_count: Number(workspace.total_tasks_count) || 0,
    completed_tasks_count: Number(workspace.completed_tasks_count) || 0,
    active_tasks_count: Number(workspace.active_tasks_count) || 0,
    progress: Number(workspace.progress) || 0,
    last_active: workspace.last_active || null,
    members: Array.isArray(workspace.members) ? workspace.members : [],
    member_user_ids: Array.isArray(workspace.member_user_ids)
      ? workspace.member_user_ids.map(String)
      : [],
    extra_members: Number(workspace.extra_members) || 0,
  };

  queryClient.setQueryData(["workspace"], (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    const exists = oldResponse.data.some((ws) => String(ws.id) === wsId);
    return {
      ...oldResponse,
      data: exists
        ? oldResponse.data.map((ws) =>
            String(ws.id) === wsId ? { ...ws, ...listEntry } : ws
          )
        : [listEntry, ...oldResponse.data],
    };
  });

  queryClient.setQueryData(["workspace-dashboard"], (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    const exists = oldResponse.data.some((ws) => String(ws.id) === wsId);
    return {
      ...oldResponse,
      data: exists
        ? oldResponse.data.map((ws) =>
            String(ws.id) === wsId ? { ...ws, ...dashboardEntry } : ws
          )
        : [dashboardEntry, ...oldResponse.data],
    };
  });

  const dashboardQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["dashboard"] });

  for (const query of dashboardQueries) {
    const oldData = query.state?.data;
    if (!oldData || !Array.isArray(oldData.workspaces)) continue;

    const exists = oldData.workspaces.some((ws) => String(ws.id) === wsId);
    const nextWorkspaces = exists
      ? oldData.workspaces.map((ws) =>
          String(ws.id) === wsId ? { ...ws, ...dashboardEntry } : ws
        )
      : [dashboardEntry, ...oldData.workspaces];

    const nextStats =
      oldData.stats && !exists
        ? {
            ...oldData.stats,
            total_workspaces: nextWorkspaces.length,
          }
        : oldData.stats;

    queryClient.setQueryData(query.queryKey, {
      ...oldData,
      workspaces: nextWorkspaces,
      stats: nextStats,
    });
  }
};

export const updateFriendWorkspaceMembershipInCache = (
  queryClient,
  { friendUserId, workspace, mode }
) => {
  if (!friendUserId || !workspace?.id) return;
  const targetUserIdStr = String(friendUserId);
  const wsIdStr = String(workspace.id);

  const friendQueries = queryClient
    .getQueryCache()
    .findAll({ queryKey: ["friends"] });

  for (const query of friendQueries) {
    const oldList = query.state?.data;
    if (!Array.isArray(oldList)) continue;

    let changed = false;
    const nextList = oldList.map((friend) => {
      if (String(friend.id) !== targetUserIdStr) return friend;
      changed = true;

      const currentPending = Array.isArray(friend.pending_workspace_invite_ids)
        ? friend.pending_workspace_invite_ids.map(String)
        : [];
      const currentShared = Array.isArray(friend.shared_workspaces)
        ? friend.shared_workspaces
        : [];

      if (mode === "invite_pending") {
        if (currentPending.includes(wsIdStr)) return friend;
        return {
          ...friend,
          pending_workspace_invite_ids: [...currentPending, wsIdStr],
        };
      }

      if (mode === "invite_cleared") {
        const nextPending = currentPending.filter((id) => id !== wsIdStr);
        return {
          ...friend,
          pending_workspace_invite_ids: nextPending,
        };
      }

      if (mode === "joined") {
        const nextPending = currentPending.filter((id) => id !== wsIdStr);
        const alreadyShared = currentShared.some(
          (ws) => String(ws.id) === wsIdStr
        );
        const nextShared = alreadyShared
          ? currentShared
          : [
              ...currentShared,
              {
                id: wsIdStr,
                name: workspace.name || "Workspace",
                avatar_color: workspace.avatar_color || "#ff6a00",
              },
            ];
        return {
          ...friend,
          pending_workspace_invite_ids: nextPending,
          shared_workspaces: nextShared,
          shared_workspaces_count: nextShared.length,
        };
      }

      if (mode === "removed") {
        const nextShared = currentShared.filter(
          (ws) => String(ws.id) !== wsIdStr
        );
        return {
          ...friend,
          shared_workspaces: nextShared,
          shared_workspaces_count: nextShared.length,
        };
      }

      return friend;
    });

    if (changed) {
      queryClient.setQueryData(query.queryKey, nextList);
    }
  }
};

export const applyWorkspaceInvitationCreatedToCache = (queryClient, payload) => {
  const wsIdStr = payload?.workspace_id ? String(payload.workspace_id) : null;
  const revokedSet = new Set(
    Array.isArray(payload?.revoked_invitation_ids)
      ? payload.revoked_invitation_ids.map(String)
      : []
  );

  if (wsIdStr && payload?.invitation?.id) {
    const invIdStr = String(payload.invitation.id);
    queryClient.setQueryData(["workspace-invitations", wsIdStr], (oldResponse) => {
      if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
      const filtered = oldResponse.data.filter(
        (inv) =>
          !revokedSet.has(String(inv.id)) && String(inv.id) !== invIdStr
      );
      return {
        ...oldResponse,
        data: [payload.invitation, ...filtered],
      };
    });
  }

  if (payload?.my_invitation?.id) {
    const myInvIdStr = String(payload.my_invitation.id);
    queryClient.setQueryData(["my-workspace-invitations"], (oldList) => {
      const current = Array.isArray(oldList) ? oldList : [];
      const filtered = current.filter(
        (inv) =>
          !revokedSet.has(String(inv.id)) && String(inv.id) !== myInvIdStr
      );
      return [payload.my_invitation, ...filtered];
    });
  }

  if (wsIdStr && payload?.invited_user_id) {
    updateFriendWorkspaceMembershipInCache(queryClient, {
      friendUserId: payload.invited_user_id,
      workspace: { id: wsIdStr },
      mode: "invite_pending",
    });
  }
};

export const applyWorkspaceInvitationAcceptedToCache = (
  queryClient,
  payload,
  currentUserId = null
) => {
  const wsIdStr = payload?.workspace_id ? String(payload.workspace_id) : null;
  const invIdStr = payload?.invitation_id ? String(payload.invitation_id) : null;
  const invitedUserId = payload?.invited_user_id
    ? String(payload.invited_user_id)
    : payload?.member?.user_id
      ? String(payload.member.user_id)
      : null;
  const isAccepter = Boolean(
    currentUserId && invitedUserId && String(currentUserId) === invitedUserId
  );

  if (wsIdStr && invIdStr) {
    queryClient.setQueryData(["workspace-invitations", wsIdStr], (oldResponse) => {
      if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
      return {
        ...oldResponse,
        data: oldResponse.data.filter((inv) => String(inv.id) !== invIdStr),
      };
    });
  }

  if (invIdStr) {
    queryClient.setQueryData(["my-workspace-invitations"], (oldList) => {
      if (!Array.isArray(oldList)) return oldList;
      return oldList.filter((inv) => String(inv.id) !== invIdStr);
    });
  }

  if (wsIdStr && payload?.member?.user_id) {
    const memberUserIdStr = String(payload.member.user_id);
    queryClient.setQueryData(["workspace-members", wsIdStr], (oldResponse) => {
      if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
      const exists = oldResponse.data.some(
        (m) => String(m.user_id) === memberUserIdStr
      );
      return {
        ...oldResponse,
        data: exists
          ? oldResponse.data.map((m) =>
              String(m.user_id) === memberUserIdStr
                ? { ...m, ...payload.member }
                : m
            )
          : [...oldResponse.data, payload.member],
      };
    });

    queryClient.setQueryData(["workspace-overview", wsIdStr], (oldResponse) => {
      if (!oldResponse || !oldResponse.data) return oldResponse;
      const roster = Array.isArray(oldResponse.data.squad_roster)
        ? oldResponse.data.squad_roster
        : [];
      const alreadyInRoster = roster.some(
        (m) => String(m.user_id) === memberUserIdStr
      );
      if (alreadyInRoster) return oldResponse;

      const newRosterEntry = {
        id: String(payload.member.id),
        user_id: memberUserIdStr,
        name: payload.member.full_name || payload.member.email || "Member",
        roleLabel: payload.member.job_title || "Workspace Member",
        job_title: payload.member.job_title || "",
        workspace_role: payload.member.role || "member",
        avatar_url: payload.member.avatar_url || "",
        active_tasks_count: 0,
      };
      const prevCount = Number(oldResponse.data.workspace?.member_count) || roster.length;
      return {
        ...oldResponse,
        data: {
          ...oldResponse.data,
          workspace: oldResponse.data.workspace
            ? {
                ...oldResponse.data.workspace,
                member_count: prevCount + 1,
              }
            : oldResponse.data.workspace,
          squad_roster: [...roster, newRosterEntry],
        },
      };
    });
  }

  if (isAccepter && payload?.workspace?.id) {
    upsertWorkspaceIntoCaches(
      queryClient,
      payload.workspace,
      payload.workspace.role
    );
  }

  if (wsIdStr) {
    if (!isAccepter && invitedUserId) {
      updateFriendWorkspaceMembershipInCache(queryClient, {
        friendUserId: invitedUserId,
        workspace: payload?.workspace || { id: wsIdStr },
        mode: "joined",
      });
    } else if (isAccepter && payload?.invited_by_id) {
      updateFriendWorkspaceMembershipInCache(queryClient, {
        friendUserId: payload.invited_by_id,
        workspace: payload?.workspace || { id: wsIdStr },
        mode: "joined",
      });
    }
  }
};

export const applyWorkspaceInvitationRemovedToCache = (queryClient, payload) => {
  const wsIdStr = payload?.workspace_id ? String(payload.workspace_id) : null;
  const invIdStr = payload?.invitation_id ? String(payload.invitation_id) : null;

  if (wsIdStr && invIdStr) {
    queryClient.setQueryData(["workspace-invitations", wsIdStr], (oldResponse) => {
      if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
      return {
        ...oldResponse,
        data: oldResponse.data.filter((inv) => String(inv.id) !== invIdStr),
      };
    });
  }

  if (invIdStr) {
    queryClient.setQueryData(["my-workspace-invitations"], (oldList) => {
      if (!Array.isArray(oldList)) return oldList;
      return oldList.filter((inv) => String(inv.id) !== invIdStr);
    });
  }

  if (wsIdStr && payload?.invited_user_id) {
    updateFriendWorkspaceMembershipInCache(queryClient, {
      friendUserId: payload.invited_user_id,
      workspace: { id: wsIdStr },
      mode: "invite_cleared",
    });
  }
};

export const applyWorkspaceMemberRemovedToCache = (queryClient, payload) => {
  const wsIdStr = payload?.workspace_id ? String(payload.workspace_id) : null;
  const userIdStr = payload?.user_id ? String(payload.user_id) : null;
  if (!wsIdStr || !userIdStr) return;

  queryClient.setQueryData(["workspace-members", wsIdStr], (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    return {
      ...oldResponse,
      data: oldResponse.data.filter((m) => String(m.user_id) !== userIdStr),
    };
  });

  updateFriendWorkspaceMembershipInCache(queryClient, {
    friendUserId: userIdStr,
    workspace: { id: wsIdStr },
    mode: "removed",
  });
};

export const applyProjectMembershipChangedToCache = (
  queryClient,
  payload,
  currentUserId = null
) => {
  const wsIdStr = payload?.workspace_id ? String(payload.workspace_id) : null;
  const projectIdStr = payload?.project_id ? String(payload.project_id) : null;
  const targetUserIdStr = payload?.user_id ? String(payload.user_id) : null;
  const action = payload?.action;
  if (!wsIdStr || !projectIdStr) return;

  const affectsCurrentUser = Boolean(
    currentUserId && targetUserIdStr && String(currentUserId) === targetUserIdStr
  );

  if (affectsCurrentUser && (action === "added" || action === "removed")) {
    const nextAssigned = action === "added";

    queryClient.setQueryData(["workspace-projects", wsIdStr], (oldResponse) => {
      if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
      return {
        ...oldResponse,
        data: oldResponse.data.map((proj) => {
          if (String(proj.id) !== projectIdStr) return proj;
          const nextMembers =
            action === "removed" && Array.isArray(proj.members)
              ? proj.members.filter(
                  (m) =>
                    String(m.user_id || "") !== targetUserIdStr &&
                    String(m.membership_id || "") !==
                      String(payload?.membership_id || "")
                )
              : proj.members;
          return {
            ...proj,
            is_member: nextAssigned,
            can_access: nextAssigned,
            members: nextMembers,
          };
        }),
      };
    });

    queryClient.setQueryData(["workspace-overview", wsIdStr], (oldResponse) => {
      if (!oldResponse?.data || !Array.isArray(oldResponse.data.projects)) {
        return oldResponse;
      }
      const isManager = oldResponse.data.workspace?.role === "manager";
      return {
        ...oldResponse,
        data: {
          ...oldResponse.data,
          projects: oldResponse.data.projects.map((proj) => {
            if (String(proj.id) !== projectIdStr) return proj;
            return {
              ...proj,
              is_member: nextAssigned,
              can_access: isManager ? true : nextAssigned,
            };
          }),
        },
      };
    });

    if (action === "removed") {
      queryClient.setQueryData(
        ["project-details", wsIdStr, projectIdStr],
        (oldResponse) => {
          if (!oldResponse?.data) return oldResponse;
          return {
            ...oldResponse,
            data: {
              ...oldResponse.data,
              is_member: false,
              can_access: false,
            },
          };
        }
      );
      queryClient.removeQueries({
        queryKey: ["project-tasks", wsIdStr, projectIdStr],
      });
      queryClient.removeQueries({
        queryKey: ["project-discussion", wsIdStr, projectIdStr],
      });
      queryClient.removeQueries({
        queryKey: ["project-discussion-messages", wsIdStr, projectIdStr],
      });
      queryClient.removeQueries({
        queryKey: ["project-files", wsIdStr, projectIdStr],
      });
    }
  }

  if (action === "added" || action === "removed") {
    queryClient.invalidateQueries({
      queryKey: ["project-discussion", wsIdStr, projectIdStr],
    });
  }
};

const mergeProjectDiscussionMessagesList = (existing = [], incoming = []) => {
  const byId = new Map();
  for (const item of existing) {
    if (item?.id) byId.set(String(item.id), item);
  }
  for (const item of incoming) {
    if (item?.id) byId.set(String(item.id), item);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const timeDiff =
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
    if (timeDiff !== 0) return timeDiff;
    return String(a.id).localeCompare(String(b.id));
  });
};

const mergeProjectReadStatesList = (existing = [], incomingStates = [], singleState = null) => {
  const byUser = new Map();
  if (Array.isArray(existing)) {
    for (const st of existing) {
      if (st?.user_id) byUser.set(String(st.user_id), st);
    }
  }
  if (Array.isArray(incomingStates)) {
    for (const st of incomingStates) {
      if (st?.user_id) byUser.set(String(st.user_id), st);
    }
  }
  if (singleState?.user_id) {
    byUser.set(String(singleState.user_id), singleState);
  }
  return Array.from(byUser.values());
};

export const applyIncomingProjectMessageToCache = (
  queryClient,
  payload,
  currentUserId = null
) => {
  const wsIdStr = payload?.workspaceId ? String(payload.workspaceId) : null;
  const projectIdStr = payload?.projectId ? String(payload.projectId) : null;
  const message = payload?.message;
  if (!wsIdStr || !projectIdStr || !message?.id) return { inserted: false };

  const msgIdStr = String(message.id);
  const senderIdStr = message.sender_id ? String(message.sender_id) : null;
  const isFromCurrentUser = Boolean(
    currentUserId && senderIdStr && String(currentUserId) === senderIdStr
  );

  let alreadyExisted = false;
  const existingMessagesData = queryClient.getQueryData([
    "project-discussion-messages",
    wsIdStr,
    projectIdStr,
  ]);
  if (Array.isArray(existingMessagesData?.results)) {
    alreadyExisted = existingMessagesData.results.some(
      (item) => String(item.id) === msgIdStr
    );
  }

  const existingDiscussionData = queryClient.getQueryData([
    "project-discussion",
    wsIdStr,
    projectIdStr,
  ]);
  if (
    !alreadyExisted &&
    existingDiscussionData?.last_message?.id &&
    String(existingDiscussionData.last_message.id) === msgIdStr
  ) {
    alreadyExisted = true;
  }

  queryClient.setQueryData(
    ["project-discussion-messages", wsIdStr, projectIdStr],
    (oldData) => {
      if (!oldData) return oldData;
      const merged = mergeProjectDiscussionMessagesList(oldData.results || [], [message]);
      const nextReadStates = mergeProjectReadStatesList(
        oldData.read_states,
        payload.readStates,
        payload.readState
      );
      return {
        ...oldData,
        results: merged,
        read_states: nextReadStates,
        participant_ids: Array.isArray(payload.participantIds)
          ? payload.participantIds
          : oldData.participant_ids,
      };
    }
  );

  queryClient.setQueryData(
    ["project-discussion", wsIdStr, projectIdStr],
    (oldData) => {
      if (!oldData) return oldData;
      const nextReadStates = mergeProjectReadStatesList(
        oldData.read_states,
        payload.readStates,
        payload.readState
      );
      const prevUnread = Number(oldData.unread_count) || 0;
      const nextUnread = isFromCurrentUser
        ? 0
        : alreadyExisted
          ? prevUnread
          : prevUnread + 1;

      return {
        ...oldData,
        last_message: message,
        last_message_at: message.created_at || oldData.last_message_at,
        unread_count: nextUnread,
        read_states: nextReadStates,
        participant_ids: Array.isArray(payload.participantIds)
          ? payload.participantIds
          : oldData.participant_ids,
      };
    }
  );

  return { inserted: !alreadyExisted, message };
};

export const applyProjectReadStateToCache = (
  queryClient,
  payload,
  currentUserId = null
) => {
  const wsIdStr = payload?.workspaceId ? String(payload.workspaceId) : null;
  const projectIdStr = payload?.projectId ? String(payload.projectId) : null;
  if (!wsIdStr || !projectIdStr) return;

  const readerIdStr = payload?.readerId ? String(payload.readerId) : null;
  const isCurrentUser = Boolean(
    currentUserId && readerIdStr && String(currentUserId) === readerIdStr
  );

  queryClient.setQueryData(
    ["project-discussion", wsIdStr, projectIdStr],
    (oldData) => {
      if (!oldData) return oldData;
      const nextReadStates = mergeProjectReadStatesList(
        oldData.read_states,
        payload.readStates,
        payload.reader
      );
      return {
        ...oldData,
        read_states: nextReadStates,
        unread_count: isCurrentUser
          ? Number(payload.unreadCount ?? 0)
          : oldData.unread_count,
      };
    }
  );

  queryClient.setQueryData(
    ["project-discussion-messages", wsIdStr, projectIdStr],
    (oldData) => {
      if (!oldData) return oldData;
      const nextReadStates = mergeProjectReadStatesList(
        oldData.read_states,
        payload.readStates,
        payload.reader
      );
      return {
        ...oldData,
        read_states: nextReadStates,
        unread_count: isCurrentUser
          ? Number(payload.unreadCount ?? 0)
          : oldData.unread_count,
      };
    }
  );
};

const patchDeletedAttachmentInMessage = (msg, fileIdStr) => {
  if (!msg?.attachment || msg.attachment.id == null) return msg;
  if (String(msg.attachment.id) !== fileIdStr) return msg;
  return {
    ...msg,
    attachment: null,
    attachment_deleted: true,
    deleted_attachment_name:
      msg.deleted_attachment_name || msg.attachment.name || null,
  };
};

const filterItemFromListOrAxiosResponse = (oldValue, fileIdStr) => {
  if (Array.isArray(oldValue)) {
    const nextList = oldValue.filter((item) => String(item?.id) !== fileIdStr);
    return nextList.length === oldValue.length ? oldValue : nextList;
  }
  if (!oldValue || !Array.isArray(oldValue.data)) return oldValue;
  const nextData = oldValue.data.filter(
    (item) => String(item?.id) !== fileIdStr
  );
  if (nextData.length === oldValue.data.length) return oldValue;
  return {
    ...oldValue,
    data: nextData,
  };
};

const getFileRelatedQueryKeys = ({
  workspaceId,
  projectId = null,
  taskId = null,
} = {}) => {
  const wsIdStr = workspaceId ? String(workspaceId) : null;
  if (!wsIdStr) return [];

  const projectIdStr = projectId ? String(projectId) : null;
  const keys = [
    projectIdStr
      ? ["project-files", wsIdStr, projectIdStr]
      : ["project-files", wsIdStr],
    ["workspace-files", wsIdStr],
    projectIdStr
      ? ["project-discussion", wsIdStr, projectIdStr]
      : ["project-discussion", wsIdStr],
    projectIdStr
      ? ["project-discussion-messages", wsIdStr, projectIdStr]
      : ["project-discussion-messages", wsIdStr],
  ];

  if (taskId) {
    keys.push(
      projectIdStr
        ? ["task-attachments", wsIdStr, projectIdStr, String(taskId)]
        : ["task-attachments", wsIdStr]
    );
  }

  return keys;
};

export const snapshotFileRelatedCaches = (queryClient, scope) => {
  const keyPrefixes = getFileRelatedQueryKeys(scope);
  if (keyPrefixes.length === 0) return { entries: [] };

  const seen = new Set();
  const entries = [];
  for (const queryKey of keyPrefixes) {
    const matches = queryClient.getQueriesData({ queryKey });
    for (const [exactKey, data] of matches) {
      const serialized = JSON.stringify(exactKey);
      if (seen.has(serialized)) continue;
      seen.add(serialized);
      entries.push([exactKey, data]);
    }
  }

  return { entries };
};

export const restoreFileRelatedCaches = (queryClient, snapshot) => {
  if (!snapshot?.entries?.length) return;
  for (const [queryKey, previousData] of snapshot.entries) {
    queryClient.setQueryData(queryKey, previousData);
  }
};

export const applyWorkspaceFileDeletedToCache = (
  queryClient,
  {
    workspaceId,
    projectId = null,
    fileId,
    sourceType = null,
    taskId = null,
  } = {}
) => {
  const wsIdStr = workspaceId ? String(workspaceId) : null;
  const projectIdStr = projectId ? String(projectId) : null;
  const fileIdStr =
    fileId !== undefined && fileId !== null ? String(fileId) : null;
  if (!wsIdStr || !fileIdStr) return;

  const isTaskAttachment = sourceType === "task_attachment";

  // 1. Remove from Project Files lists and keep tab/breakdown counts exact
  queryClient.setQueriesData(
    {
      queryKey: projectIdStr
        ? ["project-files", wsIdStr, projectIdStr]
        : ["project-files", wsIdStr],
    },
    (oldData) => {
      if (!oldData || !Array.isArray(oldData.results)) return oldData;
      const nextResults = oldData.results.filter((item) => {
        if (String(item?.id) !== fileIdStr) return true;
        if (
          sourceType &&
          (item?.source_type || "task_attachment") !== sourceType
        ) {
          return true;
        }
        return false;
      });
      if (nextResults.length === oldData.results.length) return oldData;

      const nextProjectFilesCount = nextResults.filter(
        (item) => (item?.source_type || "task_attachment") === "project_file"
      ).length;
      const nextTaskAttachmentsCount =
        nextResults.length - nextProjectFilesCount;

      return {
        ...oldData,
        results: nextResults,
        count: nextResults.length,
        project_files_count: nextProjectFilesCount,
        task_attachments_count: nextTaskAttachmentsCount,
      };
    }
  );

  // 2. For WorkspaceFile deletions, remove from Workspace Files, Discussion snapshots, and blob cache
  if (!isTaskAttachment) {
    queryClient.setQueriesData(
      { queryKey: ["workspace-files", wsIdStr] },
      (oldResponse) => filterItemFromListOrAxiosResponse(oldResponse, fileIdStr)
    );

    queryClient.setQueriesData(
      {
        queryKey: projectIdStr
          ? ["project-discussion-messages", wsIdStr, projectIdStr]
          : ["project-discussion-messages", wsIdStr],
      },
      (oldData) => {
        if (!oldData || !Array.isArray(oldData.results)) return oldData;
        let changed = false;
        const nextResults = oldData.results.map((msg) => {
          const patched = patchDeletedAttachmentInMessage(msg, fileIdStr);
          if (patched !== msg) changed = true;
          return patched;
        });
        return changed ? { ...oldData, results: nextResults } : oldData;
      }
    );

    queryClient.setQueriesData(
      {
        queryKey: projectIdStr
          ? ["project-discussion", wsIdStr, projectIdStr]
          : ["project-discussion", wsIdStr],
      },
      (oldData) => {
        if (!oldData?.last_message) return oldData;
        const patchedLast = patchDeletedAttachmentInMessage(
          oldData.last_message,
          fileIdStr
        );
        if (patchedLast === oldData.last_message) return oldData;
        return {
          ...oldData,
          last_message: patchedLast,
        };
      }
    );

    evictAuthorizedPreview(`/workspaces/${wsIdStr}/files/${fileIdStr}/download/`);
  }

  // 3. For task attachment deletions, remove from Task Attachments list immediately
  if (taskId) {
    queryClient.setQueriesData(
      {
        queryKey: projectIdStr
          ? ["task-attachments", wsIdStr, projectIdStr, String(taskId)]
          : ["task-attachments", wsIdStr],
      },
      (oldResponse) => filterItemFromListOrAxiosResponse(oldResponse, fileIdStr)
    );
  }
};

export const createOptimisticFileDeleteHandlers = ({
  queryClient,
  resolveTarget,
  invalidate,
  onClose,
  onSuccessToast,
  onAlreadyRemovedToast,
  onErrorToast,
}) => {
  const triggerSyncIfLast = () => {
    if (queryClient.isMutating({ mutationKey: ["file-delete"] }) <= 1) {
      void invalidate?.();
    }
  };

  return {
    onMutate: async (variables) => {
      const target = resolveTarget(variables);
      const cancelKeys = getFileRelatedQueryKeys(target);
      await Promise.all(
        cancelKeys.map((queryKey) => queryClient.cancelQueries({ queryKey }))
      );
      const snapshot = snapshotFileRelatedCaches(queryClient, target);
      applyWorkspaceFileDeletedToCache(queryClient, target);
      return { snapshot };
    },
    onSuccess: (_data, variables) => {
      const target = resolveTarget(variables);
      applyWorkspaceFileDeletedToCache(queryClient, target);
      onClose?.();
      onSuccessToast?.();
      triggerSyncIfLast();
    },
    onError: (err, variables, context) => {
      if (err?.response?.status === 404) {
        const target = resolveTarget(variables);
        applyWorkspaceFileDeletedToCache(queryClient, target);
        onClose?.();
        onAlreadyRemovedToast?.();
        triggerSyncIfLast();
        return;
      }
      restoreFileRelatedCaches(queryClient, context?.snapshot);
      onErrorToast?.(err);
    },
  };
};

const TASK_STATUS_LABEL_MAP = {
  todo: "To Do",
  in_progress: "In Progress",
  in_review: "In Review",
  blocked: "Blocked",
  completed: "Completed",
};

const PROJECT_STATUS_LABEL_MAP = {
  active: "Active",
  draft: "Draft",
  on_hold: "On Hold",
  completed: "Completed",
  archived: "Archived",
};

export const snapshotQueryKeys = (queryClient, queryKeys = []) =>
  queryKeys.map((queryKey) => [queryKey, queryClient.getQueryData(queryKey)]);

export const restoreQuerySnapshot = (queryClient, snapshot = []) => {
  if (!Array.isArray(snapshot)) return;
  for (const [queryKey, previousData] of snapshot) {
    queryClient.setQueryData(queryKey, previousData);
  }
};

const patchTaskRowStatus = (taskRow, { nextStatus, nextStatusDisplay }) => {
  if (!taskRow) return taskRow;
  const resolvedDisplay =
    nextStatusDisplay || TASK_STATUS_LABEL_MAP[nextStatus] || taskRow.status_display;
  const isCompleted = nextStatus === "completed";
  return {
    ...taskRow,
    status: nextStatus,
    status_display: resolvedDisplay,
    completed: isCompleted,
    completed_at: isCompleted
      ? taskRow.completed_at || new Date().toISOString()
      : null,
  };
};

export const applyOptimisticTaskStatusInCaches = async (
  queryClient,
  {
    workspaceId,
    projectId,
    taskId,
    nextStatus,
    nextStatusDisplay = null,
    isManager = true,
  }
) => {
  const wsIdStr = workspaceId ? String(workspaceId) : null;
  const projIdStr = projectId ? String(projectId) : null;
  const taskIdStr = taskId ? String(taskId) : null;
  const effectiveStatus =
    !isManager && nextStatus === "completed" ? "in_review" : nextStatus;
  if (!wsIdStr || !taskIdStr || !effectiveStatus) return { snapshot: [] };

  const queryKeys = [
    ["my-tasks", wsIdStr],
    ["workspace-tasks", wsIdStr],
    ["workspace-overview", wsIdStr],
  ];
  if (projIdStr) {
    queryKeys.push(
      ["project-tasks", wsIdStr, projIdStr],
      ["project-details", wsIdStr, projIdStr]
    );
  }

  await Promise.all(
    queryKeys.map((queryKey) => queryClient.cancelQueries({ queryKey }))
  );

  const snapshot = snapshotQueryKeys(queryClient, queryKeys);
  const resolvedDisplay =
    nextStatusDisplay || TASK_STATUS_LABEL_MAP[effectiveStatus] || effectiveStatus;
  const nextCompleted = effectiveStatus === "completed";

  const updateListResponse = (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    let changed = false;
    const nextList = oldResponse.data.map((row) => {
      if (String(row?.id) !== taskIdStr) return row;
      changed = true;
      return patchTaskRowStatus(row, {
        nextStatus: effectiveStatus,
        nextStatusDisplay: resolvedDisplay,
      });
    });
    return changed ? { ...oldResponse, data: nextList } : oldResponse;
  };

  queryClient.setQueryData(["my-tasks", wsIdStr], updateListResponse);
  queryClient.setQueryData(["workspace-tasks", wsIdStr], updateListResponse);
  if (projIdStr) {
    queryClient.setQueryData(
      ["project-tasks", wsIdStr, projIdStr],
      updateListResponse
    );
  }

  let previousTaskStatus = null;
  queryClient.setQueryData(["workspace-overview", wsIdStr], (oldResponse) => {
    if (!oldResponse?.data) return oldResponse;
    const oldData = oldResponse.data;
    const oldTasks = Array.isArray(oldData.tasks) ? oldData.tasks : [];
    const targetTask = oldTasks.find((t) => String(t?.id) === taskIdStr);
    if (!targetTask) return oldResponse;

    previousTaskStatus = targetTask.status;
    const wasCompleted =
      Boolean(targetTask.completed) || targetTask.status === "completed";
    const delta = nextCompleted === wasCompleted ? 0 : nextCompleted ? 1 : -1;
    const oldKpis = oldData.kpis || {};
    const totalTasks = Number(oldKpis.total_tasks_count) || 0;
    const nextCompletedCount = Math.max(
      0,
      (Number(oldKpis.completed_tasks_count) || 0) + delta
    );
    const nextOpenCount = Math.max(0, totalTasks - nextCompletedCount);
    const nextRate =
      totalTasks > 0
        ? Math.round((nextCompletedCount / totalTasks) * 1000) / 10
        : 0;
    const myDelta = targetTask.is_mine ? -delta : 0;
    const myReviewDelta = targetTask.is_mine
      ? (effectiveStatus === "in_review" ? 1 : 0) -
        (previousTaskStatus === "in_review" ? 1 : 0)
      : 0;

    return {
      ...oldResponse,
      data: {
        ...oldData,
        tasks: oldTasks.map((t) =>
          String(t?.id) === taskIdStr
            ? patchTaskRowStatus(t, {
                nextStatus: effectiveStatus,
                nextStatusDisplay: resolvedDisplay,
              })
            : t
        ),
        projects: Array.isArray(oldData.projects)
          ? oldData.projects.map((p) => {
              if (String(p?.id) !== String(targetTask.project_id || projIdStr || "")) {
                return p;
              }
              const pTotal = Number(p.tasks_total) || 0;
              const pDone = Math.max(0, (Number(p.tasks_done) || 0) + delta);
              return {
                ...p,
                tasks_done: pDone,
                progress: pTotal > 0 ? Math.round((pDone / pTotal) * 100) : 0,
              };
            })
          : oldData.projects,
        kpis: {
          ...oldKpis,
          completed_tasks_count: nextCompletedCount,
          open_tasks_count: nextOpenCount,
          completion_rate: nextRate,
          my_pending_tasks: Math.max(
            0,
            (Number(oldKpis.my_pending_tasks) || 0) + myDelta
          ),
          my_in_review_tasks: Math.max(
            0,
            (Number(oldKpis.my_in_review_tasks) || 0) + myReviewDelta
          ),
        },
      },
    };
  });

  if (projIdStr) {
    const projectTasksEntry = snapshot.find(
      ([k]) => k[0] === "project-tasks"
    )?.[1];
    const priorFromProjectTasks = Array.isArray(projectTasksEntry?.data)
      ? projectTasksEntry.data.find((t) => String(t?.id) === taskIdStr)?.status
      : null;
    const prevStatusForProject = previousTaskStatus || priorFromProjectTasks;

    if (prevStatusForProject && prevStatusForProject !== effectiveStatus) {
      queryClient.setQueryData(
        ["project-details", wsIdStr, projIdStr],
        (oldResponse) => {
          if (!oldResponse?.data) return oldResponse;
          const oldProj = oldResponse.data;
          const wasCompleted = prevStatusForProject === "completed";
          const delta =
            nextCompleted === wasCompleted ? 0 : nextCompleted ? 1 : -1;
          const pTotal = Number(oldProj.tasks_total) || 0;
          const pDone = Math.max(0, (Number(oldProj.tasks_done) || 0) + delta);
          const prevBreakdown = oldProj.task_breakdown;
          const nextBreakdown = prevBreakdown
            ? {
                ...prevBreakdown,
                ...(prevStatusForProject in prevBreakdown
                  ? {
                      [prevStatusForProject]: Math.max(
                        0,
                        (Number(prevBreakdown[prevStatusForProject]) || 0) - 1
                      ),
                    }
                  : {}),
                ...(effectiveStatus in prevBreakdown
                  ? {
                      [effectiveStatus]:
                        (Number(prevBreakdown[effectiveStatus]) || 0) + 1,
                    }
                  : {}),
              }
            : prevBreakdown;

          return {
            ...oldResponse,
            data: {
              ...oldProj,
              tasks_done: pDone,
              progress: pTotal > 0 ? Math.round((pDone / pTotal) * 100) : 0,
              task_breakdown: nextBreakdown,
            },
          };
        }
      );
    }
  }

  return { snapshot };
};

export const syncServerTaskInCaches = (
  queryClient,
  { workspaceId, projectId, task }
) => {
  const wsIdStr = workspaceId ? String(workspaceId) : null;
  const projIdStr = projectId
    ? String(projectId)
    : task?.project
      ? String(task.project)
      : null;
  if (!wsIdStr || !task?.id) return;
  const taskIdStr = String(task.id);

  const mergeTaskList = (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    return {
      ...oldResponse,
      data: oldResponse.data.map((row) =>
        String(row?.id) === taskIdStr ? { ...row, ...task } : row
      ),
    };
  };

  queryClient.setQueryData(["my-tasks", wsIdStr], mergeTaskList);
  queryClient.setQueryData(["workspace-tasks", wsIdStr], mergeTaskList);
  if (projIdStr) {
    queryClient.setQueryData(
      ["project-tasks", wsIdStr, projIdStr],
      mergeTaskList
    );
  }

  queryClient.setQueryData(["workspace-overview", wsIdStr], (oldResponse) => {
    if (!oldResponse?.data || !Array.isArray(oldResponse.data.tasks)) {
      return oldResponse;
    }
    return {
      ...oldResponse,
      data: {
        ...oldResponse.data,
        tasks: oldResponse.data.tasks.map((row) =>
          String(row?.id) === taskIdStr
            ? patchTaskRowStatus(row, {
                nextStatus: task.status,
                nextStatusDisplay: task.status_display,
              })
            : row
        ),
      },
    };
  });
};

export const applyOptimisticProjectUpdateInCaches = async (
  queryClient,
  { workspaceId, projectId, updates = {} }
) => {
  const wsIdStr = workspaceId ? String(workspaceId) : null;
  const projIdStr = projectId ? String(projectId) : null;
  if (!wsIdStr || !projIdStr) return { snapshot: [] };

  const queryKeys = [
    ["project-details", wsIdStr, projIdStr],
    ["workspace-projects", wsIdStr],
    ["workspace-overview", wsIdStr],
  ];

  await Promise.all(
    queryKeys.map((queryKey) => queryClient.cancelQueries({ queryKey }))
  );

  const snapshot = snapshotQueryKeys(queryClient, queryKeys);
  const patchedFields = { ...updates };
  if (patchedFields.status && !patchedFields.status_display) {
    patchedFields.status_display =
      PROJECT_STATUS_LABEL_MAP[patchedFields.status] || patchedFields.status;
  }

  queryClient.setQueryData(
    ["project-details", wsIdStr, projIdStr],
    (oldResponse) => {
      if (!oldResponse?.data) return oldResponse;
      return {
        ...oldResponse,
        data: {
          ...oldResponse.data,
          ...patchedFields,
        },
      };
    }
  );

  queryClient.setQueryData(["workspace-projects", wsIdStr], (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    return {
      ...oldResponse,
      data: oldResponse.data.map((proj) =>
        String(proj?.id) === projIdStr ? { ...proj, ...patchedFields } : proj
      ),
    };
  });

  queryClient.setQueryData(["workspace-overview", wsIdStr], (oldResponse) => {
    if (!oldResponse?.data || !Array.isArray(oldResponse.data.projects)) {
      return oldResponse;
    }
    const oldData = oldResponse.data;
    const prevProj = oldData.projects.find((p) => String(p?.id) === projIdStr);
    const oldStatus = prevProj?.status;
    const newStatus = patchedFields.status || oldStatus;
    const oldKpis = oldData.kpis || {};
    const nextKpis = { ...oldKpis };

    if (oldStatus && newStatus && oldStatus !== newStatus) {
      const kpiKeyMap = {
        active: "projects_active",
        completed: "projects_completed",
        on_hold: "projects_on_hold",
        draft: "projects_draft",
      };
      const decKey = kpiKeyMap[oldStatus];
      const incKey = kpiKeyMap[newStatus];
      if (decKey && decKey in nextKpis) {
        nextKpis[decKey] = Math.max(0, (Number(nextKpis[decKey]) || 0) - 1);
      }
      if (incKey && incKey in nextKpis) {
        nextKpis[incKey] = (Number(nextKpis[incKey]) || 0) + 1;
      }
    }

    return {
      ...oldResponse,
      data: {
        ...oldData,
        projects: oldData.projects.map((proj) =>
          String(proj?.id) === projIdStr
            ? { ...proj, ...patchedFields }
            : proj
        ),
        kpis: nextKpis,
      },
    };
  });

  return { snapshot };
};

export const syncServerProjectInCaches = (
  queryClient,
  { workspaceId, project }
) => {
  const wsIdStr = workspaceId ? String(workspaceId) : null;
  const projIdStr = project?.id ? String(project.id) : null;
  if (!wsIdStr || !projIdStr) return;

  queryClient.setQueryData(
    ["project-details", wsIdStr, projIdStr],
    (oldResponse) => {
      if (!oldResponse?.data) return oldResponse;
      return {
        ...oldResponse,
        data: {
          ...oldResponse.data,
          ...project,
        },
      };
    }
  );

  queryClient.setQueryData(["workspace-projects", wsIdStr], (oldResponse) => {
    if (!oldResponse || !Array.isArray(oldResponse.data)) return oldResponse;
    return {
      ...oldResponse,
      data: oldResponse.data.map((proj) =>
        String(proj?.id) === projIdStr ? { ...proj, ...project } : proj
      ),
    };
  });

  queryClient.setQueryData(["workspace-overview", wsIdStr], (oldResponse) => {
    if (!oldResponse?.data || !Array.isArray(oldResponse.data.projects)) {
      return oldResponse;
    }
    return {
      ...oldResponse,
      data: {
        ...oldResponse.data,
        projects: oldResponse.data.projects.map((proj) =>
          String(proj?.id) === projIdStr ? { ...proj, ...project } : proj
        ),
      },
    };
  });
};
