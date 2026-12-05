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

  updateDiscoverStatusInCache(queryClient, {
    personId: friendIdStr,
    matchRequestId: reqIdStr,
    status: "friends",
    requestId: null,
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