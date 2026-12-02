import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SelectOptionGroup<T extends string = string> {
  label: string;
  options: ReadonlyArray<SelectOption<T>>;
}

export type SelectItem<T extends string = string> = SelectOption<T> | SelectOptionGroup<T>;

export type SelectSize = 'xs' | 'sm' | 'md';

export interface SelectProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<SelectItem<T>>;
  id?: string;
  'aria-label'?: string;
  'aria-labelledby'?: string;
  placeholder?: string;
  disabled?: boolean;
  size?: SelectSize;
  className?: string;
  menuClassName?: string;
  'data-testid'?: string;
}

function isOptionGroup<T extends string>(item: SelectItem<T>): item is SelectOptionGroup<T> {
  return 'options' in item;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
}

const SIZE_TRIGGER_CLASSES: Record<SelectSize, string> = {
  xs: 'h-6 px-2 text-[11px] rounded-[4px] gap-1.5',
  sm: 'h-7 px-2.5 text-[12px] rounded-[6px] gap-1.5',
  md: 'min-h-[34px] px-3 py-1.5 text-[13px] rounded-[6px] gap-2',
};

const SIZE_OPTION_CLASSES: Record<SelectSize, string> = {
  xs: 'px-2 py-1 text-[12px]',
  sm: 'px-2.5 py-1.5 text-[12px]',
  md: 'px-2.5 py-1.5 text-[13px]',
};

/**
 * Accessible, design-system-aligned custom select dropdown replacing native `<select>`
 * popups while preserving full keyboard navigation, typeahead, and ARIA combobox semantics.
 */
