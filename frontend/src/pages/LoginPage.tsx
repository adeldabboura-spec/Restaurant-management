import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  ChefHat,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  ShoppingCart,
  UtensilsCrossed,
} from 'lucide-react';
import { useAuth, roleHomePath } from '../auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { parseApiError } from '../lib/apiError';
import { FullPageLoader, Spinner } from '../components/ui';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage() {
  const { status, user, login } = useAuth();
  const { t, lang, toggleLang } = useLanguage();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === 'loading') {
    return <FullPageLoader />;
  }

  if (status === 'authenticated' && user) {
    return <Navigate to={roleHomePath(user.role)} replace />;
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmedEmail) || password.length === 0) {
      setError(t('auth.validationRequired'));
      return;
    }

    setSubmitting(true);
    try {
      const loggedInUser = await login(trimmedEmail, password);
      navigate(roleHomePath(loggedInUser.role), { replace: true });
    } catch (caught) {
      const parsed = parseApiError(caught);
      if (parsed.status === 401) {
        setError(t('auth.invalidCredentials'));
      } else if (parsed.status === 403) {
        setError(t('auth.accountDeactivated'));
      } else if (parsed.status === 429) {
        setError(t('auth.tooManyAttempts'));
      } else if (parsed.isNetwork) {
        setError(t('errors.network'));
      } else if (parsed.status === 422) {
        setError(parsed.message || t('auth.validationRequired'));
      } else {
        setError(parsed.message || t('errors.unexpected'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-slate-950 p-4 sm:p-6 lg:p-8">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 start-[-8rem] h-96 w-96 rounded-full bg-brand-500/25 blur-3xl" />
        <div className="absolute bottom-[-10rem] end-[-6rem] h-[28rem] w-[28rem] rounded-full bg-sky-500/15 blur-3xl" />
      </div>

      <button
        type="button"
        onClick={toggleLang}
        className="absolute top-4 end-4 z-10 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-white/20"
      >
        {lang === 'ar' ? 'English' : 'العربية'}
      </button>

      <div className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-white/10 bg-slate-900 shadow-2xl lg:grid-cols-5">
        <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-brand-600 via-brand-700 to-slate-900 p-8 text-white lg:col-span-2 lg:flex">
          <div className="absolute -bottom-24 -start-16 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
          <div className="relative">
            <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
              <UtensilsCrossed className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-extrabold leading-snug">{t('auth.welcome')}</h1>
            <p className="mt-3 text-sm leading-7 text-orange-100">{t('auth.tagline')}</p>
          </div>
          <ul className="relative space-y-3 text-sm font-semibold text-orange-50">
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <ShoppingCart className="h-4 w-4" />
              </span>
              {t('auth.featurePos')}
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <ChefHat className="h-4 w-4" />
              </span>
              {t('auth.featureKitchen')}
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/15">
                <BarChart3 className="h-4 w-4" />
              </span>
              {t('auth.featureAdmin')}
            </li>
          </ul>
        </div>

        <div className="p-6 sm:p-8 lg:col-span-3 lg:p-10">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-500 text-white">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-extrabold text-white">{t('common.appName')}</p>
              <p className="text-xs font-semibold text-brand-300">{t('auth.welcome')}</p>
            </div>
          </div>

          <h2 className="text-2xl font-extrabold text-white">{t('auth.title')}</h2>
          <p className="mt-1 text-sm text-slate-400">{t('auth.subtitle')}</p>

          <form onSubmit={(event) => void handleSubmit(event)} className="mt-6 space-y-4" noValidate>
            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-200"
              >
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-rose-400" />
                <span>{error}</span>
              </div>
            ) : null}

            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-sm font-semibold text-slate-300">
                {t('auth.email')}
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  autoComplete="username"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 ps-10 pe-3 text-sm text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-sm font-semibold text-slate-300">
                {t('auth.password')}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={t('auth.passwordPlaceholder')}
                  autoComplete="current-password"
                  dir="ltr"
                  className="w-full rounded-xl border border-slate-700 bg-slate-800/80 py-2.5 ps-10 pe-11 text-sm text-white placeholder:text-slate-500 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute top-1/2 end-2.5 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-700 hover:text-white"
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  title={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button type="submit" className="btn-primary w-full py-2.5" disabled={submitting}>
              {submitting ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <LogIn className="h-4 w-4" />
              )}
              {submitting ? t('auth.loggingIn') : t('auth.login')}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
