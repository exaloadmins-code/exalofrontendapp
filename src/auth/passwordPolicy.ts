/** Approved minimum password length for parent accounts. */
export const MIN_PASSWORD_LENGTH = 8;

export const MAX_DISPLAY_NAME_LENGTH = 100;

export function normalizeDisplayName(value: string): string | null {
  const cleaned = value.trim();
  if (!cleaned || cleaned.length > MAX_DISPLAY_NAME_LENGTH) {
    return null;
  }
  return cleaned;
}

export function displayNameError(value: string): string | null {
  const cleaned = value.trim();
  if (!cleaned) {
    return 'Enter your name.';
  }
  if (cleaned.length > MAX_DISPLAY_NAME_LENGTH) {
    return 'Name must be at most 100 characters.';
  }
  return null;
}

export function passwordError(value: string): string | null {
  if (!value) {
    return 'Enter a password.';
  }
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return null;
}

export function passwordConfirmationError(password: string, confirmation: string): string | null {
  const lengthError = passwordError(password);
  if (lengthError) {
    return lengthError;
  }
  if (password !== confirmation) {
    return 'Passwords do not match.';
  }
  return null;
}

export type RegistrationInput = {
  displayName: string;
  email: string;
  password: string;
  confirmation: string;
  emailValid: boolean;
};

export function registrationErrors(input: RegistrationInput): {
  displayName: string | null;
  email: string | null;
  password: string | null;
  confirmation: string | null;
} {
  return {
    displayName: displayNameError(input.displayName),
    email: input.emailValid ? null : 'Enter a valid email address.',
    password: passwordError(input.password),
    confirmation:
      passwordError(input.password) == null && input.password !== input.confirmation
        ? 'Passwords do not match.'
        : null,
  };
}

export function hasRegistrationErrors(
  errors: ReturnType<typeof registrationErrors>,
): boolean {
  return Boolean(errors.displayName || errors.email || errors.password || errors.confirmation);
}
