import axios from "axios";
import { clearUserIndexedDBCache, getIndexedDBActiveUser } from "./IndexDB";

const rawApiBaseUrl = (import.meta.env.VITE_API_BASE_URL || "")
    .trim()
    .replace(/^['"]|['"]$/g, "")
    .replace(/\/+$/, "");

export const BACKEND_ORIGIN =
    !rawApiBaseUrl || rawApiBaseUrl === "/api"
        ? ""
        : rawApiBaseUrl.replace(/\/api$/i, "");

const apiBaseUrl = BACKEND_ORIGIN ? `${BACKEND_ORIGIN}/api` : "/api";

export const resolveBackendUrl = (url) => {
    if (!url || typeof url !== "string") {
        return "";
    }
    const trimmed = url.trim();
    if (!trimmed) {
        return "";
    }
    if (/^(https?:)?\/\//i.test(trimmed) || /^(data|blob):/i.test(trimmed)) {
        return trimmed;
    }
    if (!BACKEND_ORIGIN) {
        return trimmed;
    }
    if (/^\/?(api|media)(\/|$)/i.test(trimmed)) {
        const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
        return `${BACKEND_ORIGIN}${normalizedPath}`;
    }
    return trimmed;
};

const AUTH_STORAGE_KEY = "workpilot_auth_tokens";
let inMemoryAuthTokens = null;

const readStoredTokens = () => {
    if (inMemoryAuthTokens) {
        return inMemoryAuthTokens;
    }
    if (typeof window === "undefined") {
        return null;
    }
    try {
        const raw = window.sessionStorage.getItem(AUTH_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
            inMemoryAuthTokens = {
                access: parsed.access || "",
                refresh: parsed.refresh || "",
            };
            return inMemoryAuthTokens;
        }
    } catch {
        // Ignore storage restrictions in private/embedded browsers.
    }
    return null;
};

export const setAuthTokens = (tokens) => {
    if (!tokens || (!tokens.access && !tokens.refresh)) {
        return;
    }
    const prev = readStoredTokens() || {};
    const next = {
        access: tokens.access || prev.access || "",
        refresh: tokens.refresh || prev.refresh || "",
    };
    inMemoryAuthTokens = next;
    if (typeof window !== "undefined") {
        try {
            window.sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
        } catch {
            // Ignore storage quota/access errors.
        }
    }
};

export const getAccessToken = () => readStoredTokens()?.access || "";
export const getRefreshToken = () => readStoredTokens()?.refresh || "";

export const clearAuthTokens = () => {
    inMemoryAuthTokens = null;
    if (typeof window !== "undefined") {
        try {
            window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
        } catch {
            // Ignore storage access errors.
        }
    }
};

export const downloadAuthorizedFile = async (downloadPath, fallbackFilename = "attachment") => {
    const response = await AxiosInstance.get(downloadPath, {
        responseType: "blob",
    });
    const blobUrl = window.URL.createObjectURL(response.data);
    const anchor = document.createElement("a");
    anchor.href = blobUrl;
    anchor.download = fallbackFilename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(blobUrl), 1000);
};

const AxiosInstance = axios.create({
    baseURL: apiBaseUrl,
    withCredentials: true,

    headers: {
        "Content-Type": "application/json",
    },
});

const AUTH_EXCLUDED_URLS = [
    "/auth/token/",
    "/auth/token/refresh/",
    "/auth/signup/",
    "/auth/google/",
];

AxiosInstance.interceptors.request.use((config) => {
    const requestUrl = config.url || "";
    const isAuthEndpoint = AUTH_EXCLUDED_URLS.some((url) => requestUrl.includes(url));
    const accessToken = !isAuthEndpoint ? getAccessToken() : "";

    if (accessToken && config.headers) {
        const hasAuthHeader =
            typeof config.headers.get === "function"
                ? Boolean(config.headers.get("Authorization"))
                : Boolean(config.headers.Authorization);
        if (!hasAuthHeader) {
            if (typeof config.headers.set === "function") {
                config.headers.set("Authorization", `Bearer ${accessToken}`);
            } else {
                config.headers.Authorization = `Bearer ${accessToken}`;
            }
        }
    }

    if (config.data instanceof FormData && config.headers) {
        if (typeof config.headers.delete === "function") {
            config.headers.delete("Content-Type");
        } else {
            delete config.headers["Content-Type"];
        }
    }
    return config;
});

let refreshPromise = null;

AxiosInstance.interceptors.response.use((response) => response, async (error) => {
    const originalRequest = error.config;
    const requestUrl = originalRequest?.url || "";

    const isAuthEndpoint = AUTH_EXCLUDED_URLS.some((url) => requestUrl.includes(url));

    if (error?.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
        originalRequest._retry = true;

        try {
            if (!refreshPromise) {
                const refreshToken = getRefreshToken();
                refreshPromise = AxiosInstance.post(
                    "/auth/token/refresh/",
                    refreshToken ? { refresh: refreshToken } : {}
                )
                    .then((res) => {
                        if (res?.data?.access || res?.data?.refresh) {
                            setAuthTokens({
                                access: res.data.access,
                                refresh: res.data.refresh,
                            });
                        }
                        return res;
                    })
                    .finally(() => {
                        refreshPromise = null;
                    });
            }
            await refreshPromise;
            const nextAccessToken = getAccessToken();
            if (nextAccessToken && originalRequest.headers) {
                if (typeof originalRequest.headers.set === "function") {
                    originalRequest.headers.set("Authorization", `Bearer ${nextAccessToken}`);
                } else {
                    originalRequest.headers.Authorization = `Bearer ${nextAccessToken}`;
                }
            }
            return AxiosInstance(originalRequest);
        } catch (refreshError) {
            const hadActiveSession =
                Boolean(getIndexedDBActiveUser()) ||
                Boolean(getAccessToken()) ||
                !requestUrl.includes("/auth/authUser/");
            clearAuthTokens();
            void clearUserIndexedDBCache();
            if (hadActiveSession && typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("auth:session-expired"));
            }
            return Promise.reject(refreshError);
        }
    }

    return Promise.reject(error);
});

export default AxiosInstance;