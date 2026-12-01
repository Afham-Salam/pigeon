import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  AlertTriangle,
  Building,
  Globe,
  Info,
  Loader2,
  Mail,
  Power,
  PowerOff,
  Radio,
  RefreshCw,
  Zap,
} from 'lucide-react';
import { Button } from './ui/Button.js';
import { StatusChip } from './ui/StatusChip.js';
import { SourceLogo, getSourceDisplayName } from './ui/SourceLogo.js';
import { apiFetch } from '../api.js';

export interface SourceStatusItem {
  name: string;
  kind: 'api' | 'ats' | 'alert_email';
  enabled?: boolean;
  circuit_state: 'closed' | 'half-open' | 'open';
  failure_count: number;
  last_run: string | null;
  last_error: string | null;
  parser_empty_streak?: number | null;
  is_suspect?: boolean;
  untrusted?: boolean;
  boards_total?: number | null;
  boards_failed?: number | null;
  jobs_7d?: number;
  high_match_7d?: number;
}

interface Props {
  apiBase?: string;
}

type FilterKind = 'all' | 'alert_email' | 'ats' | 'api' | 'disabled';

export function SourcesView({ apiBase = '' }: Props): React.JSX.Element {
  const [sources, setSources] = useState<SourceStatusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);
  const [syncingGmail, setSyncingGmail] = useState(false);
  const [gmailFeedback, setGmailFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<FilterKind>('all');
  const [sourceSearch, setSourceSearch] = useState('');
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);
  const [resetting, setResetting] = useState(false);
  const [resettingParserSource, setResettingParserSource] = useState<string | null>(null);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);
  const [slugsBySource, setSlugsBySource] = useState<Record<string, string[]>>({});
  const [editingSlugSource, setEditingSlugSource] = useState<string | null>(null);
  const [slugInputText, setSlugInputText] = useState('');
  const [savingSlugs, setSavingSlugs] = useState(false);
  const [togglingSource, setTogglingSource] = useState<string | null>(null);

  const handleToggleSource = async (sourceName: string, nextEnabled: boolean) => {
    try {
      setTogglingSource(sourceName);
      setError(null);
      const res = await apiFetch(`${apiBase}/api/sources/enabled`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: sourceName, enabled: nextEnabled }),
      });
      if (!res.ok) {
        throw new Error(`Failed to update source (${res.status})`);
      }
      setSources((prev) =>
        prev.map((s) => (s.name === sourceName ? { ...s, enabled: nextEnabled } : s)),
      );
      setSyncFeedback(
        `${getSourceDisplayName(sourceName)} ${nextEnabled ? 'enabled' : 'disabled'}.`,
      );
      setTimeout(() => setSyncFeedback(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTogglingSource(null);
    }
  };

  const openCircuitsCount = useMemo(
    () => sources.filter((s) => s.circuit_state === 'open').length,
    [sources],
  );

  const handleResetParserHealth = async (sourceName: string) => {
    try {
      setResettingParserSource(sourceName);
      setError(null);
      setResetSuccess(null);
      const res = await apiFetch(`${apiBase}/api/sources/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: sourceName, reset_parser: true }),
      });
      if (!res.ok) {
        throw new Error(`Failed to reset parser warning (${res.status})`);
      }
      setResetSuccess(`Parser health warning cleared for ${getSourceDisplayName(sourceName)}.`);
      await loadSources();
      setTimeout(() => setResetSuccess(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResettingParserSource(null);
    }
  };

  const handleResetCircuits = async () => {
    try {
      setResetting(true);
      setError(null);
      setResetSuccess(null);
      const res = await apiFetch(`${apiBase}/api/sources/reset`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'all' }),
      });
      if (!res.ok) {
        throw new Error(`Failed to reset circuits (${res.status})`);
      }
      setResetSuccess('Tripped circuit breakers have been reset to closed.');
      await loadSources();
      setTimeout(() => setResetSuccess(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResetting(false);
    }
  };

  const handleSyncSources = async () => {
    try {
      setSyncing(true);
      setSyncFeedback(null);
      const res = await apiFetch(`${apiBase}/api/sources/sync`, { method: 'POST' });
      if (res.ok) {
        setSyncFeedback('Ingestion tasks enqueued for all sources! New jobs are being fetched.');
        setTimeout(() => setSyncFeedback(null), 5000);
      } else {
        setSyncFeedback('Failed to trigger ingestion.');
      }
    } catch {
      setSyncFeedback('Failed to trigger ingestion.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncGmailAlerts = async () => {
    try {
      setSyncingGmail(true);
      setGmailFeedback(null);
      const res = await apiFetch(`${apiBase}/api/alerts/sync`, { method: 'POST' });
      if (res.ok) {
        const json = (await res.json()) as {
          messagesFound?: number;
          messagesProcessed?: number;
          newJobs?: number;
          duplicates?: number;
        };
        const processed = json.messagesProcessed ?? 0;
        const newJobs = json.newJobs ?? 0;
        if (processed > 0) {
          setGmailFeedback(
            `Gmail alerts synced: ${processed} alert email(s) processed, ${newJobs} new jobs queued for scoring!`,
          );
        } else {
          setGmailFeedback(
            `Gmail checked: ${json.messagesFound ?? 0} matching alert email(s) found, 0 new unparsed emails.`,
          );
        }
        await loadSources();
        setTimeout(() => setGmailFeedback(null), 6000);
      } else {
        const errJson = await res.json().catch(() => ({}));
        setGmailFeedback(`Gmail sync failed: ${(errJson as { error?: string }).error || res.statusText}`);
        setTimeout(() => setGmailFeedback(null), 6000);
      }
    } catch (err) {
      setGmailFeedback(`Gmail sync error: ${err instanceof Error ? err.message : String(err)}`);
      setTimeout(() => setGmailFeedback(null), 6000);
    } finally {
      setSyncingGmail(false);
    }
  };

  const loadSources = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch(`${apiBase}/api/sources`);
      if (!res.ok) {
        throw new Error(`Failed to load sources (${res.status})`);
      }
      const data = (await res.json()) as { ok: boolean; sources: SourceStatusItem[] };
      setSources(data.sources || []);
      setLastRefreshed(new Date());

      try {
        const slugsRes = await apiFetch(`${apiBase}/api/sources/slugs`);
        if (slugsRes.ok) {
          const slugsData = (await slugsRes.json()) as {
            slugsBySource?: Record<string, string[]>;
          };
          if (slugsData.slugsBySource) {
            setSlugsBySource(slugsData.slugsBySource);
          }
        }
      } catch {
        // Non-blocking slug fetch
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [apiBase]);

  useEffect(() => {
    void loadSources();
  }, [loadSources]);

  const filteredSources = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    return sources.filter((s) => {
      if (selectedFilter === 'disabled') {
        if (s.enabled !== false) return false;
      } else if (selectedFilter !== 'all' && s.kind !== selectedFilter) {
        return false;
      }
      if (q && !s.name.toLowerCase().includes(q) && !getSourceDisplayName(s.name).toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [sources, selectedFilter, sourceSearch]);

  const counts = useMemo(
    () => ({
      all: sources.length,
      alert_email: sources.filter((s) => s.kind === 'alert_email').length,
      ats: sources.filter((s) => s.kind === 'ats').length,
      api: sources.filter((s) => s.kind === 'api').length,
      disabled: sources.filter((s) => s.enabled === false).length,
    }),
    [sources],
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-surface p-4 sm:p-5 rounded-[6px] border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Radio
              size={16}
              strokeWidth={1.5}
              className="text-fg-muted shrink-0"
              aria-hidden="true"
            />
            <h2 className="text-[16px] font-semibold text-fg">Job Sources & Ingestion Health</h2>
          </div>
          <p className="text-[13px] text-fg-muted mt-1">
            Monitor API connectors, ATS scrapers, circuit breaker states, and email alert parser
            health streaks.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2 self-start sm:self-auto shrink-0">
          {openCircuitsCount > 0 && (
            <Button
              variant="primary"
              size="sm"
              icon={Zap}
              loading={resetting}
              onClick={() => void handleResetCircuits()}
              className="w-full sm:w-auto"
            >
              {resetting ? 'Resetting...' : `Reset Tripped Circuits (${openCircuitsCount})`}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            loading={loading}
            onClick={() => void loadSources()}
            className="w-full sm:w-auto"
          >
            {loading ? 'Refreshing...' : 'Refresh Status'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon={Mail}
            loading={syncingGmail}
            onClick={() => void handleSyncGmailAlerts()}
            className="w-full sm:w-auto"
          >
            {syncingGmail ? 'Checking Gmail...' : 'Sync Gmail Alerts'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={syncing}
            onClick={() => void handleSyncSources()}
            className="w-full sm:w-auto"
          >
            Fetch Jobs Now
          </Button>
          {lastRefreshed && (
            <span className="text-[11px] text-fg-muted font-mono hidden sm:inline">
              Updated {lastRefreshed.toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {resetSuccess && (
        <div className="p-3 bg-state-success-bg border border-state-success-border text-state-success-fg text-[13px] rounded-[6px]">
          {resetSuccess}
        </div>
      )}

      {syncFeedback && (
        <div className="bg-state-ok-bg border border-state-ok-border text-state-ok-fg p-3 rounded-[6px] text-[13px] flex items-center justify-between">
          <span>{syncFeedback}</span>
        </div>
      )}

      {gmailFeedback && (
        <div className="bg-surface border border-accent/40 text-fg p-3 rounded-[6px] text-[13px] flex items-center justify-between">
          <span>{gmailFeedback}</span>
          <button
            type="button"
            onClick={() => setGmailFeedback(null)}
            className="text-fg-muted hover:text-fg text-[12px] ml-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Safety & Portal Policy Notice */}
      <div className="bg-surface-subtle border border-border rounded-[6px] p-4 flex items-start gap-3 text-[13px]">
        <Info
          size={16}
          className="text-accent shrink-0 mt-0.5"
          strokeWidth={1.5}
          aria-hidden="true"
        />
        <div className="space-y-1 text-fg-muted leading-relaxed">
          <p>
            <strong className="text-fg font-medium">
              How Job Portals (LinkedIn, Indeed, Naukri, Wellfound, Otta, ZipRecruiter, etc.) Work:
            </strong>{' '}
            Pigeon never scrapes login-walled job portals or simulates user sessions. Instead,
            Pigeon ingests portal jobs by parsing inbound job alert emails forwarded to your Pigeon
            alert address.
          </p>
          <p>
            Portal jobs are always routed to{' '}
            <strong className="text-fg font-medium">Manual Apply</strong> for secure, one-click
            manual submission.
          </p>
        </div>
      </div>

      {/* India & UAE Job Portals Guide */}
      <div className="bg-surface p-4 sm:p-5 rounded-[6px] border border-border space-y-3">
        <div className="flex items-center gap-2">
          <Globe size={16} strokeWidth={1.5} className="text-accent shrink-0" aria-hidden="true" />
          <h3 className="text-[14px] font-semibold text-fg">India & UAE Job Portals & Opportunities</h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-[12px] text-fg-muted">
          <div className="p-3 bg-surface-subtle rounded-[6px] border border-border-subtle space-y-1.5">
            <div className="font-semibold text-fg flex items-center gap-1.5">
              <Mail size={13} className="text-accent" aria-hidden="true" />
              <span>Email Alert Ingestion (India & UAE)</span>
            </div>
            <p className="leading-relaxed">
              <strong>Naukri, Instahyre, Foundit, LinkedIn & Indeed</strong> alert digests are parsed automatically. Set up daily job alerts for your target roles in Bengaluru, Mumbai, Dubai, or UAE and forward them to your Pigeon email.
            </p>
          </div>
          <div className="p-3 bg-surface-subtle rounded-[6px] border border-border-subtle space-y-1.5">
            <div className="font-semibold text-fg flex items-center gap-1.5">
              <Building size={13} className="text-accent" aria-hidden="true" />
              <span>Top Tech ATS Connectors</span>
            </div>
            <p className="leading-relaxed">
              Pigeon queries public ATS endpoints directly for leading tech firms in India (e.g. <strong>Meesho</strong> on Lever) and the UAE (e.g. <strong>Careem</strong> on Greenhouse). More company slugs can be enabled at any time.
            </p>
          </div>
          <div className="p-3 bg-surface-subtle rounded-[6px] border border-border-subtle space-y-1.5">
            <div className="font-semibold text-fg flex items-center gap-1.5">
              <Zap size={13} className="text-accent" aria-hidden="true" />
              <span>Adzuna India Public API</span>
            </div>
            <p className="leading-relaxed">
              Adzuna provides an official public search API for jobs across India (<code className="font-mono text-[11px]">/jobs/in</code>). Add free API credentials in Settings &gt; Integrations to enable automatic syncing.
            </p>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none">
          {(
            [
              { id: 'all', label: 'All Sources', count: counts.all },
              { id: 'alert_email', label: 'Alert Emails', count: counts.alert_email },
              { id: 'ats', label: 'ATS Endpoints', count: counts.ats },
              { id: 'api', label: 'Job APIs & Feeds', count: counts.api },
              { id: 'disabled', label: 'Disabled', count: counts.disabled },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedFilter(tab.id)}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] transition-colors cursor-pointer inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap ${
                selectedFilter === tab.id
                  ? 'bg-accent/10 text-accent border border-accent/30'
                  : 'text-fg-muted hover:text-fg hover:bg-surface-subtle border border-transparent'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[11px]">({tab.count})</span>
            </button>
          ))}
        </div>

        <input
          type="text"
          aria-label="Filter sources by name"
          placeholder="Filter sources..."
          value={sourceSearch}
          onChange={(e) => setSourceSearch(e.target.value)}
          className="text-[12px] px-3 py-1.5 rounded-[6px] border border-border bg-surface text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:w-48"
        />
      </div>

      {loading && sources.length === 0 ? (
        <div className="p-12 text-center text-[13px] text-fg-muted flex items-center justify-center gap-2">
          <Loader2 className="animate-spin shrink-0" size={16} aria-hidden="true" />
          <span>Loading sources...</span>
        </div>
      ) : error ? (
        <div className="p-4 bg-state-danger-bg text-state-danger-fg text-[13px] rounded-[6px] border border-state-danger-border">
          {error}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {filteredSources.map((src) => {
            const isEnabled = src.enabled !== false;
            const isSuspect = Boolean(src.is_suspect || (src.parser_empty_streak ?? 0) >= 3);

            return (
              <div
                key={src.name}
                className={`rounded-[6px] border p-5 space-y-3 transition-colors ${
                  !isEnabled
                    ? 'bg-surface-subtle/50 border-border opacity-80'
                    : isSuspect
                      ? 'bg-surface border-state-warn-border ring-1 ring-state-warn-border'
                      : src.circuit_state === 'open'
                        ? 'bg-surface border-state-danger-border ring-1 ring-state-danger-border'
                        : 'bg-surface border-border'
                }`}
              >
                {/* Header line */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <SourceLogo source={src.name} size="md" />
                    <div>
                      <h3 className="font-semibold text-[14px] text-fg leading-tight">
                        {getSourceDisplayName(src.name)}
                      </h3>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-[11px] font-mono text-fg-muted uppercase">
                          {src.kind === 'alert_email'
                            ? 'Alert Email'
                            : src.kind === 'ats'
                              ? 'ATS Endpoint'
                              : 'Job API / Feed'}
                        </span>
                        <span className="text-[11px] font-mono text-fg-muted">({src.name})</span>
                      </div>
                    </div>
                  </div>
                  {isEnabled ? (
                    <StatusChip
                      status={src.circuit_state}
                      label={`Circuit: ${src.circuit_state}`}
                      size="sm"
                    />
                  ) : (
                    <StatusChip variant="unknown" label="Disabled" size="sm" />
                  )}
                </div>

                {/* Parser Health Warning Banner */}
                {isSuspect && (
                  <div className="p-2.5 bg-state-warn-bg border border-state-warn-border rounded-[4px] text-state-warn-fg text-[12px] space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle
                          size={14}
                          strokeWidth={1.5}
                          className="shrink-0"
                          aria-hidden="true"
                        />
                        <span>Parser Suspect Warning</span>
                      </div>
                      <Button
                        variant="secondary"
                        size="xs"
                        loading={resettingParserSource === src.name}
                        onClick={() => handleResetParserHealth(src.name)}
                      >
                        Reset Warning
                      </Button>
                    </div>
                    <p className="text-state-warn-fg/90">
                      {src.parser_empty_streak} consecutive emails yielded 0 jobs. Portal HTML
                      structure may have changed.
                    </p>
                  </div>
                )}

                {/* Metrics */}
                <div className="space-y-1.5 text-[12px] text-fg border-t border-border-subtle pt-3">
                  <div className="flex justify-between">
                    <span className="text-fg-muted">Failures:</span>
                    <span className="font-mono tabular-nums font-semibold text-fg">
                      {src.failure_count}
                    </span>
                  </div>

                  {src.boards_total !== undefined &&
                    src.boards_total !== null &&
                    src.boards_total > 0 && (
                      <div className="flex justify-between">
                        <span className="text-fg-muted">Boards:</span>
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            src.boards_failed ? 'text-state-warn-fg' : 'text-fg'
                          }`}
                        >
                          {src.boards_failed ?? 0} of {src.boards_total} boards failed
                        </span>
                      </div>
                    )}

                  <div className="flex justify-between">
                    <span className="text-fg-muted">Last Run:</span>
                    <span className="font-mono tabular-nums text-fg-muted">
                      {src.last_run ? new Date(src.last_run).toLocaleString() : 'Never'}
                    </span>
                  </div>

                  {src.jobs_7d !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-fg-muted">7d Yield:</span>
                      <span className="font-mono tabular-nums text-fg">
                        {src.jobs_7d} jobs ({src.high_match_7d ?? 0} ≥65)
                      </span>
                    </div>
                  )}

                  {src.last_error && (
                    <div className="pt-1">
                      <span className="text-state-danger-fg text-[11px] font-mono break-all line-clamp-2">
                        {src.last_error}
                      </span>
                    </div>
                  )}

                  {src.kind === 'ats' && (
                    <div className="pt-2 border-t border-border-subtle space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-fg-muted text-[11px]">
                          Slugs ({(slugsBySource[src.name] || []).length}):{' '}
                          <span className="font-mono text-fg">
                            {(slugsBySource[src.name] || []).join(', ') || 'None'}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (editingSlugSource === src.name) {
                              setEditingSlugSource(null);
                            } else {
                              setEditingSlugSource(src.name);
                              setSlugInputText((slugsBySource[src.name] || []).join(', '));
                            }
                          }}
                          className="text-[11px] font-medium text-accent hover:underline cursor-pointer shrink-0"
                        >
                          {editingSlugSource === src.name ? 'Cancel' : 'Edit Slugs'}
                        </button>
                      </div>

                      {editingSlugSource === src.name && (
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            aria-label={`Company slugs for ${src.name}`}
                            value={slugInputText}
                            onChange={(e) => setSlugInputText(e.target.value)}
                            placeholder="e.g. stripe, linear, careem"
                            className="w-full text-[12px] font-mono px-2.5 py-1 rounded-[4px] border border-border bg-surface text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          />
                          <div className="flex justify-end">
                            <Button
                              variant="primary"
                              size="xs"
                              loading={savingSlugs}
                              onClick={async () => {
                                try {
                                  setSavingSlugs(true);
                                  const slugs = slugInputText
                                    .split(',')
                                    .map((s) => s.trim())
                                    .filter(Boolean);
                                  const res = await apiFetch(`${apiBase}/api/sources/slugs`, {
                                    method: 'PUT',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ source: src.name, slugs }),
                                  });
                                  if (!res.ok) {
                                    throw new Error(`Failed to save slugs (${res.status})`);
                                  }
                                  const json = (await res.json()) as { slugs: string[] };
                                  setSlugsBySource((prev) => ({
                                    ...prev,
                                    [src.name]: json.slugs,
                                  }));
                                  setEditingSlugSource(null);
                                  setSyncFeedback(`Saved ${json.slugs.length} slug(s) for ${src.name}.`);
                                  setTimeout(() => setSyncFeedback(null), 4000);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : String(err));
                                } finally {
                                  setSavingSlugs(false);
                                }
                              }}
                            >
                              Save Slugs
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-border-subtle flex items-center justify-between gap-2">
                    <span className="text-[11px] text-fg-muted">
                      {isEnabled ? 'Active in sync' : 'Disabled — skipped on sync'}
                    </span>
                    <Button
                      variant={isEnabled ? 'secondary' : 'primary'}
                      size="xs"
                      icon={isEnabled ? PowerOff : Power}
                      loading={togglingSource === src.name}
                      aria-label={
                        isEnabled
                          ? `Disable ${getSourceDisplayName(src.name)}`
                          : `Enable ${getSourceDisplayName(src.name)}`
                      }
                      onClick={() => void handleToggleSource(src.name, !isEnabled)}
                    >
                      {isEnabled ? 'Disable' : 'Enable'}
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
