import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { SourcesView } from './SourcesView.js';

// @ts-expect-error global IS_REACT_ACT_ENVIRONMENT flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('SourcesView Component', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root && container) {
      act(() => {
        root?.unmount();
      });
      container.remove();
    }
    vi.restoreAllMocks();
  });

  it('allows disabling and re-enabling sources and filtering by Disabled tab', async () => {
    const putCalls: Array<{ url: string; body: string }> = [];

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/sources')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              sources: [
                {
                  name: 'remoteok',
                  kind: 'api',
                  enabled: true,
                  circuit_state: 'closed',
                  failure_count: 0,
                  last_run: null,
                  last_error: null,
                  jobs_7d: 5,
                  high_match_7d: 2,
                },
                {
                  name: 'linkedin',
                  kind: 'alert_email',
                  enabled: true,
                  circuit_state: 'closed',
                  failure_count: 0,
                  last_run: null,
                  last_error: null,
                  jobs_7d: 3,
                  high_match_7d: 1,
                },
              ],
            }),
          ),
        );
      }
      if (url.endsWith('/api/sources/slugs')) {
        return Promise.resolve(new Response(JSON.stringify({ ok: true, slugsBySource: {} })));
      }
      if (url.endsWith('/api/sources/enabled') && init?.method === 'PUT') {
        const body = String(init.body || '');
        putCalls.push({ url, body });
        const parsed = JSON.parse(body) as { source: string; enabled: boolean };
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ok: true,
              source: parsed.source,
              enabled: parsed.enabled,
              disabledSources: parsed.enabled ? [] : [parsed.source],
            }),
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<SourcesView />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(container?.textContent).toContain('All Sources(2)');
    expect(container?.textContent).toContain('Disabled(0)');

    // Click Disable on RemoteOK
    const disableRemoteOkBtn = container?.querySelector(
      'button[aria-label="Disable RemoteOK"]',
    ) as HTMLButtonElement | null;
    expect(disableRemoteOkBtn).not.toBeNull();

    await act(async () => {
      disableRemoteOkBtn?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(putCalls).toContainEqual({
      url: '/api/sources/enabled',
      body: JSON.stringify({ source: 'remoteok', enabled: false }),
    });
    expect(container?.textContent).toContain('Disabled(1)');
    expect(container?.textContent).toContain('RemoteOK disabled.');

    // Switch to Disabled tab and confirm only RemoteOK is listed
    const disabledTab = Array.from(container?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('Disabled(1)'),
    );
    expect(disabledTab).toBeDefined();

    await act(async () => {
      disabledTab?.click();
    });

    expect(container?.textContent).toContain('RemoteOK');
    expect(container?.textContent).not.toContain('(linkedin)');
    expect(container?.querySelector('button[aria-label="Disable LinkedIn"]')).toBeNull();

    // Re-enable RemoteOK from Disabled tab
    const enableRemoteOkBtn = container?.querySelector(
      'button[aria-label="Enable RemoteOK"]',
    ) as HTMLButtonElement | null;
    expect(enableRemoteOkBtn).not.toBeNull();

    await act(async () => {
      enableRemoteOkBtn?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(putCalls).toContainEqual({
      url: '/api/sources/enabled',
      body: JSON.stringify({ source: 'remoteok', enabled: true }),
    });
    expect(container?.textContent).toContain('Disabled(0)');
    expect(container?.textContent).toContain('RemoteOK enabled.');
  });
});
