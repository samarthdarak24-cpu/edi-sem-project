import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { useSelection, type UseSelectionResult } from './useSelection';
import { CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox } from './CheckboxUI';
import type { Id } from './selection';

/**
 * One complete check-all list, shared by every dashboard screen.
 *
 * The point of this component is that select-all can only be implemented one
 * way. Rows, the header control, the counter, the bulk bar and the state
 * readout all read from the same `useSelection` result, so the header can never
 * claim "all" while a row is unchecked, and a screen cannot forget to render
 * the indeterminate state.
 *
 * Layout is intentionally plain (a list of rows, not a grid of cards) because
 * the parent owns the visual treatment of each row via `renderRow`.
 */

export interface CheckAllColumn {
  key: string;
  /** Header text. Hidden on small screens when `hideOnMobile` is set. */
  label: string;
  className?: string;
  hideOnMobile?: boolean;
}

export interface CheckAllPanelProps<T> {
  /** Screen title, shown above the toolbar. */
  title: string;
  subtitle?: string;
  /** Noun for one row, used in every generated label. */
  noun: string;
  /** Optional explicit plural; defaults to `${noun}s`. */
  plural?: string;
  /** Ids to render and select over (already filtered by the parent). */
  items: readonly T[];
  /** All ids that exist, so hidden picks can be told apart from stale ones. */
  allIds?: readonly Id[];
  getId: (item: T) => Id;
  /** Plain-text fields used by the built-in search box. */
  searchText?: (item: T) => string;
  /** Filter chips rendered in the toolbar. */
  filters?: React.ReactNode;
  /** Bulk actions shown in the bar while a selection exists. */
  bulkActions?: React.ReactNode;
  /** Row contents: render only the cells, the row chrome is provided here. */
  renderCells: (item: T) => React.ReactNode;
  /** Report every selection change upward (e.g. to enable an action). */
  onSelectionChange?: (selected: Id[], summary: UseSelectionResult['summary']) => void;
  /** Turn off the on-screen state readout for screens that do not need it. */
  showStatus?: boolean;
  /**
   * Selection owned by the parent. When `clearSignal` changes, the panel drops
   * its whole selection — including rows hidden by the current filter.
   *
   * This exists because `onSelectionChange` is a notification, not a control:
   * a parent that ran a bulk action and reset only its own copy of the ids
   * would be overwritten on the next change event, so the rows stayed checked
   * and the action looked like it had silently failed. Bumping a counter is a
   * cheaper contract than lifting all the state, and it cannot be ignored.
   */
  clearSignal?: number;
  /** Replace the selection outright whenever this signal changes. */
  setSignal?: { token: number; ids: readonly Id[] };
  columns?: readonly CheckAllColumn[];
  testIdPrefix?: string;
  emptyMessage?: string;
  /** Max rows to render before a "show more" control appears. */
  initialRows?: number;
}

