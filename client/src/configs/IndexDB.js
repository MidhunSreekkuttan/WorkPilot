import localforage from "localforage";

export const APP_CACHE_VERSION = "wp_v1";

const DB_NAME = "workpilot_cache";
const STORE_NAME = "query_cache";

const SENSITIVE_KEY_SEGMENTS = [
    "auth",
    "authuser",
    "login",
    "signup",
    "register",
    "google",
    "password",
    "token",
    "socket-token",
    "refresh",
    "verify-email",
    "reset-password",
    "deactivate",
];

const memoryFallbackStore = new Map();
let activeUserId = null;

const createStore = () => {
    try {
        return localforage.createInstance({
            name: DB_NAME,
            storeName: STORE_NAME,
            description: "WorkPilot user-scoped TanStack Query cache",
        });
    } catch {
        return null;
    }
};

const cacheStore = createStore();

/**
 * Deterministically serialize query keys so equivalent objects produce identical keys.
 */
export const stableStringify = (value) => {
    if (value === null || value === undefined) return String(value);
    if (typeof value !== "object") return JSON.stringify(value);
    if (value instanceof Date) return JSON.stringify(value.toISOString());
    if (Array.isArray(value)) {
        return `[${value.map((item) => stableStringify(item)).join(",")}]`;
    }
    const keys = Object.keys(value).sort();
    const entries = keys
        .filter((k) => value[k] !== undefined && typeof value[k] !== "function")
        .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`);
    return `{${entries.join(",")}}`;
};

export const normalizeUserId = (userId) => {
    if (userId === undefined || userId === null || userId === "") return null;
    return String(userId);
};

export const setIndexedDBActiveUser = (userId) => {
    activeUserId = normalizeUserId(userId);
    return activeUserId;
};

export const getIndexedDBActiveUser = () => activeUserId;

export const getUserCachePrefix = (userId = activeUserId) => {
    const uid = normalizeUserId(userId);
    if (!uid) return null;
    return `${APP_CACHE_VERSION}:user_${uid}:`;
};

export const isSensitiveQueryKey = (queryKey) => {
    try {
        const serialized = stableStringify(
            Array.isArray(queryKey) ? queryKey : [queryKey]
        ).toLowerCase();
        return SENSITIVE_KEY_SEGMENTS.some((segment) => serialized.includes(segment));
    } catch {
        return true;
    }
};

export const buildUserScopedCacheKey = (queryKey, userId = activeUserId) => {
    const prefix = getUserCachePrefix(userId);
    if (!prefix) return null;
    const normalized = Array.isArray(queryKey) ? queryKey : [queryKey];
    return `${prefix}${stableStringify(normalized)}`;
};

const isAxiosLikeResponse = (val) => {
    if (!val || typeof val !== "object" || Array.isArray(val)) return false;
    return (
        Object.prototype.hasOwnProperty.call(val, "data") &&
        (Object.prototype.hasOwnProperty.call(val, "status") ||
            Object.prototype.hasOwnProperty.call(val, "headers") ||
            Object.prototype.hasOwnProperty.call(val, "config") ||
            Object.prototype.hasOwnProperty.call(val, "request"))
    );
};

/**
 * Strip un-clonable Axios internals (headers, config, XMLHttpRequest) and functions
 * so payloads always pass IndexedDB structured clone safely.
 */
export const toCloneableData = (value, seen = new WeakSet()) => {
    if (value === null || value === undefined) return value;
    const valueType = typeof value;
    if (
        valueType === "string" ||
        valueType === "number" ||
        valueType === "boolean"
    ) {
        return value;
    }
    if (valueType === "function" || valueType === "symbol" || valueType === "bigint") {
        return undefined;
    }
    if (value instanceof Date) {
        return new Date(value.getTime());
    }
    if (seen.has(value)) {
        return undefined;
    }
    if (Array.isArray(value)) {
        seen.add(value);
        return value.map((item) => toCloneableData(item, seen));
    }
    if (isAxiosLikeResponse(value)) {
        seen.add(value);
        return {
            data: toCloneableData(value.data, seen),
            status: typeof value.status === "number" ? value.status : 200,
        };
    }
    if (valueType === "object") {
        seen.add(value);
        const clone = {};
        for (const [k, v] of Object.entries(value)) {
            if (typeof v === "function" || typeof v === "symbol" || v === undefined) {
                continue;
            }
            const safeVal = toCloneableData(v, seen);
            if (safeVal !== undefined) {
                clone[k] = safeVal;
            }
        }
        return clone;
    }
    return undefined;
};

const safeSetRaw = async (key, value) => {
    if (!key) return false;
    const safeVal = toCloneableData(value);
    memoryFallbackStore.set(key, safeVal);
    if (!cacheStore) return false;
    try {
        await cacheStore.setItem(key, safeVal);
        return true;
    } catch {
        try {
            const jsonSafe = JSON.parse(JSON.stringify(safeVal));
            memoryFallbackStore.set(key, jsonSafe);
            await cacheStore.setItem(key, jsonSafe);
            return true;
        } catch {
            return false;
        }
    }
};

const safeGetRaw = async (key) => {
    if (!key) return null;
    if (cacheStore) {
        try {
            const item = await cacheStore.getItem(key);
            if (item !== null && item !== undefined) {
                return item;
            }
        } catch {
            // Fall through to in-memory fallback
        }
    }
    return memoryFallbackStore.has(key) ? memoryFallbackStore.get(key) : null;
};

const safeRemoveRaw = async (key) => {
    if (!key) return;
    memoryFallbackStore.delete(key);
    if (!cacheStore) return;
    try {
        await cacheStore.removeItem(key);
    } catch {
        // Silent failure — never break UI when storage is blocked
    }
};

const safeListKeys = async () => {
    const keySet = new Set(memoryFallbackStore.keys());
    if (cacheStore) {
        try {
            const dbKeys = await cacheStore.keys();
            if (Array.isArray(dbKeys)) {
                dbKeys.forEach((k) => keySet.add(k));
            }
        } catch {
            // Use memory fallback keys only
        }
    }
    return Array.from(keySet);
};

/**
 * Persist a single TanStack Query cache entry under version + user scope.
 */
export const persistQueryToDB = async (
    userId,
    queryKey,
    data,
    updatedAt = Date.now()
) => {
    const uid = normalizeUserId(userId ?? activeUserId);
    if (!uid || data === undefined || isSensitiveQueryKey(queryKey)) {
        return false;
    }
    const scopedKey = buildUserScopedCacheKey(queryKey, uid);
    if (!scopedKey) return false;

    const record = {
        version: APP_CACHE_VERSION,
        userId: uid,
        queryKey: Array.isArray(queryKey) ? queryKey : [queryKey],
        data: toCloneableData(data),
        updatedAt: typeof updatedAt === "number" && updatedAt > 0 ? updatedAt : Date.now(),
    };
    return safeSetRaw(scopedKey, record);
};

/**
 * Remove a specific TanStack Query cache entry from user-scoped storage.
 */
export const removePersistedQueryFromDB = async (userId, queryKey) => {
    const uid = normalizeUserId(userId ?? activeUserId);
    if (!uid) return;
    const scopedKey = buildUserScopedCacheKey(queryKey, uid);
    if (!scopedKey) return;
    await safeRemoveRaw(scopedKey);
};

/**
 * Read all cached query entries belonging strictly to `userId` and current schema version.
 * Also evicts any obsolete cache versions quietly in the background.
 */
export const readPersistedQueriesForUser = async (userId) => {
    const prefix = getUserCachePrefix(userId);
    if (!prefix) return [];
    const results = [];
    const staleVersionKeys = [];

    const keys = await safeListKeys();
    for (const key of keys) {
        if (!key.startsWith(`${APP_CACHE_VERSION}:`)) {
            staleVersionKeys.push(key);
            continue;
        }
        if (!key.startsWith(prefix)) continue;

        const record = await safeGetRaw(key);
        if (
            !record ||
            typeof record !== "object" ||
            record.version !== APP_CACHE_VERSION ||
            normalizeUserId(record.userId) !== normalizeUserId(userId) ||
            !record.queryKey ||
            record.data === undefined ||
            isSensitiveQueryKey(record.queryKey)
        ) {
            staleVersionKeys.push(key);
            continue;
        }

        results.push({
            queryKey: record.queryKey,
            data: record.data,
            updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : Date.now(),
        });
    }

    if (staleVersionKeys.length > 0) {
        await Promise.all(staleVersionKeys.map((k) => safeRemoveRaw(k)));
    }

    return results;
};

/**
 * Clear persisted cache entries for the target user (or all entries if no userId is known),
 * and also remove legacy un-namespaced keys.
 */
export const clearUserIndexedDBCache = async (userId = activeUserId) => {
    const uid = normalizeUserId(userId);

    try {
        await localforage.removeItem("workspaceData");
    } catch {
        // Ignore legacy cleanup errors
    }

    if (!uid) {
        await clearEntireDB();
        activeUserId = null;
        return;
    }

    const prefix = getUserCachePrefix(uid);
    const keys = await safeListKeys();
    const userKeys = keys.filter((k) => prefix && k.startsWith(prefix));
    await Promise.all(userKeys.map((k) => safeRemoveRaw(k)));

    if (activeUserId === uid) {
        activeUserId = null;
    }
};

const resolveLegacyKey = (key) => {
    const strKey = Array.isArray(key) ? stableStringify(key) : String(key);
    const prefix = getUserCachePrefix(activeUserId);
    return prefix ? `${prefix}legacy:${strKey}` : `${APP_CACHE_VERSION}:anon:${strKey}`;
};

export const addItemToDB = async (key, value) => {
    return safeSetRaw(resolveLegacyKey(key), value);
};

export const getItemFromDB = async (key) => {
    return safeGetRaw(resolveLegacyKey(key));
};

export const updateItemInDB = async (key, valueOrUpdater) => {
    const resolvedKey = resolveLegacyKey(key);
    if (typeof valueOrUpdater === "function") {
        const current = await safeGetRaw(resolvedKey);
        const nextVal = valueOrUpdater(current);
        return safeSetRaw(resolvedKey, nextVal);
    }
    return safeSetRaw(resolvedKey, valueOrUpdater);
};

export const deleteItemFromDB = async (key) => {
    await safeRemoveRaw(resolveLegacyKey(key));
};

export const clearCacheKey = async (key) => {
    await safeRemoveRaw(resolveLegacyKey(key));
};

export const clearEntireDB = async () => {
    memoryFallbackStore.clear();
    try {
        await localforage.removeItem("workspaceData");
    } catch {
        // Ignore
    }
    if (!cacheStore) return;
    try {
        await cacheStore.clear();
    } catch {
        // Ignore storage errors
    }
};

const IndexDB = {
    APP_CACHE_VERSION,
    setIndexedDBActiveUser,
    getIndexedDBActiveUser,
    getUserCachePrefix,
    buildUserScopedCacheKey,
    isSensitiveQueryKey,
    toCloneableData,
    persistQueryToDB,
    removePersistedQueryFromDB,
    readPersistedQueriesForUser,
    clearUserIndexedDBCache,
    addItemToDB,
    getItemFromDB,
    updateItemInDB,
    deleteItemFromDB,
    clearCacheKey,
    clearEntireDB,
};

export default IndexDB;