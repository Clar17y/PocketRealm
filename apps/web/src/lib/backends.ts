export interface Backend {
  name: string;
  /** Hostname of the website that talks to this backend. */
  host: string;
  /** Unset for the backend behind NEXT_PUBLIC_API_URL. */
  apiUrl?: string;
}

/** All backends serve the same characters from the same database. */
export const BACKENDS: readonly Backend[] = [
  { name: 'TypeScript', host: 'www.pocketrealm.gg' },
  { name: 'Rattle', host: 'rattle.pocketrealm.gg', apiUrl: 'https://api-rattle.pocketrealm.gg' },
  { name: 'Blood', host: 'blood.pocketrealm.gg', apiUrl: 'https://api-blood.pocketrealm.gg' },
];

export function findBackend(hostname: string): Backend | undefined {
  return BACKENDS.find((backend) => backend.host === hostname);
}
