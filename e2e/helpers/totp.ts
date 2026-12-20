import { generate } from 'otplib';

export const TOTP_PERIOD_SECONDS = 30;

export function totpStep(epochSeconds = Math.floor(Date.now() / 1000)): number {
  return Math.floor(epochSeconds / TOTP_PERIOD_SECONDS);
}

export async function totpCodeForStep(
  secret: string,
  step: number,
): Promise<string> {
  return generate({ secret, epoch: step * TOTP_PERIOD_SECONDS });
}

export async function freshTotpCode(
  secret: string,
  options: { afterStep?: number; minRemainingMs?: number } = {},
): Promise<{ code: string; step: number }> {
  const afterStep = options.afterStep ?? -1;
  const minRemainingMs = options.minRemainingMs ?? 10000;
  const periodMs = TOTP_PERIOD_SECONDS * 1000;

  for (;;) {
    const now = Date.now();
    const step = Math.floor(now / periodMs);
    const remaining = periodMs - (now % periodMs);
    if (step > afterStep && remaining >= minRemainingMs) {
      return { code: await totpCodeForStep(secret, step), step };
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}
