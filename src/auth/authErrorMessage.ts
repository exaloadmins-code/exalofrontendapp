export type AuthErrorLike = {
  message?: string;
  code?: string;
  status?: number;
};

const RATE_LIMIT_MESSAGE =
  'Too many emails were requested. Wait a few minutes and try again.';

export function isAuthRateLimit(error: AuthErrorLike): boolean {
  if (error.status === 429) {
    return true;
  }
  const code = (error.code ?? '').toLowerCase();
  if (
    code.includes('rate_limit') ||
    code.includes('over_request') ||
    code.includes('over_email')
  ) {
    return true;
  }
  const message = (error.message ?? '').toLowerCase();
  return message.includes('rate limit') || message.includes('too many requests');
}

/** Remove token-shaped text before a message is shown. */
export function redactAuthText(value: string): string {
  return value
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/(access_token|refresh_token)=\S+/gi, '$1=[redacted]')
    .trim();
}

export function mapAuthError(error: AuthErrorLike | null | undefined): string {
  if (!error) {
    return 'Something went wrong. Try again.';
  }
  if (isAuthRateLimit(error)) {
    return RATE_LIMIT_MESSAGE;
  }
  const code = error.code ?? '';
  if (code === 'email_not_confirmed') {
    return 'Confirm your email before signing in. You can resend the confirmation email.';
  }
  if (code === 'invalid_credentials') {
    return 'Email or password is incorrect.';
  }
  if (code === 'user_already_exists' || code === 'email_exists') {
    return 'An account with this email already exists. Sign in, or reset the password.';
  }
  if (code === 'weak_password') {
    return 'Use a password of at least 8 characters.';
  }
  if (code === 'same_password') {
    return 'Choose a different password from the current one.';
  }
  const message = redactAuthText(error.message ?? '').slice(0, 240);
  if (!message) {
    return 'Something went wrong. Try again.';
  }
  return message;
}
