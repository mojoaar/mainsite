import { Cron } from 'croner';
import { runShareWorkerOnce } from './social-sharing';

type SchedulerGlobal = typeof globalThis & {
  __mainsiteSocialShareWorker?: Cron | null;
};

function schedulerGlobal(): SchedulerGlobal {
  return globalThis as SchedulerGlobal;
}

export function startSocialShareWorker(options?: {
  onError?: (error: unknown) => void;
}): { stop: () => void } | null {
  const globalState = schedulerGlobal();
  if (globalState.__mainsiteSocialShareWorker) {
    return { stop: stopSocialShareWorker };
  }
  const onError =
    options?.onError ??
    ((error: unknown) => {
      if (process.env.NODE_ENV !== 'test') {
        console.error(
          'social share worker failed:',
          error instanceof Error ? error.name : 'unknown',
        );
      }
    });
  try {
    const job = new Cron(
      '* * * * *',
      { timezone: 'UTC', protect: true },
      () => {
        void runShareWorkerOnce().catch(onError);
      },
    );
    globalState.__mainsiteSocialShareWorker = job;
    return { stop: stopSocialShareWorker };
  } catch (error) {
    onError(error);
    return null;
  }
}

export function stopSocialShareWorker(): void {
  const globalState = schedulerGlobal();
  const job = globalState.__mainsiteSocialShareWorker;
  if (job) job.stop();
  globalState.__mainsiteSocialShareWorker = null;
}
