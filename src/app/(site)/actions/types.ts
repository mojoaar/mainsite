export interface ContactFormState {
  ok?: boolean;
  errorCode?: 'invalid' | 'rate_limited' | 'turnstile' | 'failed';
  values?: {
    name?: string;
    email?: string;
    message?: string;
  };
}

export interface CommentFormState {
  ok?: boolean;
  errorCode?: 'invalid' | 'rate_limited' | 'turnstile' | 'failed';
  values?: { authorName?: string; body?: string };
}
