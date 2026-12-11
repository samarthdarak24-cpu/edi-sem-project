import React, { useCallback, useEffect, useRef } from 'react';
import { Check, Minus } from 'lucide-react';
import {
  describeState,
  type CheckAllState,
  type Id,
  type SelectionSummary,
} from './selection';

// The single checkbox used by every list in the app.
//
// It is a real <input type="checkbox"> so keyboard, labels and assistive tech
// behave, with `indeterminate` set through the DOM property because React has
// no attribute for it — that missing property is exactly why the original
// header controls could never show "some rows checked".

export interface CheckboxProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Renders the dash state. Ignored when `checked` is true. */
  indeterminate?: boolean;
  label: string;
  /** Visual size. `sm` for dense table cells, `md` for toolbars. */
  size?: 'sm' | 'md';
  disabled?: boolean;
  className?: string;
  testId?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  indeterminate = false,
  label,
  size = 'sm',
  disabled = false,
  className = '',
  testId,
}) => {
  const ref = useRef<HTMLInputElement>(null);

  // `indeterminate` is a DOM-only property with no React equivalent, so it has
  // to be pushed onto the node after every render.
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate && !checked;
  }, [indeterminate, checked]);

  const box = size === 'sm' ? 'w-4 h-4 rounded' : 'w-5 h-5 rounded-md';

  return (
    <label
      className={`relative inline-flex items-center justify-center cursor-pointer select-none ${disabled ? 'opacity-50 cursor-not-allowed' : ''} ${className}`}
      title={label}
      data-testid={testId}
    >
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-label={label}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`${box} border flex items-center justify-center transition-colors
          bg-white border-border peer-focus-visible:ring-2 peer-focus-visible:ring-brand-fresh/50
          peer-checked:bg-brand-deep peer-checked:border-brand-deep
          ${indeterminate && !checked ? 'bg-brand-subtle border-brand-primary' : ''}`}
      >
        {checked && <Check className="w-3 h-3 text-white" strokeWidth={3} />}
        {!checked && indeterminate && <Minus className="w-3 h-3 text-brand-deep" strokeWidth={3} />}
      </span>
    </label>
  );
};

/**
 * The header control that selects everything currently on screen.
 *
 * Tri-state (off / partial / on) and the counter both come straight from the
 * shared `summarize()` result, so the header can never disagree with the rows.
 */
export interface CheckAllCheckboxProps {
  summary: SelectionSummary;
  onToggleAll: () => void;
  /** Noun used in the accessibility label, e.g. "farmers". */
  noun?: string;
  testId?: string;
}

export const CheckAllCheckbox: React.FC<CheckAllCheckboxProps> = ({
  summary,
  onToggleAll,
  noun = 'items',
  testId = 'check-all',
}) => (
  <div className="flex items-center gap-2.5" data-testid="check-all-control">
    <Checkbox
      checked={summary.all}
      indeterminate={summary.some}
      onChange={onToggleAll}
      label={
        summary.all
          ? `Deselect all ${noun} (${summary.total})`
          : `Select all ${noun} (${summary.total})`
      }
      size="md"
      testId={testId}
    />
    <span className="text-xs sm:text-sm text-foreground-secondary">
      {summary.total === 0
        ? `No ${noun} to select`
        : summary.all
          ? `Deselect all ${summary.total}`
          : `Select all ${summary.total}`}
    </span>
  </div>
);

/**
 * Bulk action bar, shown only while something is checked.
 *
 * It also carries the "Showing N of M" hint, which is the fix for select-all
 * only ever covering the visible page: the number is stated rather than left
 * for the user to infer.
 */
export interface CheckAllBarProps {
  summary: SelectionSummary;
  /** Label for the rows, e.g. "batch" -> "3 batches selected". */
  noun: string;
  plural?: string;
  /**
   * Bulk actions. Pass a node for a fixed set of controls, or a function to
   * receive the selected ids and the `clear` callback — the latter keeps the
   * action wired to exactly what is checked, including picks that are
   * currently filtered out, and lets the action reset the selection itself.
   */
  actions?:
    | React.ReactNode
    | ((selectedIds: readonly Id[], clear: () => void) => React.ReactNode);
  /**
   * The checked ids, required when `actions` is a function so it can be called
   * with the real selection.
   */
  selectedIds?: readonly Id[];
  onClear: () => void;
  onInvert?: () => void;
  /** Prefix for the inner `data-testid`s, so scoped screens match. */
  idPrefix?: string;
  testId?: string;
}

