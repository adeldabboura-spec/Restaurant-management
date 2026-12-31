import type { User } from '../types/api';

export const STORAGE_KEYS = {
  token: 'rms_token',
  user: 'rms_user',
  lang: 'rms_lang',
  kdsAuto: 'rms_kds_auto',
  flash: 'rms_flash',
} as const;

export function getStoredToken(): string | null {
  try {
    const token = window.localStorage.getItem(STORAGE_KEYS.token);
    return token && token.length > 0 ? token : null;
  } catch {
    return null;
  }
}

export function getStoredUser(): User | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.user);
    if (!raw) return null;
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

export function saveStoredUser(user: User): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
  } catch {
    // Storage can be unavailable in private browsing; the in-memory session still works.
  }
}

export function saveSession(token: string, user: User): void {
  try {
    window.localStorage.setItem(STORAGE_KEYS.token, token);
    window.localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(user));
  } catch {
    // Ignore storage quota errors.
  }
}

export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEYS.token);
    window.localStorage.removeItem(STORAGE_KEYS.user);
  } catch {
    // Ignore storage errors.
  }
}

export function setFlashMessage(key: string, variant: 'success' | 'error' | 'warning' | 'info' = 'info'): void {
  try {
    window.sessionStorage.setItem(STORAGE_KEYS.flash, JSON.stringify({ key, variant }));
  } catch {
    // Ignore.
  }
}

export function consumeFlashMessage(): { key: string; variant: 'success' | 'error' | 'warning' | 'info' } | null {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEYS.flash);
    if (!raw) return null;
    window.sessionStorage.removeItem(STORAGE_KEYS.flash);
    return JSON.parse(raw) as { key: string; variant: 'success' | 'error' | 'warning' | 'info' };
  } catch {
    return null;
  }
}
