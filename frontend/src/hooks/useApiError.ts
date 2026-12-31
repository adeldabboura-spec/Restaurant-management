import { useCallback } from 'react';
import { parseApiError } from '../lib/apiError';
import { useLanguage } from '../i18n/LanguageContext';
import type { TranslationKey } from '../i18n/translations';

export function useApiError() {
  const { t } = useLanguage();

  return useCallback(
    (error: unknown, fallbackKey: TranslationKey = 'errors.unexpected'): string => {
      const parsed = parseApiError(error);

      if (parsed.isNetwork) return t('errors.network');

      switch (parsed.status) {
        case 401:
          return t('errors.unauthorized');
        case 403:
          return t('errors.forbidden');
        case 404:
          return parsed.message || t('errors.notFound');
        case 409:
          return parsed.message || t('errors.conflict');
        case 422:
          return parsed.message || t('errors.validation');
        case 429:
          return t('errors.tooMany');
        default:
          if (parsed.status !== null && parsed.status >= 500) {
            return t('errors.server');
          }
          return parsed.message || t(fallbackKey);
      }
    },
    [t],
  );
}
