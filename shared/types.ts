export interface VaultItem {
  id: string;
  userId: string;
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string;
}

export interface User {
  id: string;
  twoFactorEnabled: boolean;
  passwordHint?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: ApiError;
}

export interface ApiError {
  code: string;
  message: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
}

export interface LoginRequest {
  masterPassword: string;
}

export interface LoginResponse {
  token: string;
  refreshToken: string;
  requires2FA?: boolean;
}

export interface RegisterRequest {
  masterPassword: string;
  masterPasswordHint?: string;
}

export interface RegisterResponse {
  userId: string;
  token: string;
  refreshToken: string;
}

export interface VaultItemCreateRequest {
  title: string;
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  tags?: string[];
}

export interface VaultItemUpdateRequest {
  title?: string;
  username?: string;
  password?: string;
  url?: string;
  notes?: string;
  tags?: string[];
}

export const API_ERROR_CODES = {
  AUTH_INVALID_PASSWORD: 'AUTH_INVALID_PASSWORD',
  AUTH_2FA_REQUIRED: 'AUTH_2FA_REQUIRED',
  AUTH_2FA_INVALID: 'AUTH_2FA_INVALID',
  VAULT_NOT_FOUND: 'VAULT_NOT_FOUND',
  VAULT_DECRYPT_FAILED: 'VAULT_DECRYPT_FAILED',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export const APP_CONSTANTS = {
  MIN_PASSWORD_LENGTH: 12,
  MAX_PASSWORD_LENGTH: 128,
  CLIPBOARD_CLEAR_TIMEOUT_MS: 30000,
  JWT_ACCESS_EXPIRY: '15m',
  JWT_REFRESH_EXPIRY: '7d',
  SHAMIR_SHARES: 5,
  SHAMIR_THRESHOLD: 3,
  BCRYPT_ROUNDS: 12,
} as const;