export function Select<T extends string = string>({
  value,
  onChange,
  options,
  id,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  placeholder = 'Select...',
  disabled = false,
  size = 'md',
  className = '',
  menuClassName = '',
  'data-testid': dataTestId,
}: SelectProps<T>): React.JSX.Element {
  const generatedId = useId();
  const triggerId = id ?? `pigeon-select-${generatedId}`;
  const listboxId = `${triggerId}-listbox`;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const typeaheadBufferRef = useRef('');
  const typeaheadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const flatOptions = useMemo(() => {
    const result: SelectOption<T>[] = [];
    for (const item of options) {
      if (isOptionGroup(item)) {
        for (const opt of item.options) {
          result.push(opt);
        }
      } else {
        result.push(item);
      }
    }
    return result;
  }, [options]);

  const selectedIndex = useMemo(
    () => flatOptions.findIndex((opt) => opt.value === value),
    [flatOptions, value],
  );
  const selectedOption = selectedIndex >= 0 ? flatOptions[selectedIndex] : undefined;

  const findNextEnabledIndex = useCallback(
    (startIdx: number, direction: 1 | -1): number => {
      if (flatOptions.length === 0) return -1;
      for (let step = 0; step < flatOptions.length; step++) {
        const idx = (startIdx + step * direction + flatOptions.length) % flatOptions.length;
        const opt = flatOptions[idx];
        if (opt && !opt.disabled) {
          return idx;
        }
      }
      return -1;
    },
    [flatOptions],
  );

  const getInitialActiveIndex = useCallback(
    (preferEnd = false): number => {
      if (selectedIndex >= 0 && !flatOptions[selectedIndex]?.disabled) {
        return selectedIndex;
      }
      return preferEnd
        ? findNextEnabledIndex(flatOptions.length - 1, -1)
        : findNextEnabledIndex(0, 1);
    },
    [selectedIndex, flatOptions, findNextEnabledIndex],
  );

  const closeMenu = useCallback((returnFocus = false) => {
    setIsOpen(false);
    setActiveIndex(-1);
    setCoords(null);
    if (returnFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const openMenu = useCallback(
    (preferEnd = false) => {
      if (disabled) return;
      setIsOpen(true);
      setActiveIndex(getInitialActiveIndex(preferEnd));
    },
    [disabled, getInitialActiveIndex],
  );

  const selectIndex = useCallback(
    (idx: number) => {
      const opt = flatOptions[idx];
      if (!opt || opt.disabled) return;
      if (opt.value !== value) {
        onChange(opt.value);
      }
      closeMenu(true);
    },
    [flatOptions, value, onChange, closeMenu],
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const gap = 4;
    const edgePadding = 8;

    const maxAllowedHeight = 280;
    const spaceBelow = Math.max(0, viewportH - rect.bottom - gap - edgePadding);
    const spaceAbove = Math.max(0, rect.top - gap - edgePadding);
    const measuredHeight = menuRef.current?.scrollHeight ?? 200;

    const openUpward =
      spaceBelow < Math.min(measuredHeight, maxAllowedHeight) && spaceAbove > spaceBelow;

    const maxHeight = Math.max(
      112,
      Math.min(maxAllowedHeight, openUpward ? spaceAbove : spaceBelow),
    );

    const maxWidth = Math.max(rect.width, Math.min(360, viewportW - edgePadding * 2));
    const measuredWidth = menuRef.current?.offsetWidth ?? rect.width;
    const effectiveWidth = Math.min(Math.max(rect.width, measuredWidth), maxWidth);

    let left = rect.left;
    if (left + effectiveWidth > viewportW - edgePadding) {
      left = Math.max(edgePadding, rect.right - effectiveWidth);
    }
    left = Math.max(edgePadding, Math.min(left, viewportW - edgePadding - rect.width));

    if (openUpward) {
      setCoords({
        bottom: viewportH - rect.top + gap,
        left,
        minWidth: rect.width,
        maxWidth,
        maxHeight,
      });
    } else {
      setCoords({
        top: rect.bottom + gap,
        left,
        minWidth: rect.width,
        maxWidth,
        maxHeight,
      });
    }
  }, []);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, flatOptions.length, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current?.contains(e.target as Node | null)) {
        return;
      }
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) {
        closeMenu(false);
        return;
      }
      updatePosition();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen, closeMenu, updatePosition]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    const el = optionRefs.current.get(activeIndex);
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [isOpen, activeIndex]);

  useEffect(() => {
    return () => {
      if (typeaheadTimerRef.current) {
        clearTimeout(typeaheadTimerRef.current);
      }
    };
  }, []);

  const handleTypeahead = useCallback(
    (char: string) => {
      if (flatOptions.length === 0) return;
      if (typeaheadTimerRef.current) {
        clearTimeout(typeaheadTimerRef.current);
      }
      const nextBuffer = (typeaheadBufferRef.current + char).toLowerCase();
      typeaheadBufferRef.current = nextBuffer;
      typeaheadTimerRef.current = setTimeout(() => {
        typeaheadBufferRef.current = '';
      }, 500);

      const startFrom = activeIndex >= 0 ? activeIndex : selectedIndex;
      const findMatch = (query: string): number => {
        for (let step = 1; step <= flatOptions.length; step++) {
          const idx = (Math.max(0, startFrom) + step) % flatOptions.length;
          const opt = flatOptions[idx];
          if (opt && !opt.disabled && opt.label.toLowerCase().startsWith(query)) {
            return idx;
          }
        }
        return -1;
      };

      let matchIdx = findMatch(nextBuffer);
      if (matchIdx === -1 && nextBuffer.length > 1) {
        typeaheadBufferRef.current = char.toLowerCase();
        matchIdx = findMatch(char.toLowerCase());
      }
      if (matchIdx >= 0) {
        setActiveIndex(matchIdx);
      }
    },
    [flatOptions, activeIndex, selectedIndex],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;

    if (!isOpen) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        openMenu(false);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        openMenu(true);
      }
      return;
    }

    switch (e.key) {
      case 'Escape': {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        break;
      }
      case 'Tab': {
        closeMenu(false);
        break;
      }
      case 'ArrowDown': {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) => findNextEnabledIndex(prev < 0 ? 0 : prev + 1, 1));
        break;
      }
      case 'ArrowUp': {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((prev) =>
          findNextEnabledIndex(prev < 0 ? flatOptions.length - 1 : prev - 1, -1),
        );
        break;
      }
      case 'Home': {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex(findNextEnabledIndex(0, 1));
        break;
      }
      case 'End': {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex(findNextEnabledIndex(flatOptions.length - 1, -1));
        break;
      }
      case 'Enter':
      case ' ': {
        e.preventDefault();
        e.stopPropagation();
        if (activeIndex >= 0) {
          selectIndex(activeIndex);
        } else {
          closeMenu(true);
        }
        break;
      }
      default: {
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          e.stopPropagation();
          handleTypeahead(e.key);
        }
      }
    }
  };

  let runningIndex = -1;
  optionRefs.current.clear();

  const renderOption = (opt: SelectOption<T>, idx: number) => {
    const isSelected = opt.value === value;
    const isHighlighted = idx === activeIndex;
    const optId = `${listboxId}-opt-${idx}`;

    return (
      <button
        key={`${opt.value}-${idx}`}
        ref={(el) => {
          if (el) {
            optionRefs.current.set(idx, el);
          } else {
            optionRefs.current.delete(idx);
          }
        }}
        id={optId}
        type="button"
        role="option"
        tabIndex={-1}
        aria-selected={isSelected}
        aria-disabled={opt.disabled || undefined}
        disabled={opt.disabled}
        onMouseEnter={() => {
          if (!opt.disabled) setActiveIndex(idx);
        }}
        onMouseDown={(e) => {
          // Keep keyboard focus flow predictable on the trigger button
          e.preventDefault();
        }}
        onClick={() => selectIndex(idx)}
        className={`w-full flex items-center justify-between gap-2.5 rounded-[4px] text-left transition-colors ${
          SIZE_OPTION_CLASSES[size]
        } ${
          opt.disabled
            ? 'opacity-50 cursor-not-allowed text-fg-muted'
            : isSelected
              ? isHighlighted
                ? 'bg-accent/15 text-accent font-medium cursor-pointer'
                : 'bg-accent/10 text-accent font-medium cursor-pointer'
              : isHighlighted
                ? 'bg-surface-subtle text-fg cursor-pointer'
                : 'text-fg hover:bg-surface-subtle cursor-pointer'
        }`}
      >
        <span className="truncate">{opt.label}</span>
        {isSelected && (
          <Check size={14} strokeWidth={2} className="shrink-0 text-accent" aria-hidden="true" />
        )}
      </button>
    );
  };

  const activeOptionId = isOpen && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined;

  const menuContent = isOpen ? (
    <div
      ref={menuRef}
      id={listboxId}
      role="listbox"
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : (ariaLabelledBy ?? triggerId)}
      style={{
        position: 'fixed',
        top: coords?.top,
        bottom: coords?.bottom,
        left: coords?.left ?? -9999,
        minWidth: coords?.minWidth,
        maxWidth: coords?.maxWidth,
        maxHeight: coords?.maxHeight ?? 280,
      }}
      className={`z-[100] bg-surface border border-border rounded-[6px] shadow-lg p-1 overflow-y-auto focus:outline-none ${menuClassName}`}
    >
      {options.map((item, itemIdx) => {
        if (isOptionGroup(item)) {
          const groupLabelId = `${listboxId}-group-${itemIdx}`;
          return (
            <div
              key={`${item.label}-${itemIdx}`}
              role="group"
              aria-labelledby={groupLabelId}
              className={itemIdx > 0 ? 'mt-1 pt-1 border-t border-border-subtle' : ''}
            >
              <div
                id={groupLabelId}
                role="presentation"
                className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-fg-muted select-none"
              >
                {item.label}
              </div>
              {item.options.map((opt) => {
                runningIndex += 1;
                return renderOption(opt, runningIndex);
              })}
            </div>
          );
        }

        runningIndex += 1;
        return renderOption(item, runningIndex);
      })}
    </div>
  ) : null;

  return (
    <>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-activedescendant={activeOptionId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        disabled={disabled}
        data-testid={dataTestId}
        onClick={() => {
          if (isOpen) {
            closeMenu(false);
          } else {
            openMenu(false);
          }
        }}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between text-left border bg-surface text-fg transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-surface-subtle ${
          SIZE_TRIGGER_CLASSES[size]
        } ${
          isOpen
            ? 'border-accent ring-2 ring-accent/20'
            : 'border-border hover:border-fg-muted/50 hover:bg-surface-hover'
        } ${className}`}
      >
        <span className={`truncate min-w-0 flex-1 ${selectedOption ? '' : 'text-fg-muted'}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          size={size === 'xs' ? 12 : 14}
          strokeWidth={1.75}
          className={`shrink-0 text-fg-muted transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-accent' : ''
          }`}
          aria-hidden="true"
        />
      </button>

      {menuContent && typeof document !== 'undefined'
        ? createPortal(menuContent, document.body)
        : menuContent}
    </>
  );
}