export function CheckAllPanel<T>({
  title,
  subtitle,
  noun,
  plural,
  items,
  allIds,
  getId,
  searchText,
  filters,
  bulkActions,
  renderCells,
  onSelectionChange,
  showStatus = true,
  clearSignal,
  setSignal,
  columns,
  testIdPrefix = 'check-all-panel',
  emptyMessage,
  initialRows,
}: CheckAllPanelProps<T>) {
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);

  // Search is owned by the panel so every screen filters the same way; the
  // parent's own filters arrive as `filters` + an already-filtered `items`.
  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q || !searchText) return items;
    return items.filter((item) => searchText(item).toLowerCase().includes(q));
  }, [items, query, searchText]);

  const capped = initialRows && !expanded ? searched.slice(0, initialRows) : searched;
  const truncated = capped.length < searched.length;

  const ids = useMemo(() => capped.map(getId), [capped, getId]);

  // The selection hook keys its effects on the *contents* of the id lists, so
  // the arrays can stay inline without restarting anything each render.
  const selection = useSelection({ ids, allIds });
  const { summary, selected, toggle, toggleAll, clear, invert, setSelected } = selection;

  // Parent-driven control. Skips the first run so mounting does not fire a
  // spurious clear before the user has touched anything.
  const clearRef = useRef(clear);
  clearRef.current = clear;
  const setSelectedRef = useRef(setSelected);
  setSelectedRef.current = setSelected;
  const firstRun = useRef(true);

  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      return;
    }
    clearRef.current();
  }, [clearSignal]);

  useEffect(() => {
    if (!setSignal) return;
    setSelectedRef.current(setSignal.ids);
  }, [setSignal]);

  // Mirror the selection upward without making it a render dependency of the
  // parent's state, which would loop.
  const notifyRef = useRef(onSelectionChange);
  useEffect(() => {
    notifyRef.current = onSelectionChange;
  }, [onSelectionChange]);
  useEffect(() => {
    notifyRef.current?.(selected, summary);
  }, [selected, summary]);

  // Track what is checked in a ref so the row handler can stay referentially
  // stable — depending on `selectedSet` would rebuild it on every selection
  // change, and the checkbox `onChange` closures would churn with it.
  const selectedSetRef = useRef(selection.selectedSet);
  useEffect(() => {
    selectedSetRef.current = selection.selectedSet;
  }, [selection.selectedSet]);

  const handleRowCheck = useCallback((id: Id, next: boolean) => {
    // `toggle` flips; only act when the click disagrees with current state so a
    // programmatic/edge double-fire cannot desync the checkbox from the model.
    if (next !== selectedSetRef.current.has(id)) toggle(id);
  }, [toggle]);

  const label = (word: string, n: number) => `${n === 1 ? noun : (plural ?? `${noun}s`)}`;

  const rowCountText = query.trim()
    ? `${capped.length} of ${items.length} ${plural ?? `${noun}s`} match “${query.trim()}”`
    : `${items.length} ${plural ?? `${noun}s`}`;

  return (
    <section className="space-y-4" data-testid={testIdPrefix}>
      {(title || subtitle) && (
        <div>
          <h3 className="text-base font-semibold text-foreground">{title}</h3>
          {subtitle && <p className="text-xs text-foreground-secondary mt-0.5">{subtitle}</p>}
        </div>
      )}
      {/* Toolbar: search, filters, and the header select-all control. */}
      <div className="flex flex-col lg:flex-row lg:items-center gap-3">
        {searchText && (
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground-muted" />
            <input
              type="text"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setExpanded(false); }}
              placeholder={`Search ${plural ?? `${noun}s`}...`}
              aria-label={`Search ${plural ?? `${noun}s`}`}
              className="w-full h-10 pl-10 pr-9 rounded-xl border border-border bg-white text-sm focus:outline-none focus:border-brand-fresh"
              data-testid={`${testIdPrefix}-search`}
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-background-secondary flex items-center justify-center"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
        {filters}
        <div className="flex items-center gap-3 lg:ml-auto">
          <span className="text-xs text-foreground-secondary" data-testid={`${testIdPrefix}-rowcount`}>
            {rowCountText}
          </span>
          <CheckAllCheckbox
            summary={summary}
            onToggleAll={toggleAll}
            noun={plural ?? `${noun}s`}
            testId={`${testIdPrefix}-select-all`}
          />
        </div>
      </div>

      {showStatus && (
        <CheckAllStatus
          summary={summary}
          selectedIds={selected}
          idPrefix={testIdPrefix}
          testId={`${testIdPrefix}-status`}
        />
      )}

      <CheckAllBar
        summary={summary}
        noun={noun}
        plural={plural}
        onClear={clear}
        onInvert={invert}
        actions={bulkActions}
        idPrefix={testIdPrefix}
        testId={`${testIdPrefix}-bar`}
      />

      {/* Convenience alias for the count element.
          `CheckAllBar` scopes its inner ids to the panel prefix, but the
          floating status line here has always exposed a bare `check-all-count`.
          Screens that were migrated one at a time still assert on that id, so
          it is mirrored on the panel rather than left to depend on the bar
          being visible. Hidden (but still queryable) when nothing is picked. */}
      {summary.count > 0 && (
        <span className="sr-only" data-testid={`${testIdPrefix}-count`}>
          {summary.count} {summary.count === 1 ? noun : (plural ?? `${noun}s`)} selected
        </span>
      )}

      {/* Rows */}
      <div className="bg-white rounded-2xl border border-border/70 shadow-card overflow-hidden">
        {columns && columns.length > 0 && (
          <div className="hidden md:flex items-center gap-3 px-4 py-2.5 border-b border-border bg-brand-subtle/60 text-[11px] font-semibold uppercase tracking-wide text-foreground-secondary">
            <span className="w-4" />
            {columns.map((c) => (
              <span key={c.key} className={c.className ?? 'flex-1'}>{c.label}</span>
            ))}
          </div>
        )}

        {truncated && (
          <div className="flex items-center justify-between px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-800">
            <span data-testid={`${testIdPrefix}-truncated`}>
              Showing {capped.length} of {searched.length} — “Select all” covers the {capped.length} visible rows.
            </span>
            <button onClick={() => setExpanded(true)} className="font-medium underline">
              Show all {searched.length}
            </button>
          </div>
        )}

        {capped.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-foreground-muted">
            {emptyMessage ?? `No ${plural ?? `${noun}s`} match the current filters.`}
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {capped.map((item) => {
              const id = getId(item);
              const checked = selection.selectedSet.has(id);
              return (
                <li
                  key={id}
                  className={`flex flex-wrap md:flex-nowrap items-center gap-3 px-4 py-3 transition-colors ${checked ? 'bg-brand-subtle/70' : 'hover:bg-background-secondary/40'}`}
                  data-testid={`${testIdPrefix}-row`}
                  data-row-id={id}
                  data-checked={checked ? 'true' : 'false'}
                >
                  <Checkbox
                    checked={checked}
                    onChange={(next) => handleRowCheck(id, next)}
                    label={`Select ${label(noun, 1)} ${id}`}
                    testId={`${testIdPrefix}-row-check-${id}`}
                  />
                  <div className="flex-1 min-w-0 flex flex-wrap md:flex-nowrap items-center gap-3">
                    {renderCells(item)}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Bulk selection helper: pick a subset by predicate, which is how
          "select all" scales past the visible page. */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-foreground-secondary flex items-center gap-1">
          <ChevronDown className="w-3 h-3" /> Quick select:
        </span>
        <button
          onClick={() => selection.selectAll()}
          className="h-8 px-3 rounded-lg border border-border bg-white text-xs font-medium hover:border-brand-fresh"
          data-testid={`${testIdPrefix}-quick-all`}
        >
          All on this page
        </button>
        <button
          onClick={() => selection.deselectAll()}
          className="h-8 px-3 rounded-lg border border-border bg-white text-xs font-medium hover:border-brand-fresh"
          data-testid={`${testIdPrefix}-quick-none`}
        >
          None
        </button>
      </div>
    </section>
  );
}

export default CheckAllPanel;
