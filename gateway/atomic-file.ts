import { rename } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const transientWindowsErrors = new Set(['EPERM', 'EACCES', 'EBUSY']);
const retryDelays = [20, 40, 80, 160, 320];

export async function renameWithRetry(
  source: string,
  destination: string,
  renameFile: typeof rename = rename,
  platform = process.platform,
) {
  for (let attempt = 0; ; attempt++) {
    try {
      await renameFile(source, destination);
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      const wait = platform === 'win32' && code && transientWindowsErrors.has(code) ? retryDelays[attempt] : undefined;
      if (wait === undefined) throw error;
      await delay(wait);
    }
  }
}
