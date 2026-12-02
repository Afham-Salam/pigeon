import { test, expect, type Page, type Route } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

async function setupDashboardMocks(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('pigeon_admin_token', 'e2e-mock-token');
  });

  await page.route('**/api/overview', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        sendsToday: 2,
        effectiveCap: 15,
        dailyCap: 20,
        bounceRate: 0,
        failureRate: 0,
        jobsByStatus: { routed: 5, draft: 2, manual_pending: 1 },
        jobsByRoute: { auto_email: 3, manual_portal: 2 },
        manualWaitingCount: 1,
        reviewPendingCount: 1,
        authHealth: { status: 'ok', reason: null, checked_at: new Date().toISOString() },
        dryRun: true,
        killSwitch: false,
      }),
    });
  });

  await page.route('**/api/settings', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        dryRun: true,
        killSwitch: false,
        masterKeyConfigured: true,
        settings: [
          {
            key: 'LLM_PROVIDER',
            group: 'llm',
            type: 'select',
            class: 'SETTING',
            source: 'ui',
            isSet: true,
            value: 'workers-ai',
            updatedAt: new Date().toISOString(),
          },
          {
            key: 'LLM_MODEL',
            group: 'llm',
            type: 'string',
            class: 'SETTING',
            source: 'ui',
            isSet: true,
            value: '@cf/meta/llama-3.2-3b-instruct',
            updatedAt: new Date().toISOString(),
          },
        ],
        profile: {
          name: 'Alex Mercer',
          email: 'alex@example.com',
          skills: ['TypeScript', 'Cloudflare Workers'],
          experience: [],
          send_settings: {
            daily_cap: 20,
            ramp_base: 5,
            ramp_step: 2,
            window: { start: '09:00', end: '18:00' },
            timezone: 'UTC',
            auto_approve_above_score: 85,
          },
          filters: {
            titles: ['Senior Engineer'],
            locations: ['Remote'],
            workplace_type: 'all',
            company_blacklist: [],
            min_score: 75,
          },
        },
      }),
    });
  });

  await page.route('**/api/applications*', async (route: Route) => {
    const url = new URL(route.request().url());
    const channelParam = url.searchParams.get('channel');
    const allItems = [
      {
        id: 'app-1',
        job_id: 'job-1',
        kind: 'initial',
        channel: 'email',
        status: 'sent',
        cover_letter: 'Cover letter...',
        subject: 'Application: Senior Engineer',
        sent_at: new Date().toISOString(),
        applied_at: null,
        outcome: null,
        outcome_at: null,
        notes: null,
        updated_at: new Date().toISOString(),
        title: 'Senior Engineer',
        company: 'Acme Corp',
        source: 'greenhouse',
        location: 'Remote',
        remote: true,
        match_score: 94,
        contact_email: 'jobs@acme.com',
        apply_url: 'https://acme.com/jobs/1',
      },
      {
        id: 'app-2',
        job_id: 'job-2',
        kind: 'initial',
        channel: 'manual',
        status: 'manual_pending',
        cover_letter: null,
        subject: null,
        sent_at: null,
        applied_at: null,
        outcome: null,
        outcome_at: null,
        notes: null,
        updated_at: new Date().toISOString(),
        title: 'Systems Architect',
        company: 'Cloudflare',
        source: 'ashby',
        location: 'San Francisco, CA',
        remote: false,
        match_score: 91,
        contact_email: null,
        apply_url: 'https://jobs.ashbyhq.com/cloudflare/1',
      },
    ];
    const filteredItems = channelParam
      ? allItems.filter((item) => item.channel === channelParam)
      : allItems;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        items: filteredItems,
      }),
    });
  });

  await page.route('**/api/events*', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ok: true,
        events: [
          {
            id: 'evt-1',
            entity: 'application',
            entity_id: 'app-1',
            type: 'sent',
            payload: { ok: true },
            created_at: new Date().toISOString(),
          },
          {
            id: 'evt-2',
            entity: 'settings',
            entity_id: 'profile',
            type: 'settings_updated',
            payload: { min_score: 75 },
            created_at: new Date().toISOString(),
          },
        ],
      }),
    });
  });

  await page.route('**/api/setup/status', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, complete: true, steps: [] }),
    });
  });

  await page.route('**/api/resumes*', async (route: Route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ resumes: [] }),
    });
  });
}

