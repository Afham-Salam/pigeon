import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Select } from './Select.js';

// @ts-expect-error global IS_REACT_ACT_ENVIRONMENT flag
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe('Select Component', () => {
  let container: HTMLDivElement | null = null;
  let root: ReturnType<typeof createRoot> | null = null;

  const workplaceOptions = [
    { value: 'all', label: 'All Workplaces' },
    { value: 'remote', label: 'Remote Only' },
    { value: 'hybrid', label: 'Hybrid Only' },
    { value: 'onsite', label: 'On-site Only' },
  ] as const;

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

  it('renders current selection, opens listbox on click, and selects an option', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root?.render(
        <Select
          aria-label="Workplace Preference"
          value="all"
          onChange={onChange}
          options={workplaceOptions}
        />,
      );
    });

    const trigger = container?.querySelector('[role="combobox"]') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(trigger.textContent).toContain('All Workplaces');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    await act(async () => {
      trigger.click();
    });

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const listbox = document.querySelector('[role="listbox"]');
    expect(listbox).not.toBeNull();

    const options = Array.from(document.querySelectorAll('[role="option"]')) as HTMLButtonElement[];
    expect(options).toHaveLength(4);
    expect(options[0]?.getAttribute('aria-selected')).toBe('true');

    await act(async () => {
      options[2]?.click();
    });

    expect(onChange).toHaveBeenCalledWith('hybrid');
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('supports keyboard navigation, typeahead, and Escape to close', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root?.render(
        <Select
          aria-label="Workplace Preference"
          value="all"
          onChange={onChange}
          options={workplaceOptions}
        />,
      );
    });

    const trigger = container?.querySelector('[role="combobox"]') as HTMLButtonElement;

    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });
    expect(trigger.getAttribute('aria-expanded')).toBe('true');

    // Typeahead 'o' -> On-site Only
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true }));
    });
    const activeId = trigger.getAttribute('aria-activedescendant') ?? '';
    expect(activeId).not.toBe('');
    expect(document.getElementById(activeId)?.textContent).toContain('On-site Only');

    // ArrowUp -> Hybrid Only
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    });
    const prevActiveId = trigger.getAttribute('aria-activedescendant') ?? '';
    expect(document.getElementById(prevActiveId)?.textContent).toContain('Hybrid Only');

    // Enter selects highlighted option
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('hybrid');
    expect(document.querySelector('[role="listbox"]')).toBeNull();

    // Open again and press Escape
    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    });
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();

    await act(async () => {
      trigger.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });

  it('renders grouped options with ARIA group semantics and skips disabled options', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root?.render(
        <Select
          aria-label="Source filter"
          value=""
          onChange={onChange}
          options={[
            { value: '', label: 'All Sources' },
            {
              label: 'ATS Endpoints',
              options: [
                { value: 'greenhouse', label: 'Greenhouse', disabled: true },
                { value: 'lever', label: 'Lever' },
              ],
            },
          ]}
        />,
      );
    });

    const trigger = container?.querySelector('[role="combobox"]') as HTMLButtonElement;
    await act(async () => {
      trigger.click();
    });

    const group = document.querySelector('[role="group"]');
    expect(group).not.toBeNull();
    expect(group?.textContent).toContain('ATS Endpoints');

    const greenhouseOpt = Array.from(document.querySelectorAll('[role="option"]')).find((el) =>
      el.textContent?.includes('Greenhouse'),
    ) as HTMLButtonElement;
    expect(greenhouseOpt.disabled).toBe(true);

    await act(async () => {
      greenhouseOpt.click();
    });
    expect(onChange).not.toHaveBeenCalled();

    const leverOpt = Array.from(document.querySelectorAll('[role="option"]')).find((el) =>
      el.textContent?.includes('Lever'),
    ) as HTMLButtonElement;
    await act(async () => {
      leverOpt.click();
    });
    expect(onChange).toHaveBeenCalledWith('lever');
  });

  it('closes on outside pointerdown and stays closed when disabled', async () => {
    const onChange = vi.fn();

    await act(async () => {
      root?.render(
        <div>
          <Select
            aria-label="Disabled Select"
            disabled={true}
            value="all"
            onChange={onChange}
            options={workplaceOptions}
          />
          <Select
            aria-label="Enabled Select"
            value="all"
            onChange={onChange}
            options={workplaceOptions}
          />
        </div>,
      );
    });

    const triggers = container?.querySelectorAll('[role="combobox"]');
    const disabledTrigger = triggers?.[0] as HTMLButtonElement;
    const enabledTrigger = triggers?.[1] as HTMLButtonElement;

    await act(async () => {
      disabledTrigger.click();
    });
    expect(document.querySelector('[role="listbox"]')).toBeNull();

    await act(async () => {
      enabledTrigger.click();
    });
    expect(document.querySelector('[role="listbox"]')).not.toBeNull();

    await act(async () => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(document.querySelector('[role="listbox"]')).toBeNull();
  });
});
