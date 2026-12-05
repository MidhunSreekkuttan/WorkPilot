import { useCallback, useEffect, useState } from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMutateApi } from "./UseCallApi";
import {
  deleteNotification,
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "../configs/notificationApi";
import { useGlobalUserContext } from "../context/GlobalUserContext";
import { useSocket } from "../context/SocketContext";

const POLL_INTERVAL_MS = 35 * 1000;

export const useNotifications = ({
  workspaceId = null,
  filterTab = "all", // "all" | "unread"
  categoryFilter = "all", // "all" | "task" | "workspace" | "project"
  isOpen = false,
  enabled = true,
} = {}) => {
  const queryClient = useQueryClient();
  const { isAuthenticated } = useGlobalUserContext();
  const { isConnected, subscribe } = useSocket();

  const [isTabVisible, setIsTabVisible] = useState(() =>
    typeof document === "undefined"
      ? true
      : document.visibilityState !== "hidden"
  );

  const isReadParam = filterTab === "unread" ? false : undefined;
  const activeEnabled = Boolean(isAuthenticated && enabled);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;

    const handleVisibilityOrFocus = () => {
      const visible = document.visibilityState !== "hidden";
      setIsTabVisible(visible);
      if (visible && activeEnabled) {
        queryClient.invalidateQueries({
          queryKey: ["notifications-unread-count"],
        });
        if (isOpen) {
          queryClient.invalidateQueries({
            queryKey: ["notifications-feed"],
          });
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
    };
  }, [activeEnabled, isOpen, queryClient]);

  const unreadCountQuery = useQuery({
    queryKey: ["notifications-unread-count", workspaceId || "all"],
    queryFn: () => fetchUnreadCount({ workspaceId }),
    enabled: activeEnabled,
    refetchInterval:
      activeEnabled && isTabVisible && !isConnected ? POLL_INTERVAL_MS : false,
  });

  const feedQuery = useInfiniteQuery({
    queryKey: [
      "notifications-feed",
      {
        workspaceId: workspaceId || "all",
        isRead: isReadParam ?? "all",
        category: categoryFilter || "all",
      },
    ],
    initialPageParam: 1,
    queryFn: ({ pageParam = 1 }) =>
      fetchNotifications({
        page: pageParam,
        pageSize: 15,
        isRead: isReadParam,
        category: categoryFilter,
        workspaceId,
      }),
    getNextPageParam: (lastPage, allPages) => {
      if (!lastPage?.next) return undefined;
      return allPages.length + 1;
    },
    enabled: Boolean(activeEnabled && isOpen),
  });

  const refetchFeed = feedQuery.refetch;
  const hasFeedData = Boolean(feedQuery.data);
  const hasFeedError = Boolean(feedQuery.isError);

  useEffect(() => {
    if (!activeEnabled || !isOpen) return undefined;
    const unsubscribeNew = subscribe("notification:new", () => {
      if (hasFeedError || !hasFeedData) {
        void refetchFeed();
      }
    });
    return () => {
      unsubscribeNew();
    };
  }, [activeEnabled, isOpen, hasFeedData, hasFeedError, refetchFeed, subscribe]);

  const notifications = (feedQuery.data?.pages || []).flatMap((page) =>
    Array.isArray(page?.results) ? page.results : []
  );

  const markReadMutation = useMutateApi(
    (notification) => markNotificationRead(notification.id),
    {
      invalidateKeys: [
        ["notifications-unread-count"],
        ["notifications-feed"],
        ["dashboard"],
      ],
    onMutate: async (notification) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["notifications-feed"] }),
        queryClient.cancelQueries({ queryKey: ["notifications-unread-count"] }),
      ]);

      const previousFeeds = queryClient.getQueriesData({
        queryKey: ["notifications-feed"],
      });
      const previousCounts = queryClient.getQueriesData({
        queryKey: ["notifications-unread-count"],
      });

      const wasUnread = !notification?.is_read;
      const readAtIso = new Date().toISOString();

      if (wasUnread) {
        queryClient.setQueriesData(
          { queryKey: ["notifications-unread-count"] },
          (oldData) => {
            if (!oldData || typeof oldData.unread_count !== "number") {
              return oldData;
            }
            return {
              ...oldData,
              unread_count: Math.max(0, oldData.unread_count - 1),
            };
          }
        );
      }

      queryClient.setQueriesData(
        { queryKey: ["notifications-feed"] },
        (oldData) => {
          if (!oldData || !Array.isArray(oldData.pages)) return oldData;
          return {
            ...oldData,
            pages: oldData.pages.map((page) => ({
              ...page,
              results: Array.isArray(page.results)
                ? page.results.map((item) =>
                  item.id === notification.id
                    ? { ...item, is_read: true, read_at: item.read_at || readAtIso }
                    : item
                )
                : [],
            })),
          };
        }
      );

      return { previousFeeds, previousCounts };
    },
    onError: (_err, _notification, context) => {
      context?.previousFeeds?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
      context?.previousCounts?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
    },
    onSettled: (_data, error) => {
      if (!error) return;
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      queryClient.invalidateQueries({ queryKey: ["notifications-feed"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const markAllReadMutation = useMutateApi(
    () => markAllNotificationsRead({ workspaceId }),
    {
      invalidateKeys: [
        ["notifications-unread-count"],
        ["notifications-feed"],
        ["dashboard"],
      ],
    onMutate: async () => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["notifications-feed"] }),
        queryClient.cancelQueries({ queryKey: ["notifications-unread-count"] }),
      ]);

      const previousFeeds = queryClient.getQueriesData({
        queryKey: ["notifications-feed"],
      });
      const previousCounts = queryClient.getQueriesData({
        queryKey: ["notifications-unread-count"],
      });

      const readAtIso = new Date().toISOString();

      queryClient.setQueriesData(
        { queryKey: ["notifications-unread-count"] },
        (oldData) => {
          if (!oldData) return oldData;
          return { ...oldData, unread_count: 0 };
        }
      );

      queryClient.setQueriesData(
        { queryKey: ["notifications-feed"] },
        (oldData) => {
          if (!oldData || !Array.isArray(oldData.pages)) return oldData;
          return {
            ...oldData,
            pages: oldData.pages.map((page) => ({
              ...page,
              results: Array.isArray(page.results)
                ? page.results.map((item) => ({
                  ...item,
                  is_read: true,
                  read_at: item.read_at || readAtIso,
                }))
                : [],
            })),
          };
        }
      );

      return { previousFeeds, previousCounts };
    },
    onError: (_err, _vars, context) => {
      context?.previousFeeds?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
      context?.previousCounts?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
    },
    onSettled: (_data, error) => {
      if (!error) return;
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      queryClient.invalidateQueries({ queryKey: ["notifications-feed"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const deleteMutation = useMutateApi(
    (notification) => deleteNotification(notification.id),
    {
      invalidateKeys: [
        ["notifications-unread-count"],
        ["notifications-feed"],
        ["dashboard"],
      ],
    onMutate: async (notification) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["notifications-feed"] }),
        queryClient.cancelQueries({ queryKey: ["notifications-unread-count"] }),
      ]);

      const previousFeeds = queryClient.getQueriesData({
        queryKey: ["notifications-feed"],
      });
      const previousCounts = queryClient.getQueriesData({
        queryKey: ["notifications-unread-count"],
      });

      if (!notification?.is_read) {
        queryClient.setQueriesData(
          { queryKey: ["notifications-unread-count"] },
          (oldData) => {
            if (!oldData || typeof oldData.unread_count !== "number") {
              return oldData;
            }
            return {
              ...oldData,
              unread_count: Math.max(0, oldData.unread_count - 1),
            };
          }
        );
      }

      queryClient.setQueriesData(
        { queryKey: ["notifications-feed"] },
        (oldData) => {
          if (!oldData || !Array.isArray(oldData.pages)) return oldData;
          return {
            ...oldData,
            pages: oldData.pages.map((page) => ({
              ...page,
              count:
                typeof page.count === "number"
                  ? Math.max(0, page.count - 1)
                  : page.count,
              results: Array.isArray(page.results)
                ? page.results.filter((item) => item.id !== notification.id)
                : [],
            })),
          };
        }
      );

      return { previousFeeds, previousCounts };
    },
    onError: (_err, _notification, context) => {
      context?.previousFeeds?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
      context?.previousCounts?.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
    },
    onSettled: (_data, error) => {
      if (!error) return;
      queryClient.invalidateQueries({
        queryKey: ["notifications-unread-count"],
      });
      queryClient.invalidateQueries({ queryKey: ["notifications-feed"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });

  const refresh = useCallback(() => {
    queryClient.invalidateQueries({
      queryKey: ["notifications-unread-count"],
    });
    if (isOpen) {
      feedQuery.refetch();
    }
  }, [feedQuery, isOpen, queryClient]);

  return {
    notifications,
    totalCount: feedQuery.data?.pages?.[0]?.count ?? 0,
    unreadCount: Number(unreadCountQuery.data?.unread_count) || 0,
    isUnreadLoading: unreadCountQuery.isLoading,
    isLoading: feedQuery.isLoading,
    isError: feedQuery.isError,
    isFetchingNextPage: feedQuery.isFetchingNextPage,
    hasNextPage: Boolean(feedQuery.hasNextPage),
    fetchNextPage: feedQuery.fetchNextPage,
    refresh,
    isRealtimeConnected: isConnected,
    markAsRead: markReadMutation.mutate,
    markAllAsRead: markAllReadMutation.mutate,
    isMarkingAllRead: markAllReadMutation.isPending,
    dismissNotification: deleteMutation.mutate,
  };
};

