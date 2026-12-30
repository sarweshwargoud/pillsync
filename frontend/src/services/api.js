import axios from "axios";

function normalizeApiBaseUrl(raw) {
  const clean = (raw || "http://localhost:8000/api").trim().replace(/\/+$/, "");
  return clean.endsWith("/api") ? clean : `${clean}/api`;
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

const ACCESS_KEY = "pillsync.access_token";
const REFRESH_KEY = "pillsync.refresh_token";
const SESSION_ONLY_KEY = "pillsync.session-only";
const SESSION_ALIVE_KEY = "pillsync.session-alive";

export function getAccessToken() {
  return localStorage.getItem(ACCESS_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY);
}

export function setTokens(accessToken, refreshToken) {
  if (accessToken) localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(SESSION_ONLY_KEY);
}

export function setRememberMe(remember) {
  if (remember) {
    localStorage.removeItem(SESSION_ONLY_KEY);
  } else {
    localStorage.setItem(SESSION_ONLY_KEY, "1");
  }
  sessionStorage.setItem(SESSION_ALIVE_KEY, "1");
}

export function enforceSessionOnly() {
  if (typeof window === "undefined") return false;
  if (localStorage.getItem(SESSION_ONLY_KEY) && !sessionStorage.getItem(SESSION_ALIVE_KEY)) {
    clearTokens();
    return true;
  }
  return false;
}

export function extractErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string" && detail) return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d.msg || String(d)).join(", ");
  }
  if (typeof error?.message === "string" && error.message) return error.message;
  return fallback;
}

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

let refreshPromise = null;
let unauthorizedListeners = new Set();

export function onUnauthorized(listener) {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

function notifyUnauthorized() {
  for (const fn of unauthorizedListeners) {
    try {
      fn();
    } catch {
      // ignore listener errors
    }
  }
}

api.interceptors.request.use((config) => {
  const token = getAccessToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error?.response?.status;
    const isAuthPath = /^\/auth\/(login|register|refresh|reset-password|change-password|google\/exchange)$/.test(original?.url || "");

    if (status === 401 && original && !original._retry && !isAuthPath) {
      original._retry = true;
      const rt = getRefreshToken();
      if (rt) {
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(`${API_BASE_URL}/auth/refresh`, { refresh_token: rt })
              .then((res) => {
                // A sign-out or a new login may have occurred during the request.
                if (getRefreshToken() !== rt) throw new Error("Session changed");
                setTokens(res.data.access_token, res.data.refresh_token);
                return res.data.access_token;
              })
              .finally(() => {
                refreshPromise = null;
              });
          }
          const newAccess = await refreshPromise;
          original.headers.Authorization = `Bearer ${newAccess}`;
          return api(original);
        } catch {
          if (getRefreshToken() === rt) {
            clearTokens();
            notifyUnauthorized();
          }
        }
      } else {
        clearTokens();
        notifyUnauthorized();
      }
    }
    return Promise.reject(error);
  },
);

export async function fetchProtectedFileUrl(filePath) {
  if (!filePath) return null;
  const res = await api.get(`/medications/files/${filePath}`, { responseType: "blob" });
  return URL.createObjectURL(res.data);
}

export default api;
