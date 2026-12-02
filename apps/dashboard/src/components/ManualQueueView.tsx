import React, { useState, useEffect, useCallback, useMemo } from 'react';
import type { ManualQueueResponse, ManualKit } from '@pigeon/shared';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  Bookmark,
  Check,
  CheckSquare,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Flag,
  Info,
  Loader2,
  Mail,
  Pause,
  RefreshCw,
  Square,
} from 'lucide-react';
import { Button } from './ui/Button.js';
import { Select } from './ui/Select.js';
import { AlertModal, PromptModal } from './ui/ModalShell.js';
import { StatusChip } from './ui/StatusChip.js';
import { SourceLogo, getSourceDisplayName } from './ui/SourceLogo.js';
import { WorkplaceBadge, getWorkplaceType } from './ui/WorkplaceBadge.js';
import { useDialog } from './ui/DialogProvider.js';
import { useToast } from './ui/ToastProvider.js';
import { apiFetch } from '../api.js';

interface Props {
  apiBase?: string;
  onActionComplete?: () => void;
}

export function ManualQueueView({ apiBase = '', onActionComplete }: Props): React.JSX.Element {
  const dialog = useDialog();
  const toast = useToast();
  const [data, setData] = useState<ManualQueueResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [kit, setKit] = useState<ManualKit | null>(null);
  const [kitLoading, setKitLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<
    'focus' | 'bookmarked' | 'needs_attention' | 'snoozed' | 'all'
  >('focus');
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [editedLetter, setEditedLetter] = useState<string>('');
  const [savingLetter, setSavingLetter] = useState(false);
  const [letterErrors, setLetterErrors] = useState<string[]>([]);
  const [workplaceFilter, setWorkplaceFilter] = useState<'all' | 'remote' | 'hybrid' | 'onsite'>(
    'all',
  );
  const [showSkipModal, setShowSkipModal] = useState(false);
  const [alertState, setAlertState] = useState<{ title: string; message: string } | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const [sendingByEmail, setSendingByEmail] = useState(false);
  const [downloadingResume, setDownloadingResume] = useState(false);
  const [applyNote, setApplyNote] = useState('');

  // Fetch Queue Items (only pass ?include_snoozed=true when viewing Snoozed tab)
  const loadQueue = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const url =
        activeTab === 'snoozed'
          ? `${apiBase}/api/manual?include_snoozed=true`
          : `${apiBase}/api/manual`;
      const res = await apiFetch(url);
      if (!res.ok) {
        throw new Error(`Failed to load queue (${res.status})`);
      }
      const json = (await res.json()) as ManualQueueResponse & { ok?: boolean };
      setData(json);

      const list = json.todays_focus.length > 0 ? json.todays_focus : json.items;
      if (list.length > 0 && !selectedId) {
        setSelectedId(list[0]?.application_id ?? null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [apiBase, activeTab, selectedId]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  // Fetch Kit when selectedId changes
  useEffect(() => {
    if (!selectedId) {
      setKit(null);
      return;
    }

    let isMounted = true;
    async function loadKit() {
      try {
        setKitLoading(true);
        const res = await apiFetch(`${apiBase}/api/manual/${selectedId}/kit`);
        if (!res.ok) {
          throw new Error('Failed to load kit');
        }
        const json = (await res.json()) as { kit: ManualKit };
        if (isMounted) {
          setKit(json.kit);
          setEditedLetter(json.kit.cover_letter || '');
          setLetterErrors(json.kit.validator_errors || []);
          setApplyNote(json.kit.notes || '');
        }
      } catch {
        if (isMounted) {
          setKit(null);
        }
      } finally {
        if (isMounted) {
          setKitLoading(false);
        }
      }
    }

    void loadKit();
    return () => {
      isMounted = false;
    };
  }, [apiBase, selectedId]);

  // Filter list by active tab and workplace type
  const displayedItems = useMemo(() => {
    if (!data) return [];
    let list = data.items;
    if (activeTab === 'focus') {
      list = data.todays_focus;
    } else if (activeTab === 'bookmarked') {
      list = data.bookmarked ?? [];
    } else if (activeTab === 'needs_attention') {
      list = data.needs_attention;
    } else if (activeTab === 'snoozed') {
      const nowMs = Date.now();
      list = [...data.items, ...(data.bookmarked ?? [])].filter(
        (item) => item.snoozed_until && new Date(item.snoozed_until).getTime() > nowMs,
      );
    }

    if (workplaceFilter === 'all') return list;
    return list.filter((item) => getWorkplaceType(item) === workplaceFilter);
  }, [data, activeTab, workplaceFilter]);

  const showToastFeedback = useCallback(
    (msg: string) => {
      toast.success(msg);
      setActionFeedback(msg);
      setTimeout(() => setActionFeedback(null), 3000);
    },
    [toast],
  );

  // Actions
  const handleMarkApplied = useCallback(async () => {
    if (!selectedId) return;
    try {
      const notePayload = applyNote.trim() ? { note: applyNote.trim() } : {};
      const res = await apiFetch(`${apiBase}/api/manual/${selectedId}/applied`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(notePayload),
      });
      if (res.ok) {
        showToastFeedback('Application marked as applied!');
        setMobileDetailOpen(false);
        setApplyNote('');
        onActionComplete?.();
        void loadQueue();
      } else {
        setAlertState({
          title: 'Action Failed',
          message: `Failed to mark application as applied (${res.status}).`,
        });
      }
    } catch (err) {
      setAlertState({
        title: 'Action Failed',
        message: err instanceof Error ? err.message : 'Failed to mark application as applied.',
      });
    }
  }, [apiBase, applyNote, loadQueue, onActionComplete, selectedId, showToastFeedback]);

  const handleSkip = useCallback(() => {
    if (!selectedId) return;
    setShowSkipModal(true);
  }, [selectedId]);

  const handleConfirmSkip = useCallback(
    async (rawReason: string) => {
      setShowSkipModal(false);
      if (!selectedId) return;
      const reason = rawReason.trim() || 'SKIPPED';
      try {
        const res = await apiFetch(`${apiBase}/api/manual/${selectedId}/skip`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason }),
        });
        if (res.ok) {
          showToastFeedback('Application skipped.');
          setMobileDetailOpen(false);
          onActionComplete?.();
          void loadQueue();
        } else {
          setAlertState({
            title: 'Skip Failed',
            message: `Failed to skip application (${res.status}).`,
          });
        }
      } catch (err) {
        setAlertState({
          title: 'Skip Failed',
          message: err instanceof Error ? err.message : 'Failed to skip application.',
        });
      }
    },
    [apiBase, loadQueue, onActionComplete, selectedId, showToastFeedback],
  );

  const handleSnooze = useCallback(
    async (days = 3) => {
      if (!selectedId) return;
      try {
        const res = await apiFetch(`${apiBase}/api/manual/${selectedId}/snooze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ days }),
        });
        if (res.ok) {
          showToastFeedback(`Application snoozed for ${days} days.`);
          setMobileDetailOpen(false);
          onActionComplete?.();
          void loadQueue();
        } else {
          setAlertState({
            title: 'Snooze Failed',
            message: `Failed to snooze application (${res.status}).`,
          });
        }
      } catch (err) {
        setAlertState({
          title: 'Snooze Failed',
          message: err instanceof Error ? err.message : 'Failed to snooze application.',
        });
      }
    },
    [apiBase, loadQueue, onActionComplete, selectedId, showToastFeedback],
  );

  const handleToggleBookmark = useCallback(
    async (targetId?: string, explicitBookmarked?: boolean) => {
      const id = targetId ?? selectedId;
      if (!id) return;
      const currentItem =
        data?.items.find((i) => i.application_id === id) ??
        data?.bookmarked?.find((i) => i.application_id === id) ??
        data?.needs_attention.find((i) => i.application_id === id);
      const currentlyBookmarked = Boolean(
        currentItem?.bookmarked_at ?? (kit?.id === id ? kit.bookmarked_at : null),
      );
      const nextBookmarked =
        explicitBookmarked !== undefined ? explicitBookmarked : !currentlyBookmarked;

      try {
        const res = await apiFetch(`${apiBase}/api/manual/${id}/bookmark`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ bookmarked: nextBookmarked }),
        });
        if (res.ok) {
          const json = (await res.json().catch(() => ({}))) as {
            bookmarked?: boolean;
            bookmarked_at?: string | null;
          };
          const resolvedAt =
            json.bookmarked_at !== undefined
              ? json.bookmarked_at
              : nextBookmarked
                ? new Date().toISOString()
                : null;
          setKit((prev) =>
            prev && prev.id === id ? { ...prev, bookmarked_at: resolvedAt } : prev,
          );
          showToastFeedback(
            nextBookmarked
              ? 'Application moved to Bookmarked.'
              : 'Application removed from Bookmarked.',
          );
          onActionComplete?.();
          void loadQueue();
        } else {
          setAlertState({
            title: 'Bookmark Failed',
            message: `Failed to update bookmark (${res.status}).`,
          });
        }
      } catch (err) {
        setAlertState({
          title: 'Bookmark Failed',
          message: err instanceof Error ? err.message : 'Failed to update bookmark.',
        });
      }
    },
    [apiBase, selectedId, data, kit, loadQueue, onActionComplete, showToastFeedback],
  );

  const handleSendByEmail = async () => {
    if (!kit || !kit.contact_email) return;
    const isRisky = kit.contact_source === 'guessed' || kit.route_reason === 'FREEMAIL_CONTACT';
    const confirmed = await dialog.confirm({
      title: isRisky ? 'Send to Unverified / Guessed Email?' : 'Switch to Email & Approve?',
      message: isRisky
        ? `The contact email "${kit.contact_email}" is marked as ${kit.contact_source || kit.route_reason}. Confirm you want to switch this application to Email and approve it for sending.`
        : `Switch "${kit.title}" at ${kit.company} from Manual Apply to Email (${kit.contact_email}) and approve for sending?`,
      confirmLabel: isRisky ? 'Confirm Risk & Approve Email' : 'Switch & Approve Email',
      isDanger: isRisky,
    });
    if (!confirmed) return;

    try {
      setSendingByEmail(true);
      const res = await apiFetch(`${apiBase}/api/manual/${kit.id}/send-by-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(isRisky ? { confirm_risk: true } : {}),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Failed to switch to email (${res.status})`);
      }
      showToastFeedback(`Switched ${kit.company} to email and approved.`);
      setMobileDetailOpen(false);
      setSelectedId(null);
      onActionComplete?.();
      void loadQueue();
    } catch (err) {
      setAlertState({
        title: 'Switch to Email Failed',
        message: err instanceof Error ? err.message : 'Failed to send by email.',
      });
    } finally {
      setSendingByEmail(false);
    }
  };

  const handleBulkAction = async (action: 'applied' | 'skip') => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    const confirmed = await dialog.confirm({
      title:
        action === 'applied'
          ? `Mark ${ids.length} Application(s) Applied?`
          : `Skip ${ids.length} Application(s)?`,
      message:
        action === 'applied'
          ? `Mark all ${ids.length} selected manual_pending items as applied?`
          : `Skip all ${ids.length} selected manual_pending items?`,
      confirmLabel: action === 'applied' ? 'Mark All Applied' : 'Skip Selected',
      isDanger: action === 'skip',
    });
    if (!confirmed) return;

    try {
      setBulkLoading(true);
      const res = await apiFetch(`${apiBase}/api/manual/bulk`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ids,
          action,
          reason: action === 'skip' ? 'BULK_SKIPPED' : undefined,
        }),
      });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errJson.error || `Bulk action failed (${res.status})`);
      }
      const json = (await res.json()) as { processed?: string[]; skipped?: string[] };
      const count = json.processed?.length ?? ids.length;
      setSelectedIds(new Set());
      showToastFeedback(
        action === 'applied'
          ? `Marked ${count} application(s) as applied.`
          : `Skipped ${count} application(s).`,
      );
      onActionComplete?.();
      void loadQueue();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Bulk action failed');
    } finally {
      setBulkLoading(false);
    }
  };

  const handleDownloadResume = async () => {
    if (!kit?.resume) return;
    try {
      setDownloadingResume(true);
      const res = await apiFetch(`${apiBase}${kit.resume.download_url}`);
      if (!res.ok) {
        throw new Error(`Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${kit.resume.label.replace(/[^a-z0-9._-]+/gi, '_')}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(`Downloaded ${kit.resume.label}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to download resume PDF');
    } finally {
      setDownloadingResume(false);
    }
  };

  const handleBlockCompanyDnc = async () => {
    if (!kit) return;
    const confirmed = await dialog.confirm({
      title: `Block ${kit.company}?`,
      message: `Add "${kit.company}" to Do-Not-Contact and skip all pending applications for this company?`,
      confirmLabel: 'Block & Skip',
      isDanger: true,
    });
    if (!confirmed) return;
    try {
      const res = await apiFetch(`${apiBase}/api/dnc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          value: kit.company,
          reason: 'BLOCKED_FROM_MANUAL_QUEUE',
          dismiss_pending: true,
        }),
      });
      if (!res.ok) {
        throw new Error(`Failed to block company (${res.status})`);
      }
      showToastFeedback(`Blocked ${kit.company} (Do-Not-Contact).`);
      setSelectedId(null);
      setMobileDetailOpen(false);
      onActionComplete?.();
      void loadQueue();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to block company');
    }
  };

  const toggleSelectItem = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyText = useCallback((text: string, label: string) => {
    void navigator.clipboard.writeText(text);
    setCopyFeedback(`Copied ${label}!`);
    setTimeout(() => setCopyFeedback(null), 2500);
  }, []);

  const handleOpenLink = useCallback(() => {
    if (kit?.apply_url) {
      window.open(kit.apply_url, '_blank', 'noopener,noreferrer');
    }
  }, [kit?.apply_url]);

  const handleOpenAndCopy = useCallback(() => {
    if (editedLetter) {
      void navigator.clipboard.writeText(editedLetter);
      setCopyFeedback('Copied Cover Letter!');
      setTimeout(() => setCopyFeedback(null), 2500);
    }
    if (kit?.apply_url) {
      window.open(kit.apply_url, '_blank', 'noopener,noreferrer');
    }
  }, [editedLetter, kit?.apply_url]);

  const handleSaveLetter = useCallback(async () => {
    if (!selectedId) return;
    setSavingLetter(true);
    setLetterErrors([]);
    try {
      const res = await apiFetch(`${apiBase}/api/applications/${selectedId}/letter`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cover_letter: editedLetter }),
      });
      const body = (await res.json()) as { validation_passed: boolean; errors?: string[] };
      if (body.validation_passed) {
        showToastFeedback('Cover letter saved and validated successfully!');
        setLetterErrors([]);
      } else {
        setLetterErrors(body.errors || ['Validation failed']);
      }
    } catch (err) {
      setLetterErrors([err instanceof Error ? err.message : 'Error saving letter']);
    } finally {
      setSavingLetter(false);
    }
  }, [apiBase, selectedId, editedLetter, showToastFeedback]);

  // Keyboard navigation shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (showSkipModal || alertState) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        (typeof target?.closest === 'function' &&
          target.closest('[role="combobox"], [role="listbox"]'))
      ) {
        return;
      }

      const currentIndex = displayedItems.findIndex((i) => i.application_id === selectedId);

      if (e.key === 'j') {
        e.preventDefault();
        if (currentIndex < displayedItems.length - 1) {
          const next = displayedItems[currentIndex + 1];
          if (next) setSelectedId(next.application_id);
        }
      } else if (e.key === 'k') {
        e.preventDefault();
        if (currentIndex > 0) {
          const prev = displayedItems[currentIndex - 1];
          if (prev) setSelectedId(prev.application_id);
        }
      } else if (e.key === 'o') {
        e.preventDefault();
        handleOpenLink();
      } else if (e.key === 'c') {
        e.preventDefault();
        if (kit?.cover_letter) {
          handleCopyText(kit.cover_letter, 'Cover Letter');
        }
      } else if (e.key === 'a') {
        e.preventDefault();
        void handleMarkApplied();
      } else if (e.key === 's') {
        e.preventDefault();
        void handleSkip();
      } else if (e.key === 'z') {
        e.preventDefault();
        void handleSnooze(3);
      } else if (e.key === 'b') {
        e.preventDefault();
        void handleToggleBookmark();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    displayedItems,
    selectedId,
    kit,
    handleOpenLink,
    handleCopyText,
    handleMarkApplied,
    handleSkip,
    handleSnooze,
    handleToggleBookmark,
    showSkipModal,
    alertState,
  ]);

  return (
    <div className="flex flex-col h-full space-y-4">
      {/* Top Banner & Refresh */}
      <div className="flex items-start sm:items-center justify-between pb-3 sm:pb-4 border-b border-border gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] sm:text-[20px] font-semibold tracking-tight text-fg truncate">
            Manual Apply Queue
          </h2>
          <p className="hidden sm:block text-[13px] text-fg-muted mt-0.5">
            Keyboard shortcuts:{' '}
            <kbd className="px-1 py-0.5 border border-border rounded-[4px] bg-surface-subtle text-[11px] font-mono">
              j
            </kbd>
            /
            <kbd className="px-1 py-0.5 border border-border rounded-[4px] bg-surface-subtle text-[11px] font-mono">
              k
            </kbd>{' '}
            navigate,{' '}
            <kbd className="px-1 py-0.5 border border-border rounded-[4px] bg-surface-subtle text-[11px] font-mono">
              o
            </kbd>{' '}
            open link,{' '}
            <kbd className="px-1 py-0.5 border border-border rounded-[4px] bg-surface-subtle text-[11px] font-mono">
              c
            </kbd>{' '}
            copy letter,{' '}
            <kbd className="px-1 py-0.5 border border-border rounded-[4px] bg-surface-subtle text-[11px] font-mono">
              a
            </kbd>{' '}
            mark applied,{' '}
            <kbd className="px-1 py-0.5 border border-border rounded-[4px] bg-surface-subtle text-[11px] font-mono">
              s
            </kbd>{' '}
            skip,{' '}
            <kbd className="px-1 py-0.5 border border-border rounded-[4px] bg-surface-subtle text-[11px] font-mono">
              z
            </kbd>{' '}
            snooze,{' '}
            <kbd className="px-1 py-0.5 border border-border rounded-[4px] bg-surface-subtle text-[11px] font-mono">
              b
            </kbd>{' '}
            bookmark
          </p>
          <p className="sm:hidden text-[12px] text-fg-muted mt-0.5 truncate">
            Portal applications &amp; manual reviews
          </p>
        </div>

        <Button
          variant="secondary"
          size="sm"
          icon={RefreshCw}
          loading={loading}
          onClick={() => void loadQueue()}
          aria-label="Refresh manual queue"
          className="shrink-0"
        >
          Refresh
        </Button>
      </div>

      {/* Queue Status Metrics: Waiting, Bookmarked, Needs Review, Snoozed */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
        {/* Waiting Card */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveTab('all')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveTab('all');
            }
          }}
          className={`p-2.5 sm:p-3 rounded-[6px] border text-left transition-all cursor-pointer select-none ${
            activeTab === 'all'
              ? 'bg-surface-subtle border-accent ring-1 ring-accent'
              : 'bg-surface border-border hover:bg-surface-subtle/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-fg-muted truncate">
              Waiting
            </span>
            <Clock
              size={12}
              strokeWidth={1.5}
              className="text-fg-muted shrink-0 hidden sm:block"
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 sm:mt-1.5 flex items-baseline gap-1">
            <span className="text-[18px] sm:text-[22px] font-semibold font-mono tabular-nums text-fg leading-none">
              {data?.counts.total ?? 0}
            </span>
            <span className="text-[11px] text-fg-muted hidden sm:inline">total</span>
          </div>
        </div>

        {/* Bookmarked Card */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveTab('bookmarked')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveTab('bookmarked');
            }
          }}
          className={`p-2.5 sm:p-3 rounded-[6px] border text-left transition-all cursor-pointer select-none ${
            activeTab === 'bookmarked'
              ? 'bg-surface-subtle border-accent ring-1 ring-accent'
              : 'bg-surface border-border hover:bg-surface-subtle/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-fg-muted truncate">
              Bookmarked
            </span>
            <Bookmark
              size={12}
              strokeWidth={1.5}
              className="text-fg-muted shrink-0 hidden sm:block"
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 sm:mt-1.5 flex items-baseline gap-1">
            <span className="text-[18px] sm:text-[22px] font-semibold font-mono tabular-nums text-fg leading-none">
              {data?.bookmarked?.length ?? data?.counts.bookmarked ?? 0}
            </span>
            <span className="text-[11px] text-fg-muted hidden sm:inline">saved</span>
          </div>
        </div>

        {/* Needs Review Card */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveTab('needs_attention')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveTab('needs_attention');
            }
          }}
          className={`p-2.5 sm:p-3 rounded-[6px] border text-left transition-all cursor-pointer select-none ${
            activeTab === 'needs_attention'
              ? 'bg-surface-subtle border-accent ring-1 ring-accent'
              : (data?.counts.needs_review ?? 0) > 0
                ? 'bg-state-warn-bg/25 border-state-warn-border hover:bg-state-warn-bg/35'
                : 'bg-surface border-border hover:bg-surface-subtle/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span
              className={`text-[10px] sm:text-[11px] font-medium uppercase tracking-wider truncate ${
                (data?.counts.needs_review ?? 0) > 0 ? 'text-state-warn-fg' : 'text-fg-muted'
              }`}
            >
              Needs Review
            </span>
            <AlertTriangle
              size={12}
              strokeWidth={1.5}
              className={`shrink-0 hidden sm:block ${
                (data?.counts.needs_review ?? 0) > 0 ? 'text-state-warn-fg' : 'text-fg-muted'
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 sm:mt-1.5 flex items-baseline gap-1">
            <span
              className={`text-[18px] sm:text-[22px] font-semibold font-mono tabular-nums leading-none ${
                (data?.counts.needs_review ?? 0) > 0 ? 'text-state-warn-fg' : 'text-fg'
              }`}
            >
              {data?.counts.needs_review ?? 0}
            </span>
            <span
              className={`text-[11px] hidden sm:inline ${
                (data?.counts.needs_review ?? 0) > 0 ? 'text-state-warn-fg' : 'text-fg-muted'
              }`}
            >
              flagged
            </span>
          </div>
        </div>

        {/* Snoozed Card (Clickable) */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setActiveTab('snoozed')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setActiveTab('snoozed');
            }
          }}
          className={`p-2.5 sm:p-3 rounded-[6px] border text-left transition-all cursor-pointer select-none ${
            activeTab === 'snoozed'
              ? 'bg-surface-subtle border-accent ring-1 ring-accent'
              : 'bg-surface border-border hover:bg-surface-subtle/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="text-[10px] sm:text-[11px] font-medium uppercase tracking-wider text-fg-muted truncate">
              Snoozed
            </span>
            <Pause
              size={12}
              strokeWidth={1.5}
              className="text-fg-muted shrink-0 hidden sm:block"
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 sm:mt-1.5 flex items-baseline gap-1">
            <span className="text-[18px] sm:text-[22px] font-semibold font-mono tabular-nums text-fg-muted leading-none">
              {data?.counts.snoozed ?? 0}
            </span>
            <span className="text-[11px] text-fg-muted hidden sm:inline">held</span>
          </div>
        </div>
      </div>

      {/* Bulk Selection Bar */}
      {selectedIds.size > 0 && (
        <div className="bg-surface border border-accent rounded-[6px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="text-[13px] font-medium text-fg">
            <span className="font-mono font-semibold text-accent">{selectedIds.size}</span>{' '}
            application(s) selected
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="xs"
              loading={bulkLoading}
              onClick={() => void handleBulkAction('applied')}
            >
              Bulk Mark Applied
            </Button>
            <Button
              variant="destructive"
              size="xs"
              loading={bulkLoading}
              onClick={() => void handleBulkAction('skip')}
            >
              Bulk Skip
            </Button>
            <Button variant="ghost" size="xs" onClick={() => setSelectedIds(new Set())}>
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* Notifications / Feedback */}
      {actionFeedback && (
        <div className="bg-state-ok-bg border border-state-ok-border text-state-ok-fg px-4 py-2 rounded-[6px] text-[13px] font-medium">
          {actionFeedback}
        </div>
      )}
      {copyFeedback && (
        <div className="bg-surface-subtle border border-border text-fg px-4 py-2 rounded-[6px] text-[13px] font-medium">
          {copyFeedback}
        </div>
      )}
      {error && (
        <div className="bg-state-danger-bg border border-state-danger-border text-state-danger-fg px-4 py-2 rounded-[6px] text-[13px] font-medium">
          {error}
        </div>
      )}

      {/* Tabs & Workplace Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border gap-2 pb-1">
        <div className="flex gap-2 overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('focus')}
            className={`py-2 px-3 text-[13px] font-medium border-b-2 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
              activeTab === 'focus'
                ? 'border-accent text-fg font-semibold'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            Today&apos;s Focus ({data?.todays_focus.length ?? 0})
          </button>
          <button
            onClick={() => setActiveTab('bookmarked')}
            className={`py-2 px-3 text-[13px] font-medium border-b-2 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
              activeTab === 'bookmarked'
                ? 'border-accent text-fg font-semibold'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            Bookmarked ({data?.bookmarked?.length ?? data?.counts.bookmarked ?? 0})
          </button>
          <button
            onClick={() => setActiveTab('needs_attention')}
            className={`py-2 px-3 text-[13px] font-medium border-b-2 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
              activeTab === 'needs_attention'
                ? 'border-accent text-fg font-semibold'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            Needs Attention ({data?.needs_attention.length ?? 0})
          </button>
          <button
            onClick={() => setActiveTab('snoozed')}
            className={`py-2 px-3 text-[13px] font-medium border-b-2 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
              activeTab === 'snoozed'
                ? 'border-accent text-fg font-semibold'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            Snoozed ({data?.counts.snoozed ?? 0})
          </button>
          <button
            onClick={() => setActiveTab('all')}
            className={`py-2 px-3 text-[13px] font-medium border-b-2 cursor-pointer transition-colors shrink-0 whitespace-nowrap ${
              activeTab === 'all'
                ? 'border-accent text-fg font-semibold'
                : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            All Active ({data?.items.length ?? 0})
          </button>
        </div>

        <Select
          aria-label="Filter manual queue by workplace type"
          size="sm"
          value={workplaceFilter}
          onChange={setWorkplaceFilter}
          className="self-start sm:self-auto shrink-0 mb-1"
          options={[
            { value: 'all', label: 'All Workplaces' },
            { value: 'remote', label: 'Remote Only' },
            { value: 'hybrid', label: 'Hybrid Only' },
            { value: 'onsite', label: 'On-site Only' },
          ]}
        />
      </div>

      {/* Main Split: Queue List on Left, Kit Panel on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1 min-h-[600px]">
        {/* Left: Queue List */}
        <div
          className={`lg:col-span-5 flex flex-col space-y-2 overflow-y-auto max-h-[800px] pr-0 sm:pr-2 ${mobileDetailOpen ? 'hidden lg:flex' : 'flex'}`}
        >
          {loading ? (
            <div className="text-fg-muted text-center py-12 text-[14px]">
              Loading manual queue...
            </div>
          ) : displayedItems.length === 0 ? (
            <div className="text-fg-muted text-center py-12 border border-dashed border-border rounded-[6px] text-[14px]">
              No applications waiting in this view!
            </div>
          ) : (
            displayedItems.map((item) => {
              const isSelected = item.application_id === selectedId;
              const isChecked = selectedIds.has(item.application_id);
              return (
                <div
                  key={item.application_id}
                  onClick={() => {
                    setSelectedId(item.application_id);
                    setMobileDetailOpen(true);
                  }}
                  className={`p-4 rounded-[6px] border text-left cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-accent bg-surface-subtle shadow-xs'
                      : 'border-border hover:border-border-subtle bg-surface hover:bg-surface-subtle/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 flex-1 min-w-0 pr-2">
                      {item.status === 'manual_pending' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectItem(item.application_id);
                          }}
                          aria-label={isChecked ? 'Deselect application' : 'Select application'}
                          className="mt-0.5 text-fg-muted hover:text-accent cursor-pointer shrink-0"
                        >
                          {isChecked ? (
                            <CheckSquare size={15} className="text-accent" aria-hidden="true" />
                          ) : (
                            <Square size={15} aria-hidden="true" />
                          )}
                        </button>
                      )}
                      <div className="min-w-0 flex-1">
                        <h4 className="font-semibold text-fg text-[14px] truncate">{item.title}</h4>
                        <p className="text-[13px] text-fg-muted truncate">{item.company}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleToggleBookmark(item.application_id, !item.bookmarked_at);
                        }}
                        aria-label={item.bookmarked_at ? 'Remove bookmark' : 'Bookmark application'}
                        title={
                          item.bookmarked_at
                            ? 'Remove from Bookmarked'
                            : "Bookmark (move out of Today's Focus)"
                        }
                        className={`p-1 rounded-[4px] border transition-colors cursor-pointer ${
                          item.bookmarked_at
                            ? 'bg-surface-subtle border-accent text-accent'
                            : 'bg-surface border-border text-fg-muted hover:text-fg hover:bg-surface-subtle'
                        }`}
                      >
                        <Bookmark
                          size={13}
                          strokeWidth={1.75}
                          fill={item.bookmarked_at ? 'currentColor' : 'none'}
                          aria-hidden="true"
                        />
                      </button>
                      {item.match_score !== null && (
                        <span className="text-[12px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded-[4px] bg-surface-subtle border border-border text-fg">
                          {item.match_score}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Badges / Warnings */}
                  <div className="mt-2 flex flex-wrap gap-1.5 text-[12px]">
                    <span className="bg-surface-subtle text-fg-muted border border-border px-1.5 py-0.5 rounded-[4px] inline-flex items-center gap-1.5">
                      <SourceLogo source={item.source} size="xs" />
                      <span>{getSourceDisplayName(item.source)}</span>
                    </span>
                    <WorkplaceBadge type={getWorkplaceType(item)} />
                    {item.location && (
                      <span className="bg-surface-subtle text-fg-muted border border-border px-1.5 py-0.5 rounded-[4px]">
                        {item.location}
                      </span>
                    )}
                    {item.may_be_closed && (
                      <StatusChip variant="danger" label="May be closed (>14d)" size="sm" />
                    )}
                    {item.applied_before_warning && (
                      <StatusChip variant="warn" label="Applied before" size="sm" />
                    )}
                    {item.untrusted && (
                      <StatusChip variant="danger" label="Untrusted source" size="sm" />
                    )}
                    {item.needs_attention && (
                      <StatusChip variant="warn" label="Needs attention" size="sm" />
                    )}
                    {item.snoozed_until && new Date(item.snoozed_until).getTime() > Date.now() && (
                      <StatusChip
                        variant="unknown"
                        label={`Snoozed until ${new Date(item.snoozed_until).toLocaleDateString()}`}
                        size="sm"
                      />
                    )}
                  </div>

                  {item.route_reason_explained && (
                    <p className="mt-1.5 text-[12px] text-fg-muted truncate">
                      {item.route_reason_explained}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Right: Kit Side Panel */}
        <div
          className={`lg:col-span-7 bg-surface border border-border rounded-[6px] p-4 sm:p-6 flex flex-col space-y-5 sm:space-y-6 overflow-y-auto max-h-[800px] ${mobileDetailOpen ? 'flex' : 'hidden lg:flex'}`}
        >
          {/* Mobile Back Button */}
          <button
            type="button"
            onClick={() => setMobileDetailOpen(false)}
            className="lg:hidden inline-flex items-center gap-1.5 text-[13px] font-medium text-accent hover:underline cursor-pointer self-start mb-1"
          >
            <ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>Back to manual queue</span>
          </button>
          {kitLoading ? (
            <div className="text-fg-muted text-center py-24 text-[14px] flex items-center justify-center gap-2">
              <Loader2 className="animate-spin shrink-0" size={16} aria-hidden="true" />
              <span>Loading application kit...</span>
            </div>
          ) : !kit ? (
            <div className="text-fg-muted text-center py-24 text-[14px]">
              Select an application from the queue to view its kit.
            </div>
          ) : (
            <>
              {/* Header */}
              <div className="border-b border-border pb-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[18px] font-semibold text-fg">{kit.title}</h3>
                    <p className="text-[14px] text-fg-muted font-medium">{kit.company}</p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-fg-muted mt-1">
                      <SourceLogo source={kit.source} size="xs" />
                      <span>{getSourceDisplayName(kit.source)}</span>
                      <span>•</span>
                      <WorkplaceBadge type={getWorkplaceType(kit)} />
                      <span>
                        • Location: {kit.location || 'Not specified'} • Salary:{' '}
                        {kit.salary || 'Not specified'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2 shrink-0">
                    {kit.match_score !== null && (
                      <div className="text-center bg-surface-subtle border border-border px-3 py-1.5 rounded-[6px]">
                        <span className="block text-[24px] font-mono font-semibold tabular-nums text-accent leading-none">
                          {kit.match_score}
                        </span>
                        <span className="text-[11px] text-fg-muted font-medium uppercase tracking-wider">
                          Fit Score
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Banners */}
                {kit.untrusted && (
                  <div className="mt-3 bg-state-warn-bg border border-state-warn-border text-state-warn-fg p-2.5 rounded-[6px] text-[13px] flex items-center gap-2">
                    <AlertTriangle
                      size={16}
                      strokeWidth={1.5}
                      className="shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Untrusted Source: This job posting arrived while the source adapter circuit
                      was half-open. Verify details carefully.
                    </span>
                  </div>
                )}
                {kit.route_reason_explained && (
                  <div className="mt-2 bg-surface-subtle border border-border text-fg p-2.5 rounded-[6px] text-[13px] flex items-center gap-2">
                    <Info
                      size={16}
                      strokeWidth={1.5}
                      className="text-fg-muted shrink-0"
                      aria-hidden="true"
                    />
                    <span>Route Info: {kit.route_reason_explained}</span>
                  </div>
                )}

                {/* Apply Link & Action Buttons */}
                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  {kit.apply_url ? (
                    <>
                      <a
                        href={kit.apply_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-accent hover:bg-accent-hover text-accent-fg rounded-[6px] font-medium text-[13px] transition-colors"
                      >
                        <span>Open Application ({kit.apply_domain || 'Portal'})</span>
                        <ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />
                      </a>
                      {editedLetter && (
                        <Button variant="secondary" size="sm" onClick={handleOpenAndCopy}>
                          Open &amp; Copy Letter
                        </Button>
                      )}
                    </>
                  ) : (
                    <span className="text-[12px] text-state-danger-fg font-medium">
                      No valid HTTP/HTTPS apply link available
                    </span>
                  )}

                  <Button variant="primary" size="sm" onClick={() => void handleMarkApplied()}>
                    Mark Applied <span className="hidden sm:inline">[a]</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => void handleSkip()}>
                    Skip <span className="hidden sm:inline">[s]</span>
                  </Button>
                  <div className="inline-flex items-center gap-1">
                    <Button variant="secondary" size="sm" onClick={() => void handleSnooze(3)}>
                      Snooze (3d) <span className="hidden sm:inline">[z]</span>
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => void handleSnooze(1)}
                      title="Snooze 1 day"
                    >
                      1d
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => void handleSnooze(7)}
                      title="Snooze 7 days"
                    >
                      7d
                    </Button>
                  </div>
                  <Button
                    variant={kit.bookmarked_at ? 'primary' : 'secondary'}
                    size="sm"
                    icon={Bookmark}
                    aria-pressed={Boolean(kit.bookmarked_at)}
                    onClick={() => void handleToggleBookmark(kit.id, !kit.bookmarked_at)}
                  >
                    {kit.bookmarked_at ? 'Unbookmark' : 'Bookmark'}{' '}
                    <span className="hidden sm:inline">[b]</span>
                  </Button>
                  {kit.contact_email && (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Mail}
                      loading={sendingByEmail}
                      onClick={() => void handleSendByEmail()}
                    >
                      Send by Email
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={Ban}
                    onClick={() => void handleBlockCompanyDnc()}
                  >
                    Block Company
                  </Button>
                </div>

                {/* Optional pre-apply note */}
                <div className="mt-3">
                  <input
                    type="text"
                    aria-label="Application note"
                    value={applyNote}
                    onChange={(e) => setApplyNote(e.target.value)}
                    placeholder="Optional note when marking applied (e.g. referral, portal ID)..."
                    className="w-full text-[12px] px-3 py-1.5 rounded-[6px] border border-border bg-surface-subtle text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  />
                </div>
              </div>

              {/* Skills & Flags */}
              <div className="space-y-2">
                <h5 className="text-[12px] font-medium uppercase tracking-wider text-fg-muted">
                  Skills &amp; Fit Analysis
                </h5>
                <div className="flex flex-wrap gap-1.5">
                  {kit.matched_skills.map((s) => (
                    <span
                      key={s}
                      className="bg-state-ok-bg text-state-ok-fg border border-state-ok-border text-[12px] px-2 py-0.5 rounded-[4px] inline-flex items-center gap-1"
                    >
                      <Check size={12} strokeWidth={1.5} aria-hidden="true" />
                      <span>{s}</span>
                    </span>
                  ))}
                  {kit.missing_skills.map((s) => (
                    <span
                      key={s}
                      className="bg-surface-subtle text-fg-muted border border-border text-[12px] px-2 py-0.5 rounded-[4px]"
                    >
                      - {s}
                    </span>
                  ))}
                  {kit.red_flags.map((rf) => (
                    <span
                      key={rf}
                      className="bg-state-danger-bg text-state-danger-fg border border-state-danger-border text-[12px] px-2 py-0.5 rounded-[4px] font-medium inline-flex items-center gap-1"
                    >
                      <Flag size={12} strokeWidth={1.5} aria-hidden="true" />
                      <span>{rf}</span>
                    </span>
                  ))}
                </div>
              </div>

              {/* Cover Letter Section */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h5 className="text-[12px] font-medium uppercase tracking-wider text-fg-muted">
                    Cover Letter
                  </h5>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="xs"
                      icon={Copy}
                      onClick={() => handleCopyText(editedLetter, 'Cover Letter')}
                    >
                      Copy Letter [c]
                    </Button>
                    <Button
                      variant="primary"
                      size="xs"
                      loading={savingLetter}
                      onClick={() => void handleSaveLetter()}
                    >
                      Save &amp; Validate
                    </Button>
                  </div>
                </div>

                {letterErrors.length > 0 && (
                  <div className="bg-state-danger-bg border border-state-danger-border text-state-danger-fg p-2.5 rounded-[6px] text-[12px] space-y-1">
                    <p className="font-semibold">Guardrail errors:</p>
                    {letterErrors.map((err, idx) => (
                      <p key={idx}>• {err}</p>
                    ))}
                  </div>
                )}

                <textarea
                  value={editedLetter}
                  onChange={(e) => setEditedLetter(e.target.value)}
                  rows={8}
                  className="w-full text-[13px] font-mono p-3 border border-border rounded-[6px] bg-surface text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent leading-relaxed"
                  placeholder="Cover letter text..."
                />
              </div>

              {/* Resume Download (Authenticated via apiFetch) */}
              {kit.resume && (
                <div className="p-3 bg-surface-subtle border border-border rounded-[6px] flex items-center justify-between text-[13px]">
                  <div>
                    <span className="font-semibold text-fg">Recommended Resume:</span>{' '}
                    <span className="text-fg-muted">{kit.resume.label}</span>
                  </div>
                  <Button
                    variant="secondary"
                    size="xs"
                    icon={Download}
                    loading={downloadingResume}
                    onClick={() => void handleDownloadResume()}
                  >
                    Download PDF
                  </Button>
                </div>
              )}

              {/* Quick Copy Profile Answers */}
              <div className="space-y-2">
                <h5 className="text-[12px] font-medium uppercase tracking-wider text-fg-muted">
                  Quick-Copy Candidate Answers
                </h5>
                <div className="flex flex-wrap gap-2">
                  {kit.answers.notice_period ? (
                    <button
                      onClick={() => {
                        if (kit.answers.notice_period) {
                          handleCopyText(kit.answers.notice_period, 'Notice Period');
                        }
                      }}
                      className="px-2.5 py-1 bg-surface-subtle hover:bg-surface border border-border rounded-[4px] text-[12px] text-fg cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Notice: {kit.answers.notice_period}</span>
                      <Copy
                        size={12}
                        strokeWidth={1.5}
                        className="text-fg-muted"
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                  {kit.answers.current_ctc ? (
                    <button
                      onClick={() => {
                        if (kit.answers.current_ctc) {
                          handleCopyText(kit.answers.current_ctc, 'Current CTC');
                        }
                      }}
                      className="px-2.5 py-1 bg-surface-subtle hover:bg-surface border border-border rounded-[4px] text-[12px] text-fg cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Current: {kit.answers.current_ctc}</span>
                      <Copy
                        size={12}
                        strokeWidth={1.5}
                        className="text-fg-muted"
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                  {kit.answers.expected_ctc ? (
                    <button
                      onClick={() => {
                        if (kit.answers.expected_ctc) {
                          handleCopyText(kit.answers.expected_ctc, 'Expected CTC');
                        }
                      }}
                      className="px-2.5 py-1 bg-surface-subtle hover:bg-surface border border-border rounded-[4px] text-[12px] text-fg cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Expected: {kit.answers.expected_ctc}</span>
                      <Copy
                        size={12}
                        strokeWidth={1.5}
                        className="text-fg-muted"
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                  {kit.answers.work_authorisation ? (
                    <button
                      onClick={() => {
                        if (kit.answers.work_authorisation) {
                          handleCopyText(kit.answers.work_authorisation, 'Work Authorisation');
                        }
                      }}
                      className="px-2.5 py-1 bg-surface-subtle hover:bg-surface border border-border rounded-[4px] text-[12px] text-fg cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>Work Auth: {kit.answers.work_authorisation}</span>
                      <Copy
                        size={12}
                        strokeWidth={1.5}
                        className="text-fg-muted"
                        aria-hidden="true"
                      />
                    </button>
                  ) : null}
                  {kit.answers.links &&
                    Object.entries(kit.answers.links).map(([k, url]) => (
                      <button
                        key={k}
                        onClick={() => handleCopyText(url, k)}
                        className="px-2.5 py-1 bg-surface-subtle hover:bg-surface border border-border rounded-[4px] text-[12px] text-fg cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                      >
                        <span>
                          {k}: {url}
                        </span>
                        <Copy
                          size={12}
                          strokeWidth={1.5}
                          className="text-fg-muted"
                          aria-hidden="true"
                        />
                      </button>
                    ))}
                </div>
              </div>

              {/* Job Description (Strictly plain text, NEVER HTML) */}
              <div className="space-y-2">
                <h5 className="text-[12px] font-medium uppercase tracking-wider text-fg-muted">
                  Job Description (Plain Text)
                </h5>
                <div
                  data-testid="job-description-plain"
                  className="p-4 bg-surface-subtle border border-border rounded-[6px] text-[13px] whitespace-pre-wrap text-fg font-mono leading-relaxed"
                >
                  {kit.description}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <PromptModal
        isOpen={showSkipModal}
        title="Skip Application"
        message="Reason for skipping this job:"
        defaultValue="NOT_INTERESTED"
        placeholder="e.g. NOT_INTERESTED"
        suggestions={[
          'NOT_INTERESTED',
          'LOW_PAY',
          'WRONG_STACK',
          'LOCATION_MISMATCH',
          'ALREADY_APPLIED',
        ]}
        confirmLabel="Skip Job"
        onConfirm={(reason) => void handleConfirmSkip(reason)}
        onCancel={() => setShowSkipModal(false)}
      />

      <AlertModal
        isOpen={alertState !== null}
        title={alertState?.title || 'Notice'}
        message={alertState?.message || ''}
        variant="danger"
        onClose={() => setAlertState(null)}
      />
    </div>
  );
}