test.describe('Custom Select Dropdowns E2E & Accessibility', () => {
  test('renders custom comboboxes instead of native <select>, supports mouse/keyboard, and passes Axe AA when open', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await setupDashboardMocks(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Pigeon' })).toBeVisible();

    // Verify zero native <select> elements exist across views
    // 1) Applications view: flat & grouped dropdowns
    await page
      .getByRole('button', { name: /^Applications$/i })
      .first()
      .click();
    await expect(page.getByText('All Applications')).toBeVisible();
    expect(await page.locator('select').count()).toBe(0);

    // Filter by channel using custom Select
    const channelSelect = page.getByLabel('Filter by application channel');
    await channelSelect.click();
    const channelListbox = page.getByRole('listbox', { name: 'Filter by application channel' });
    await expect(channelListbox).toBeVisible();
    await channelListbox.getByRole('option', { name: 'Email' }).click();
    await expect(channelSelect).toContainText('Email');
    await expect(page.getByRole('table').getByText('Acme Corp')).toBeVisible();
    await expect(page.getByRole('table').getByText('Cloudflare')).not.toBeVisible();

    // Reset channel filter via keyboard navigation
    await channelSelect.focus();
    await page.keyboard.press('Enter');
    await expect(channelListbox).toBeVisible();
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await expect(channelSelect).toContainText('All Channels');
    await expect(page.getByRole('table').getByText('Cloudflare')).toBeVisible();

    // Open grouped Job Source dropdown in light & dark mode and run Axe AA scan while open
    const sourceSelect = page.getByLabel('Filter by job source');
    for (const theme of ['light', 'dark'] as const) {
      await page.evaluate((t) => {
        document.documentElement.setAttribute('data-theme', t);
      }, theme);
      await sourceSelect.click();
      const sourceListbox = page.getByRole('listbox', { name: 'Filter by job source' });
      await expect(sourceListbox).toBeVisible();
      await expect(sourceListbox.getByRole('group', { name: 'Alert Emails' })).toBeVisible();
      await expect(sourceListbox.getByRole('group', { name: 'ATS Endpoints' })).toBeVisible();

      const axeResults = await new AxeBuilder({ page })
        .include('[role="combobox"]')
        .include('[role="listbox"]')
        .analyze();
      const violations = axeResults.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(violations, `Axe violations in ${theme} mode with grouped Select open`).toEqual([]);

      await page.keyboard.press('Escape');
      await expect(sourceListbox).not.toBeVisible();
    }

    // 2) Settings view: Workplace Preference dropdown (matches user screenshot scenario)
    await page
      .getByRole('button', { name: /^Settings$/i })
      .first()
      .click();
    await expect(page.getByText('System Settings & Operational Controls')).toBeVisible();
    expect(await page.locator('select').count()).toBe(0);

    const workplaceSelect = page.getByLabel('Workplace Preference');
    await workplaceSelect.click();
    const workplaceListbox = page.getByRole('listbox');
    await expect(workplaceListbox).toBeVisible();

    const settingsAxe = await new AxeBuilder({ page }).analyze();
    expect(
      settingsAxe.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious'),
    ).toEqual([]);

    await workplaceListbox.getByRole('option', { name: 'Remote Only' }).click();
    await expect(workplaceSelect).toContainText('Remote Only');

    // 3) Events view: Audit Entity dropdown
    await page
      .getByRole('button', { name: /^Events$/i })
      .first()
      .click();
    await expect(page.getByText('Audit Events Log')).toBeVisible();
    expect(await page.locator('select').count()).toBe(0);

    const entitySelect = page.getByLabel('Filter by audit entity');
    await entitySelect.click();
    await page.getByRole('option', { name: 'application' }).click();
    await expect(entitySelect).toContainText('application');

    expect(pageErrors).toEqual([]);
  });
});
