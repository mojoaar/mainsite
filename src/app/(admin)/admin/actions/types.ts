import type { MediaAssetView } from '../../../../services/types';
import type { TokenSummary } from '../../../../services/tokens';

export interface AuthFormState {
  error?: string;
  stage?: 'totp';
}

export interface EnrollmentFormState {
  error?: string;
  recoveryCodes?: string[];
}

export interface ReenrollStartState {
  error?: string;
  secret?: string;
  uri?: string;
  qrDataUrl?: string;
}

export interface RecoveryCodesState {
  error?: string;
  recoveryCodes?: string[];
}

export interface AccountFormState {
  error?: string;
  success?: string;
}

export interface TokenFormState {
  error?: string;
  token?: string;
  record?: TokenSummary;
}

export interface ContentFormState {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** Submitted non-secret form values, preserved for repopulation on validation errors. */
  values?: Record<string, string>;
}

export interface BackupActionState {
  ok?: boolean;
  error?: string;
  message?: string;
}

export interface MediaFormState {
  error?: string;
  ok?: boolean;
  message?: string;
  asset?: MediaAssetView;
}
