import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';

let cachedDockerBin: string | null = null;

export function resolveDockerBin(explicit?: string): string {
  if (explicit) return explicit;
  if (process.env.DOCKER) return process.env.DOCKER;
  if (cachedDockerBin) return cachedDockerBin;

  for (const candidate of [
    'docker',
    '/usr/bin/docker',
    '/usr/local/bin/docker',
    '/Applications/Docker.app/Contents/Resources/bin/docker',
  ]) {
    if (candidate.startsWith('/') && !fs.existsSync(candidate)) continue;
    try {
      execFileSync(candidate, ['--version'], { stdio: 'ignore' });
      cachedDockerBin = candidate;
      return candidate;
    } catch {
      // try next
    }
  }
  return 'docker';
}
