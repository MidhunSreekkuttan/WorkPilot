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

const AxiosInstance = axios.create({
    baseURL: apiBaseUrl,
    withCredentials: true,

    headers: {
        "Content-Type": "application/json",
    },
});

AxiosInstance.interceptors.request.use((config) => {
    if (config.data instanceof FormData && config.headers) {
        if (typeof config.headers.delete === "function") {
            config.headers.delete("Content-Type");
        } else {
            delete config.headers["Content-Type"];
        }
    }
    return config;
});

const AUTH_EXCLUDED_URLS = [
    "/auth/token/",
    "/auth/token/refresh/",
    "/auth/signup/",
    "/auth/google/",
];

let refreshPromise = null;

AxiosInstance.interceptors.response.use((response) => response, async (error) => {
    const originalRequest = error.config;
    const requestUrl = originalRequest?.url || "";

    const isAuthEndpoint = AUTH_EXCLUDED_URLS.some((url) => requestUrl.includes(url));

    if (error?.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthEndpoint) {
        originalRequest._retry = true;

        try {
            if (!refreshPromise) {
                refreshPromise = AxiosInstance.post("/auth/token/refresh/").finally(() => {
                    refreshPromise = null;
                });
            }
            await refreshPromise;
            return AxiosInstance(originalRequest);
        } catch (refreshError) {
            const hadActiveSession =
                Boolean(getIndexedDBActiveUser()) ||
                !requestUrl.includes("/auth/authUser/");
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