export const CheckAllBar: React.FC<CheckAllBarProps> = ({
  summary,
  noun,
  plural,
  actions,
  selectedIds,
  onClear,
  onInvert,
  idPrefix = 'check-all',
  testId,
}) => {
  const word = summary.count === 1 ? noun : (plural ?? `${noun}s`);
  if (summary.count === 0) return null;

  const bulkActions = typeof actions === 'function'
    ? (actions as (ids: readonly Id[], clear: () => void) => React.ReactNode)(selectedIds ?? [], onClear)
    : actions;

  return (
    <div
      className="flex flex-wrap items-center gap-3 rounded-xl border border-brand-primary/25 bg-brand-subtle px-4 py-2.5"
      data-testid={testId ?? `${idPrefix}-bar`}
    >
      <span className="text-sm font-medium text-brand-deep" data-testid={`${idPrefix}-count`}>
        {summary.count} {word} selected
      </span>
      {summary.hidden > 0 && (
        <span className="text-xs text-foreground-secondary" data-testid={`${idPrefix}-hidden`}>
          ({summary.hidden} outside the current filter)
        </span>
      )}
      <span className="text-xs text-foreground-secondary" data-testid={`${idPrefix}-page`}>
        {summary.visibleCount} of {summary.total} on this page
      </span>
      <div className="ml-auto flex items-center gap-2">
        {onInvert && (
          <button
            onClick={onInvert}
            className="h-8 px-3 rounded-lg border border-border bg-white text-xs font-medium text-foreground hover:border-brand-fresh"
          >
            Invert page
          </button>
        )}
        <button
          onClick={onClear}
          className="h-8 px-3 rounded-lg border border-border bg-white text-xs font-medium text-foreground hover:border-brand-fresh"
          data-testid={`${idPrefix}-clear`}
        >
          Clear selection
        </button>
        {bulkActions}
      </div>
    </div>
  );
};

/**
 * Always-visible readout of the check-all state.
 *
 * This is the verification surface: the raw state, the counts and the actual
 * ids are printed so a person can confirm the feature works without opening
 * devtools, and the tests can assert on real rendered text.
 */
export interface CheckAllStatusProps {
  summary: SelectionSummary;
  selectedIds: readonly Id[];
  /** Minimum ids to print before collapsing into a "+N more" suffix. */
  maxIds?: number;
  /**
   * Prefix for the inner `data-testid`s. `CheckAllStatus` makes no assumption
   * about where it is used, so callers that scope their ids (e.g. the orders
   * table) get matching children rather than a hardcoded set.
   */
  idPrefix?: string;
  testId?: string;
}

export const CheckAllStatus: React.FC<CheckAllStatusProps> = ({
  summary,
  selectedIds,
  maxIds = 8,
  idPrefix = 'check-all',
  testId,
}) => {
  const shown = selectedIds.slice(0, maxIds);
  const extra = selectedIds.length - shown.length;
  const tone =
    summary.state === 'all'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
      : summary.state === 'partial'
        ? 'border-amber-200 bg-amber-50 text-amber-800'
        : 'border-border bg-white text-foreground-secondary';

  return (
    <div
      className={`rounded-xl border px-4 py-3 text-xs ${tone}`}
      data-testid={testId ?? `${idPrefix}-status`}
      /* Machine-readable mirrors of the labels below, published as attributes
         rather than hidden text so they never leak into the rendered copy or
         into text extraction. */
      data-state={summary.state}
      data-selected-ids={shown.join(',')}
      data-selected-extra={extra}
      data-selected-count={summary.count}
      data-visible-count={summary.visibleCount}
      data-total-count={summary.total}
      data-percent={summary.percent}
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-semibold" data-testid={`${idPrefix}-state`}>
          {describeState(summary.state)}
        </span>
        <span data-testid={`${idPrefix}-selected-count`}>
          {summary.count} selected
        </span>
        <span data-testid={`${idPrefix}-visible-count`}>
          {summary.visibleCount} of {summary.total} shown
        </span>
        <span data-testid={`${idPrefix}-percent`}>{summary.percent}%</span>
      </div>
      {shown.length > 0 && (
        <p className="mt-1.5 text-[11px]">
          Selected: {shown.join(', ')}
          {extra > 0 ? ` and ${extra} more` : ''}
        </p>
      )}
    </div>
  );
};

/**
 * Remembers the last row the user clicked, so a shift-click can extend the
 * range. Exported from here rather than a component file so fast refresh keeps
 * working.
 */
export function useLastClickedRef() {
  const lastClicked = useRef<Id | null>(null);
  const remember = useCallback((id: Id) => {
    lastClicked.current = id;
  }, []);
  return { lastClicked, remember };
}

export type { CheckAllState };
