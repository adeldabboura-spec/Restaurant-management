import axios, { AxiosError } from 'axios';
import { clearStoredSession, getStoredToken, setFlashMessage } from './storage';

const fallbackBaseUrl = import.meta.env.DEV ? 'http://127.0.0.1:8000/api' : '/api';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/+$/, '') || fallbackBaseUrl;

export const api = axios.create({
  baseURL: API_BASE_URL,
  // Authentication uses Authorization: Bearer tokens, not cookies.
  withCredentials: false,
  headers: {
    Accept: 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  },
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

function isLoginRequest(url: string | undefined): boolean {
  return typeof url === 'string' && url.includes('/auth/login');
}

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url;

    if (status === 401 && !isLoginRequest(requestUrl)) {
      clearStoredSession();
      setFlashMessage('errors.sessionExpired', 'warning');
      window.dispatchEvent(new CustomEvent('app:unauthorized'));
      const isPublicReservePage = window.location.pathname.startsWith('/reserve');
      if (!window.location.pathname.startsWith('/staff-portal') && !isPublicReservePage) {
        window.location.replace('/staff-portal');
      }
    } else if (status === 403 && !isLoginRequest(requestUrl)) {
      window.dispatchEvent(new CustomEvent('app:forbidden'));
    }

    return Promise.reject(error);
  },
);

export { AxiosError };
