import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useGlobalUserContext } from "./GlobalUserContext";
import {
    isSensitiveQueryKey,
    normalizeUserId,
    persistQueryToDB,
    readPersistedQueriesForUser,
    removePersistedQueryFromDB,
    setIndexedDBActiveUser,
} from "../configs/IndexDB";

/**
 * Keeps TanStack Query memory cache synchronized with user-scoped IndexedDB persistence.
 * Hydrates cached query data as soon as the active user identity resolves and persists
 * non-sensitive query updates back to IndexedDB without blocking first render.
 */
const QueryCacheBridge = () => {
    const queryClient = useQueryClient();
    const { userData } = useGlobalUserContext();

    const activeUserId = normalizeUserId(userData?.id);
    const hydratedUserIdRef = useRef(null);
    const isClearingMemoryRef = useRef(false);
    const hydratedTimestampsRef = useRef(new Map());

    useEffect(() => {
        setIndexedDBActiveUser(activeUserId);

        const prevUid = hydratedUserIdRef.current;
        if (prevUid && prevUid !== activeUserId) {
            isClearingMemoryRef.current = true;
            try {
                queryClient.clear();
            } finally {
                isClearingMemoryRef.current = false;
            }
            hydratedTimestampsRef.current.clear();
        }

        if (!activeUserId) {
            hydratedUserIdRef.current = null;
            return;
        }

        let cancelled = false;
        hydratedUserIdRef.current = activeUserId;

        const hydrateFromIndexedDB = async () => {
            const entries = await readPersistedQueriesForUser(activeUserId);
            if (cancelled || !Array.isArray(entries) || entries.length === 0) {
                return;
            }

            const cache = queryClient.getQueryCache();
            for (const entry of entries) {
                if (cancelled) break;
                if (!entry?.queryKey || entry.data === undefined) continue;
                if (isSensitiveQueryKey(entry.queryKey)) continue;

                const existing = cache.find({
                    queryKey: entry.queryKey,
                    exact: true,
                });

                const existingUpdatedAt = existing?.state?.dataUpdatedAt || 0;
                if (existing?.state?.isInvalidated) {
                    void removePersistedQueryFromDB(activeUserId, entry.queryKey);
                    continue;
                }
                if (existing?.state?.data !== undefined && existingUpdatedAt >= entry.updatedAt) {
                    continue;
                }

                const serializedKey = JSON.stringify(entry.queryKey);
                hydratedTimestampsRef.current.set(serializedKey, entry.updatedAt);
                queryClient.setQueryData(entry.queryKey, entry.data, {
                    updatedAt: entry.updatedAt,
                });
            }
        };

        void hydrateFromIndexedDB();

        return () => {
            cancelled = true;
        };
    }, [activeUserId, queryClient]);

    useEffect(() => {
        const cache = queryClient.getQueryCache();
        const unsubscribe = cache.subscribe((event) => {
            const uid = hydratedUserIdRef.current;
            if (!uid || !event?.query) return;

            const queryKey = event.query.queryKey;
            if (!queryKey || isSensitiveQueryKey(queryKey)) return;

            if (event.type === "updated") {
                const actionType = event?.action?.type;
                const { status, data, dataUpdatedAt, isInvalidated } = event.query.state;
                const serializedKey = JSON.stringify(queryKey);

                if (actionType === "invalidate" || isInvalidated) {
                    hydratedTimestampsRef.current.delete(serializedKey);
                    void removePersistedQueryFromDB(uid, queryKey);
                    return;
                }

                if (status !== "success" || data === undefined) return;

                if (hydratedTimestampsRef.current.get(serializedKey) === dataUpdatedAt) {
                    hydratedTimestampsRef.current.delete(serializedKey);
                    return;
                }

                void persistQueryToDB(uid, queryKey, data, dataUpdatedAt);
            } else if (event.type === "removed") {
                if (isClearingMemoryRef.current) return;
                void removePersistedQueryFromDB(uid, queryKey);
            }
        });

        return () => {
            unsubscribe();
        };
    }, [queryClient]);

    return null;
};

export default QueryCacheBridge;