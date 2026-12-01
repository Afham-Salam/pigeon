import type { D1LikeDatabase } from '../state-machine.js';
import type { KVNamespaceLike } from './types.js';
import { ALL_SOURCES } from './adapters/index.js';
import { computeDedupeKey } from './dedupe.js';
import { extractContactEmail } from './email-extractor.js';
import { checkCircuit, recordRunSuccess, recordRunFailure } from './circuit-breaker.js';

export const DEFAULT_ENABLED_SOURCES = [
  'adzuna',
  'remoteok',
  'remotive',
  'weworkremotely',
  'hiring_hn',
  'greenhouse',
  'lever',
  'ashby',
  'smartrecruiters',
  'workable',
  'breezy',
  'bamboohr',
  'recruitee',
  'himalayas',
  'jobicy',
  'workingnomads',
];

export const SOURCES_ENABLED_KV_KEY = 'sources:enabled';
export const SOURCES_DISABLED_KV_KEY = 'sources:disabled';

async function getConfiguredEnabledSources(kv?: KVNamespaceLike): Promise<string[] | null> {
  if (!kv) return null;
  const raw = await kv.get(SOURCES_ENABLED_KV_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from(new Set(parsed.map(String).map((s) => s.trim()).filter(Boolean)));
    }
  } catch {
    const list = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length > 0) return Array.from(new Set(list));
  }
  return null;
}

export async function getDisabledSources(kv?: KVNamespaceLike): Promise<string[]> {
  if (!kv) return [];
  const raw = await kv.get(SOURCES_DISABLED_KV_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return Array.from(new Set(parsed.map(String).map((s) => s.trim()).filter(Boolean)));
    }
  } catch {
    return Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    );
  }
  return [];
}

export async function isSourceDisabled(
  sourceName: string,
  kv?: KVNamespaceLike,
): Promise<boolean> {
  if (!kv) return false;
  const disabled = await getDisabledSources(kv);
  return disabled.includes(sourceName);
}

export async function setSourceEnabled(
  kv: KVNamespaceLike,
  sourceName: string,
  enabled: boolean,
): Promise<{ source: string; enabled: boolean; disabledSources: string[] }> {
  const disabled = new Set(await getDisabledSources(kv));
  if (enabled) {
    disabled.delete(sourceName);
    const configured = await getConfiguredEnabledSources(kv);
    if (configured !== null && sourceName in ALL_SOURCES && !configured.includes(sourceName)) {
      await kv.put(SOURCES_ENABLED_KV_KEY, JSON.stringify([...configured, sourceName]));
    }
  } else {
    disabled.add(sourceName);
  }
  const disabledList = Array.from(disabled).sort();
  await kv.put(SOURCES_DISABLED_KV_KEY, JSON.stringify(disabledList));
  return { source: sourceName, enabled, disabledSources: disabledList };
}

export async function getEnabledSources(kv?: KVNamespaceLike): Promise<string[]> {
  const configured = await getConfiguredEnabledSources(kv);
  const base = configured ?? DEFAULT_ENABLED_SOURCES;
  const disabled = new Set(await getDisabledSources(kv));
  return base.filter((s) => !disabled.has(s));
}

export interface IngestOptions {
  db: D1LikeDatabase;
  kv?: KVNamespaceLike | undefined;
  secrets?:
    | {
        ADZUNA_APP_ID?: string | undefined;
        ADZUNA_APP_KEY?: string | undefined;
        [key: string]: string | undefined;
      }
    | undefined;
  userAgent?: string | undefined;
  fetchFn?: typeof fetch | undefined;
  delayFn?: ((ms: number) => Promise<void>) | undefined;
  now?: number | undefined;
  slugs?: string[] | undefined;
}

export interface IngestResult {
  source: string;
  skipped: boolean;
  skipReason?: string | undefined;
  fetched: number;
  newJobs: number;
  duplicates: number;
  failed: number;
  isHalfOpenTrial: boolean;
  boards_total?: number | undefined;
  boards_failed?: number | undefined;
  failed_boards?: string[] | undefined;
}

function extractRawApplyUrl(raw: Record<string, unknown>): string | null {
  const candidate =
    raw['absolute_url'] ||
    raw['url'] ||
    raw['link'] ||
    raw['hostedUrl'] ||
    raw['jobUrl'] ||
    raw['redirect_url'] ||
    raw['careers_url'] ||
    raw['applicationLink'];
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null;
}

/**
 * Executes the ingestion pipeline for a given job source:
 * 1. Verifies circuit breaker state in source_state.
 * 2. Fetches raw jobs using the adapter.
 * 3. Normalizes jobs and extracts contact emails with strict regex.
 * 4. Computes deterministic dedupe_key and inserts new jobs into D1.
 * 5. Ignores duplicates and records per-source stats in events.
 * 6. Tags jobs ingested during half_open trial runs for manual review.
 */
