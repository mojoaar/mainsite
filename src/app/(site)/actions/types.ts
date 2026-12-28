export interface ContactFormState {
  ok?: boolean;
  errorCode?: 'invalid' | 'rate_limited' | 'failed';
  values?: {
    name?: string;
    email?: string;
    message?: string;
  };
}
