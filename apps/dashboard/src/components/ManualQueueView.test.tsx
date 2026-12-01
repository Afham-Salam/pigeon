import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ManualQueueView } from './ManualQueueView.js';
import type { ManualQueueResponse, ManualKit } from '@pigeon/shared';

// Suppress React 19 test environment warning
// @ts-expect-error global IS_REACT_ACT_ENVIRONMENT flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('ManualQueueView Component', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  const mockQueueResponse: ManualQueueResponse & { ok: boolean } = {
    ok: true,
    items: [
      {
        application_id: 'app-focus-1',
        job_id: 'job-1',
        channel: 'manual',
        status: 'manual_pending',
        title: 'Senior Systems Architect',
        company: 'Cloudflare',
        company_normalized: 'cloudflare',
        source: 'greenhouse',
        location: 'Remote',
        remote: true,
        salary_raw: '$180,000 - $220,000',
        salary_min: 180000,
        salary_max: 220000,
        currency: 'USD',
        match_score: 95,
        apply_route: 'manual_portal',
        route_reason: 'NO_EMAIL_FORM',
        route_reason_explained: 'No contact email in posting; apply via portal form',
        posted_at: new Date().toISOString(),
        fetched_at: new Date().toISOString(),
        snoozed_until: null,
        may_be_closed: false,
        applied_before_warning: false,
        untrusted: false,
        needs_attention: false,
        notes: null,
        validator_errors: null,
      },
      {
        application_id: 'app-attention-2',
        job_id: 'job-2',
        channel: 'manual',
        status: 'needs_review',
        title: 'Backend Engineer',
        company: 'Suspicious Corp',
        company_normalized: 'suspicious corp',
        source: 'ashby',
        location: 'New York, NY',
        remote: false,
        salary_raw: null,
        salary_min: null,
        salary_max: null,
        currency: null,
        match_score: 82,
        apply_route: 'manual_review',
        route_reason: 'RED_FLAGS',
        route_reason_explained: 'Posting contains potential scam or fee red flags',
        posted_at: new Date().toISOString(),
        fetched_at: new Date().toISOString(),
        snoozed_until: null,
        may_be_closed: false,
        applied_before_warning: false,
        untrusted: true,
        needs_attention: true,
        notes: null,
        validator_errors: null,
      },
    ],
    todays_focus: [
      {
        application_id: 'app-focus-1',
        job_id: 'job-1',
        channel: 'manual',
        status: 'manual_pending',
        title: 'Senior Systems Architect',
        company: 'Cloudflare',
        company_normalized: 'cloudflare',
        source: 'greenhouse',
        location: 'Remote',
        remote: true,
        salary_raw: '$180,000 - $220,000',
        salary_min: 180000,
        salary_max: 220000,
        currency: 'USD',
        match_score: 95,
        apply_route: 'manual_portal',
        route_reason: 'NO_EMAIL_FORM',
        route_reason_explained: 'No contact email in posting; apply via portal form',
        posted_at: new Date().toISOString(),
        fetched_at: new Date().toISOString(),
        snoozed_until: null,
        may_be_closed: false,
        applied_before_warning: false,
        untrusted: false,
        needs_attention: false,
        notes: null,
        validator_errors: null,
      },
    ],
    needs_attention: [
      {
        application_id: 'app-attention-2',
        job_id: 'job-2',
        channel: 'manual',
        status: 'needs_review',
        title: 'Backend Engineer',
        company: 'Suspicious Corp',
        company_normalized: 'suspicious corp',
        source: 'ashby',
        location: 'New York, NY',
        remote: false,
        salary_raw: null,
        salary_min: null,
        salary_max: null,
        currency: null,
        match_score: 82,
        apply_route: 'manual_review',
        route_reason: 'RED_FLAGS',
        route_reason_explained: 'Posting contains potential scam or fee red flags',
        posted_at: new Date().toISOString(),
        fetched_at: new Date().toISOString(),
        snoozed_until: null,
        may_be_closed: false,
        applied_before_warning: false,
        untrusted: true,
        needs_attention: true,
        notes: null,
        validator_errors: null,
      },
    ],
    counts: {
      total: 2,
      manual_pending: 1,
      needs_review: 1,
      snoozed: 0,
    },
  };

  const mockKitResponse: { ok: boolean; kit: ManualKit } = {
    ok: true,
    kit: {
      id: 'app-focus-1',
      job_id: 'job-1',
      title: 'Senior Systems Architect',
      company: 'Cloudflare',
      source: 'greenhouse',
      location: 'Remote',
      salary: '$180,000 - $220,000',
      posted_at: new Date().toISOString(),
      apply_url: 'https://boards.greenhouse.io/cloudflare/jobs/12345',
      apply_domain: 'boards.greenhouse.io',
      match_score: 95,
      matched_skills: ['TypeScript', 'Cloudflare Workers'],
      missing_skills: ['Rust'],
      red_flags: [],
      route_reason: 'NO_EMAIL_FORM',
      route_reason_explained: 'No contact email in posting; apply via portal form',
      untrusted: false,
      cover_letter: 'Dear Cloudflare, I am excited to apply for Senior Systems Architect...',
      subject: 'Application for Senior Systems Architect',
      validator_errors: null,
      resume: {
        id: 'res-1',
        label: 'Systems Architect Resume',
        download_url: '/api/resumes/res-1/download',
      },
      answers: {
        notice_period: '2 weeks',
        current_ctc: '$160,000',
        expected_ctc: '$190,000',
        work_authorisation: 'US Citizen',
        links: {
          portfolio: 'https://alexmercer.dev',
          github: 'https://github.com/alexmercer',
        },
      },
      description: '<script>alert("xss")</script>We are looking for a Senior Systems Architect.',
      notes: null,
      contact_email: null,
      contact_source: 'none',
    },
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    // @ts-expect-error React act environment flag
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;

    // Mock clipboard
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
      configurable: true,
      writable: true,
    });

    // Mock window.open
    vi.stubGlobal('open', vi.fn());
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

  it('renders focus and attention groups and switches tabs', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/api/manual')) {
        return Promise.resolve(new Response(JSON.stringify(mockQueueResponse)));
      }
      if (url.includes('/api/manual/app-focus-1/kit')) {
        return Promise.resolve(new Response(JSON.stringify(mockKitResponse)));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<ManualQueueView />);
    });

    // Wait for async fetch to resolve
    await act(async () => {
      await Promise.resolve();
    });

    // Check Header & Tab buttons
    expect(container?.textContent).toContain("Today's Focus");
    expect(container?.textContent).toContain('Needs Attention (1)');
    expect(container?.textContent).toContain('All Active (2)');

    // In focus tab, Senior Systems Architect is rendered
    expect(container?.textContent).toContain('Senior Systems Architect');
    expect(container?.textContent).toContain('Cloudflare');

    // Switch to "Needs Attention" tab
    const buttons = Array.from(container?.querySelectorAll('button') ?? []);
    const needsAttentionBtn = buttons.find((b) => b.textContent?.includes('Needs Attention'));
    expect(needsAttentionBtn).toBeDefined();

    await act(async () => {
      needsAttentionBtn?.click();
    });

    // Now Backend Engineer is displayed
    expect(container?.textContent).toContain('Backend Engineer');
    expect(container?.textContent).toContain('Suspicious Corp');
  });

  it('renders job description strictly as plain text, never executing HTML/scripts', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/api/manual')) {
        return Promise.resolve(new Response(JSON.stringify(mockQueueResponse)));
      }
      if (url.includes('/api/manual/app-focus-1/kit')) {
        return Promise.resolve(new Response(JSON.stringify(mockKitResponse)));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<ManualQueueView />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    const descEl = container?.querySelector('[data-testid="job-description-plain"]');
    expect(descEl).not.toBeNull();
    // The script tag should be rendered literally as text, NOT as an HTML element
    expect(descEl?.innerHTML).toContain('&lt;script&gt;alert("xss")&lt;/script&gt;');
    expect(descEl?.querySelector('script')).toBeNull();
  });

  it('rejects javascript: apply URL and displays warning instead of link', async () => {
    const maliciousKit = {
      ...mockKitResponse,
      kit: {
        ...mockKitResponse.kit,
        apply_url: null, // Sanitized to null by backend
        apply_domain: null,
      },
    };

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/api/manual')) {
        return Promise.resolve(new Response(JSON.stringify(mockQueueResponse)));
      }
      if (url.includes('/api/manual/app-focus-1/kit')) {
        return Promise.resolve(new Response(JSON.stringify(maliciousKit)));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<ManualQueueView />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(container?.textContent).toContain('No valid HTTP/HTTPS apply link available');
    expect(container?.querySelector('a[href^="javascript:"]')).toBeNull();
  });

  it('click-to-copy copies cover letter and candidate answers to clipboard', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.endsWith('/api/manual')) {
        return Promise.resolve(new Response(JSON.stringify(mockQueueResponse)));
      }
      if (url.includes('/api/manual/app-focus-1/kit')) {
        return Promise.resolve(new Response(JSON.stringify(mockKitResponse)));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<ManualQueueView />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    const buttons = Array.from(container?.querySelectorAll('button') ?? []);

    // 1. Copy letter button
    const copyLetterBtn = buttons.find((b) => b.textContent?.includes('Copy Letter'));
    expect(copyLetterBtn).toBeDefined();

    await act(async () => {
      copyLetterBtn?.click();
    });

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('Dear Cloudflare'),
    );

    // 2. Click-to-copy profile answers (e.g. notice period)
    const noticeBtn = buttons.find((b) => b.textContent?.includes('Notice: 2 weeks'));
    expect(noticeBtn).toBeDefined();

    await act(async () => {
      noticeBtn?.click();
    });

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('2 weeks');
  });

  it('keyboard shortcuts fire navigation and action API calls', async () => {
    const postCalls: Array<{ url: string; body: unknown }> = [];

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/manual')) {
        return Promise.resolve(new Response(JSON.stringify(mockQueueResponse)));
      }
      if (url.includes('/kit')) {
        return Promise.resolve(new Response(JSON.stringify(mockKitResponse)));
      }
      if (init?.method === 'POST') {
        postCalls.push({ url, body: init.body });
        return Promise.resolve(new Response(JSON.stringify({ success: true })));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<ManualQueueView />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    // 1. Press 'c' to copy cover letter
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }));
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      expect.stringContaining('Dear Cloudflare'),
    );

    // 2. Press 'a' to mark applied
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
    });
    expect(postCalls.some((c) => c.url.includes('/api/manual/app-focus-1/applied'))).toBe(true);

    // 3. Press 'z' to snooze
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' }));
    });
    expect(postCalls.some((c) => c.url.includes('/api/manual/app-focus-1/snooze'))).toBe(true);
  });

  it('opens in-app PromptModal for skipping instead of browser window.prompt', async () => {
    const promptSpy = vi.fn(() => {
      throw new Error('window.prompt should not be called');
    });
    vi.stubGlobal('prompt', promptSpy);
    const postCalls: Array<{ url: string; body: string }> = [];

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/manual')) {
        return Promise.resolve(new Response(JSON.stringify(mockQueueResponse)));
      }
      if (url.includes('/kit')) {
        return Promise.resolve(new Response(JSON.stringify(mockKitResponse)));
      }
      if (init?.method === 'POST') {
        postCalls.push({ url, body: String(init.body || '') });
        return Promise.resolve(new Response(JSON.stringify({ success: true })));
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<ManualQueueView />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Press 's' to open skip dialog
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's' }));
    });

    expect(promptSpy).not.toHaveBeenCalled();
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Skip Application');

    // Click quick suggestion chip "LOW_PAY"
    const lowPayChip = Array.from(dialog?.querySelectorAll('button') ?? []).find(
      (b) => b.textContent?.trim() === 'LOW_PAY',
    );
    expect(lowPayChip).toBeDefined();
    await act(async () => {
      lowPayChip?.click();
    });

    // Confirm skip
    const confirmBtn = dialog?.querySelector('[data-testid="prompt-modal-confirm"]') as HTMLButtonElement;
    expect(confirmBtn).not.toBeNull();
    await act(async () => {
      confirmBtn.click();
    });

    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(postCalls).toContainEqual({
      url: '/api/manual/app-focus-1/skip',
      body: JSON.stringify({ reason: 'LOW_PAY' }),
    });
  });

  it('shows Bookmarked tab and toggles bookmark via card button and keyboard shortcut', async () => {
    const queueWithBookmark: ManualQueueResponse & { ok: boolean } = {
      ...mockQueueResponse,
      bookmarked: [
        {
          application_id: 'app-bm-3',
          job_id: 'job-3',
          channel: 'manual',
          status: 'manual_pending',
          title: 'Principal Platform Engineer',
          company: 'Fly.io',
          company_normalized: 'fly.io',
          source: 'greenhouse',
          location: 'Remote',
          remote: true,
          salary_raw: null,
          salary_min: null,
          salary_max: null,
          currency: null,
          match_score: 91,
          apply_route: 'manual_portal',
          route_reason: 'NO_EMAIL_FORM',
          route_reason_explained: 'No contact email in posting; apply via portal form',
          posted_at: new Date().toISOString(),
          fetched_at: new Date().toISOString(),
          snoozed_until: null,
          bookmarked_at: '2026-11-27T10:00:00.000Z',
          may_be_closed: false,
          applied_before_warning: false,
          untrusted: false,
          needs_attention: false,
          notes: null,
          validator_errors: null,
        },
      ],
      counts: {
        ...mockQueueResponse.counts,
        bookmarked: 1,
      },
    };

    const postCalls: Array<{ url: string; body: string }> = [];
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/manual')) {
        return Promise.resolve(new Response(JSON.stringify(queueWithBookmark)));
      }
      if (url.includes('/kit')) {
        return Promise.resolve(new Response(JSON.stringify(mockKitResponse)));
      }
      if (init?.method === 'POST') {
        postCalls.push({ url, body: String(init.body || '') });
        return Promise.resolve(
          new Response(
            JSON.stringify({ ok: true, bookmarked: true, bookmarked_at: '2026-11-27T10:30:00.000Z' }),
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<ManualQueueView />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(container?.textContent).toContain('Bookmarked (1)');

    // Click Bookmarked tab and verify saved item renders outside Today's Focus
    const bookmarkedTab = Array.from(container?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('Bookmarked (1)'),
    );
    expect(bookmarkedTab).toBeDefined();
    await act(async () => {
      bookmarkedTab?.click();
    });
    expect(container?.textContent).toContain('Principal Platform Engineer');
    expect(container?.textContent).toContain('Fly.io');

    // Click Unbookmark button on card and verify POST payload
    const removeBmBtn = container?.querySelector(
      'button[aria-label="Remove bookmark"]',
    ) as HTMLButtonElement | null;
    expect(removeBmBtn).not.toBeNull();
    await act(async () => {
      removeBmBtn?.click();
    });
    expect(postCalls).toContainEqual({
      url: '/api/manual/app-bm-3/bookmark',
      body: JSON.stringify({ bookmarked: false }),
    });

    // Switch back to Today's Focus and press 'b' to bookmark the active item
    const focusTab = Array.from(container?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes("Today's Focus"),
    );
    await act(async () => {
      focusTab?.click();
    });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b' }));
    });
    expect(postCalls).toContainEqual({
      url: '/api/manual/app-focus-1/bookmark',
      body: JSON.stringify({ bookmarked: true }),
    });
  });

  it('moves snoozed application to Bookmarked tab when bookmark icon is clicked in Snoozed tab', async () => {
    const futureIso = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    let isBookmarked = false;

    const snoozedItem = {
      application_id: 'app-snoozed-1',
      job_id: 'job-snoozed-1',
      channel: 'manual' as const,
      status: 'manual_pending' as const,
      title: 'Distributed Systems Engineer',
      company: 'Tailscale',
      company_normalized: 'tailscale',
      source: 'greenhouse',
      location: 'Remote',
      remote: true,
      salary_raw: '$190,000',
      salary_min: 190000,
      salary_max: 190000,
      currency: 'USD',
      match_score: 90,
      apply_route: 'manual_portal',
      route_reason: 'NO_EMAIL_FORM',
      route_reason_explained: 'Portal form',
      may_be_closed: false,
      applied_before_warning: false,
      untrusted: false,
      needs_attention: false,
      notes: null,
      validator_errors: null,
      posted_at: new Date().toISOString(),
      fetched_at: new Date().toISOString(),
    };

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/api/manual') || url.endsWith('/api/manual?include_snoozed=true')) {
        const includeSnoozed = url.includes('include_snoozed=true');
        const currentItem = {
          ...snoozedItem,
          snoozed_until: isBookmarked ? null : futureIso,
          bookmarked_at: isBookmarked ? '2026-12-01T10:00:00.000Z' : null,
        };
        const responseBody = {
          items: !isBookmarked && includeSnoozed ? [currentItem] : [],
          todays_focus: [],
          needs_attention: [],
          bookmarked: isBookmarked ? [currentItem] : [],
          counts: {
            total: !isBookmarked && includeSnoozed ? 1 : 0,
            manual_pending: 1,
            needs_review: 0,
            snoozed: isBookmarked ? 0 : 1,
            bookmarked: isBookmarked ? 1 : 0,
          },
        };
        return Promise.resolve(new Response(JSON.stringify(responseBody)));
      }
      if (url.includes('/kit')) {
        return Promise.resolve(new Response(JSON.stringify(mockKitResponse)));
      }
      if (url.endsWith('/api/manual/app-snoozed-1/bookmark') && init?.method === 'POST') {
        isBookmarked = true;
        return Promise.resolve(
          new Response(
            JSON.stringify({
              ok: true,
              bookmarked: true,
              bookmarked_at: '2026-12-01T10:00:00.000Z',
            }),
          ),
        );
      }
      return Promise.resolve(new Response('{}', { status: 404 }));
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root?.render(<ManualQueueView />);
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Switch to Snoozed tab
    const snoozedTab = Array.from(container?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('Snoozed (1)'),
    );
    expect(snoozedTab).toBeDefined();
    await act(async () => {
      snoozedTab?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(container?.textContent).toContain('Distributed Systems Engineer');
    expect(container?.textContent).toContain('Tailscale');

    // Click bookmark icon on the snoozed card
    const bookmarkBtn = container?.querySelector(
      'button[aria-label="Bookmark application"]',
    ) as HTMLButtonElement | null;
    expect(bookmarkBtn).not.toBeNull();
    await act(async () => {
      bookmarkBtn?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    // Moved out of Snoozed tab and Bookmarked count updated to 1
    expect(container?.textContent).toContain('Application moved to Bookmarked.');
    expect(container?.textContent).toContain('Snoozed (0)');
    expect(container?.textContent).toContain('Bookmarked (1)');
    expect(container?.textContent).toContain('No applications waiting in this view!');

    // Switch to Bookmarked tab and verify item appears
    const bookmarkedTab = Array.from(container?.querySelectorAll('button') ?? []).find((b) =>
      b.textContent?.includes('Bookmarked (1)'),
    );
    expect(bookmarkedTab).toBeDefined();
    await act(async () => {
      bookmarkedTab?.click();
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(container?.textContent).toContain('Distributed Systems Engineer');
    expect(container?.textContent).toContain('Tailscale');
  });
});
