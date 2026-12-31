import axios from 'axios';

export interface ParsedApiError {
  status: number | null;
  message: string;
  fieldErrors: Record<string, string[]>;
  isNetwork: boolean;
  isValidation: boolean;
  isUnauthorized: boolean;
  isForbidden: boolean;
}

export function parseApiError(error: unknown): ParsedApiError {
  const fallback: ParsedApiError = {
    status: null,
    message: '',
    fieldErrors: {},
    isNetwork: false,
    isValidation: false,
    isUnauthorized: false,
    isForbidden: false,
  };

  if (!axios.isAxiosError(error)) {
    return {
      ...fallback,
      message: error instanceof Error ? error.message : '',
    };
  }

  const status = error.response?.status ?? null;
  const data = error.response?.data as
    | { message?: string; errors?: Record<string, string[] | string> }
    | undefined;

  const fieldErrors: Record<string, string[]> = {};
  if (data?.errors && typeof data.errors === 'object') {
    for (const [field, value] of Object.entries(data.errors)) {
      fieldErrors[field] = Array.isArray(value) ? value.map(String) : [String(value)];
    }
  }

  const isNetwork = !error.response;
  const firstFieldError = Object.values(fieldErrors).flat()[0];
  let message = typeof data?.message === 'string' ? data.message.trim() : '';

  // Validation responses are more useful with the concrete field message.
  if (status === 422 && firstFieldError) {
    message = firstFieldError;
  }
  if (!message && firstFieldError) message = firstFieldError;
  if (!message && isNetwork) message = error.message;

  return {
    status,
    message,
    fieldErrors,
    isNetwork,
    isValidation: status === 422,
    isUnauthorized: status === 401,
    isForbidden: status === 403,
  };
}

export function firstFieldError(parsed: ParsedApiError, field: string): string | null {
  const direct = parsed.fieldErrors[field]?.[0];
  if (direct) return direct;
  const prefixed = Object.entries(parsed.fieldErrors).find(([key]) => key.startsWith(`${field}.`));
  return prefixed?.[1]?.[0] ?? null;
}
