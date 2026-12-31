import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api } from '../lib/api';
import {
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  saveSession,
  saveStoredUser,
} from '../lib/storage';
import type { AuthResponse, User, UserRole } from '../types/api';

type AuthStatus = 'loading' | 'authenticated' | 'guest';

interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => getStoredUser());
  const [status, setStatus] = useState<AuthStatus>(() => (getStoredToken() ? 'loading' : 'guest'));

  useEffect(() => {
    let cancelled = false;

    const verifySession = async () => {
      const token = getStoredToken();
      if (!token) {
        setUser(null);
        setStatus('guest');
        return;
      }

      setStatus('loading');
      try {
        const response = await api.get<{ user: User }>('/auth/me');
        if (cancelled) return;
        setUser(response.data.user);
        saveStoredUser(response.data.user);
        setStatus('authenticated');
      } catch {
        if (cancelled) return;
        clearStoredSession();
        setUser(null);
        setStatus('guest');
      }
    };

    void verifySession();

    const handleUnauthorized = () => {
      clearStoredSession();
      setUser(null);
      setStatus('guest');
    };
    window.addEventListener('app:unauthorized', handleUnauthorized);

    return () => {
      cancelled = true;
      window.removeEventListener('app:unauthorized', handleUnauthorized);
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const response = await api.post<AuthResponse>('/auth/login', { email, password });
    saveSession(response.data.token, response.data.user);
    setUser(response.data.user);
    setStatus('authenticated');
    return response.data.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Even if the token was already invalid, clear the local session.
    } finally {
      clearStoredSession();
      setUser(null);
      setStatus('guest');
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<void> => {
    const response = await api.get<{ user: User }>('/auth/me');
    setUser(response.data.user);
    saveStoredUser(response.data.user);
    setStatus('authenticated');
  }, []);

  const hasRole = useCallback(
    (...roles: UserRole[]) => (user ? roles.includes(user.role) : false),
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, status, login, logout, refreshUser, hasRole }),
    [user, status, login, logout, refreshUser, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}

export function roleHomePath(role: UserRole): string {
  switch (role) {
    case 'admin':
      return '/admin';
    case 'cashier':
      return '/pos';
    case 'kitchen':
      return '/kitchen';
    default:
      return '/staff-portal';
  }
}
