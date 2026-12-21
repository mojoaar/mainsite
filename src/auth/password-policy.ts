export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 256;
// Usernames share a hard bound with login so a bootstrapped admin can always
// sign in: login rejects longer usernames before the database lookup.
export const USERNAME_MAX_LENGTH = 256;

export function passwordPolicyError(password: string): string | null {
  if (password.trim().length === 0) {
    return 'Password cannot be blank.';
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (password.length > PASSWORD_MAX_LENGTH) {
    return `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`;
  }
  return null;
}
