import { createClient } from '@supabase/supabase-js';
import type { HealthIngestDb } from '@/lib/healthIngest';

function defaultDb(): HealthIngestDb {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
  ) as unknown as HealthIngestDb;
}

let clientFactory: () => HealthIngestDb = defaultDb;

/** Tests inject a fake client so the route can run without a database. */
export function setHealthIngestClientForTests(next: (() => HealthIngestDb) | null) {
  clientFactory = next ?? defaultDb;
}

export function healthIngestDb(): HealthIngestDb {
  return clientFactory();
}