export async function ingestSource(
  sourceName: string,
  options: IngestOptions,
): Promise<IngestResult> {
  const nowMs = options.now ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // 0. Respect disabled source toggle
  if (options.kv && (await isSourceDisabled(sourceName, options.kv))) {
    return {
      source: sourceName,
      skipped: true,
      skipReason: 'source_disabled',
      fetched: 0,
      newJobs: 0,
      duplicates: 0,
      failed: 0,
      isHalfOpenTrial: false,
    };
  }

  // 1. Check circuit breaker state
  const circuit = await checkCircuit(sourceName, options.db, nowMs);
  if (!circuit.canRun) {
    return {
      source: sourceName,
      skipped: true,
      skipReason: circuit.reason,
      fetched: 0,
      newJobs: 0,
      duplicates: 0,
      failed: 0,
      isHalfOpenTrial: false,
    };
  }

  const adapter = ALL_SOURCES[sourceName];
  if (!adapter) {
    throw new Error(`Unknown job source: '${sourceName}'`);
  }

  // 2. Fetch raw jobs
  let rawJobs;
  try {
    rawJobs = await adapter.fetch({
      userAgent: options.userAgent,
      kv: options.kv,
      secrets: options.secrets,
      fetchFn: options.fetchFn,
      delayFn: options.delayFn,
      slugs: options.slugs,
    });
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    await recordRunFailure(sourceName, options.db, error, circuit.isHalfOpenTrial, nowIso);
    throw error;
  }

  // 3. Normalize & ingest (check only the apply_urls returned by this batch via indexed IN chunks
  // to skip heavy HTML/regex normalization on known duplicates without full-scanning the jobs table)
  const existingApplyUrls = new Set<string>();
  const batchUrls = Array.from(
    new Set(
      rawJobs
        .map((r) => extractRawApplyUrl(r as Record<string, unknown>))
        .filter((u): u is string => u !== null),
    ),
  );

  if (batchUrls.length > 0) {
    try {
      const CHUNK_SIZE = 50;
      for (let i = 0; i < batchUrls.length; i += CHUNK_SIZE) {
        const chunk = batchUrls.slice(i, i + CHUNK_SIZE);
        const placeholders = chunk.map(() => '?').join(', ');
        const existingRows = await options.db
          .prepare(`SELECT apply_url FROM jobs WHERE source = ? AND apply_url IN (${placeholders})`)
          .bind(sourceName, ...chunk)
          .all<{ apply_url: string }>();
        for (const row of existingRows?.results ?? []) {
          if (row.apply_url) existingApplyUrls.add(row.apply_url);
        }
      }
    } catch {
      // Fallback to per-row dedupe_key check when DB mock does not support IN queries
    }
  }

  let newJobs = 0;
  let duplicates = 0;
  let failed = 0;

  for (const raw of rawJobs) {
    try {
      if (existingApplyUrls.size > 0) {
        const rawUrl = extractRawApplyUrl(raw as Record<string, unknown>);
        if (rawUrl && existingApplyUrls.has(rawUrl)) {
          duplicates++;
          continue;
        }
      }

      const normalized = adapter.normalize(raw);

      // Compute dedupe_key = SHA256(company_normalized + normalized title + location bucket)
      const dedupeKey = await computeDedupeKey(
        normalized.company,
        normalized.title,
        normalized.location,
        normalized.remote,
        normalized.apply_url || normalized.source_job_id,
      );

      // Check if job already exists in D1
      const existing = await options.db
        .prepare(`SELECT id FROM jobs WHERE dedupe_key = ?`)
        .bind(dedupeKey)
        .first<{ id: string }>();

      if (existing) {
        duplicates++;
        continue;
      }

      // Extract contact email from description if not yet found (after dedupe to avoid redundant regex work)
      if (!normalized.contact_email) {
        const email = extractContactEmail(normalized.description);
        if (email) {
          normalized.contact_email = email;
          normalized.contact_source = 'posting';
        }
      }

      const jobId = crypto.randomUUID();
      const routeReason = circuit.isHalfOpenTrial ? 'half_open_trial' : null;

      await options.db
        .prepare(
          `INSERT INTO jobs (
            id, dedupe_key, source, source_kind, source_job_id,
            title, company, company_normalized, location, remote,
            salary_min, salary_max, currency, salary_raw,
            description, apply_url, contact_email, contact_source,
            posted_at, fetched_at, status, route_reason, untrusted, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          jobId,
          dedupeKey,
          normalized.source,
          normalized.source_kind,
          normalized.source_job_id,
          normalized.title,
          normalized.company,
          normalized.company_normalized,
          normalized.location,
          normalized.remote ? 1 : 0,
          normalized.salary_min,
          normalized.salary_max,
          normalized.currency,
          normalized.salary_raw,
          normalized.description,
          normalized.apply_url,
          normalized.contact_email,
          normalized.contact_source,
          normalized.posted_at,
          nowIso,
          'new',
          routeReason,
          normalized.untrusted ? 1 : 0,
          nowIso,
        )
        .run();

      newJobs++;
    } catch {
      failed++;
    }
  }

  // 4. Record per-source stats (fetched, new, duplicate, failed) in events
  const slugStats = (
    rawJobs as {
      slugStats?: { total: number; failed: number; failedSlugs: string[] };
    }
  ).slugStats;

  const runPayload: Record<string, unknown> = {
    source: sourceName,
    fetched: rawJobs.length,
    new: newJobs,
    duplicate: duplicates,
    failed,
    half_open_trial: circuit.isHalfOpenTrial,
  };

  if (slugStats) {
    runPayload.boards_total = slugStats.total;
    runPayload.boards_failed = slugStats.failed;
    runPayload.failed_boards = slugStats.failedSlugs;
  }

  await options.db
    .prepare(
      `INSERT INTO events (id, entity, entity_id, type, payload, created_at) VALUES (?, 'source', ?, 'source_run', ?, ?)`,
    )
    .bind(crypto.randomUUID(), sourceName, JSON.stringify(runPayload), nowIso)
    .run();

  // 5. Record run success
  await recordRunSuccess(sourceName, options.db, circuit.isHalfOpenTrial, nowIso);

  return {
    source: sourceName,
    skipped: false,
    fetched: rawJobs.length,
    newJobs,
    duplicates,
    failed,
    isHalfOpenTrial: circuit.isHalfOpenTrial,
    boards_total: slugStats?.total,
    boards_failed: slugStats?.failed,
    failed_boards: slugStats?.failedSlugs,
  };
}
