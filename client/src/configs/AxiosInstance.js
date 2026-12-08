import axios from "axios";
import { clearUserIndexedDBCache, getIndexedDBActiveUser } from "./IndexDB";

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ? `${import.meta.env.VITE_API_BASE_URL.replace(/\/$/, "")}/api` : "/api"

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

AxiosInstance.interceptors.response.use((response) => response, async (error) => {

    const originalRequest = error.config
    const requestUrl = originalRequest?.url || ""

    const isAuthEndpoint = AUTH_EXCLUDED_URLS?.some(urls => requestUrl.includes(urls))

    if (error?.response?.status === 401 && !originalRequest?._retry && !isAuthEndpoint) {
        originalRequest._retry = true;

        try {
            await AxiosInstance.post("/auth/token/refresh/");
            return AxiosInstance(originalRequest)
        } catch (refreshError) {
            const hadActiveSession =
                Boolean(getIndexedDBActiveUser()) ||
                !requestUrl.includes("/auth/authUser/");
            void clearUserIndexedDBCache();
            if (hadActiveSession && typeof window !== "undefined") {
                window.dispatchEvent(new CustomEvent("auth:session-expired"));
            }
            return Promise.reject(refreshError)
        }
    }

    return Promise.reject(error)
})

export default AxiosInstance;