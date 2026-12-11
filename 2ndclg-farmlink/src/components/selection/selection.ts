// Pure selection model shared by every "select all" surface in the app.
//
// Every dashboard list used to grow its own ad-hoc Set of checked ids, which is
// how the bugs crept in: the header checkbox never showed a partial state, and
// "select all" only ever touched the rows that happened to be visible, so a
// filter change silently dropped or kept the wrong rows. The rules below are
// the contract we want everywhere, expressed as plain functions so they can be
// unit-tested and asserted on without a DOM.

export type Id = string;

/** The tri-state an "all" control can be in. */
export type CheckAllState = 'none' | 'partial' | 'all';

export interface SelectionSummary {
  /** Number of currently checked rows. */
  count: number;
  /** Number of rows the selection could apply to (the visible page/filter). */
  total: number;
  /** Rows checked but no longer present in the current universe. */
  hidden: number;
  /** Rows checked on this page. */
  visibleCount: number;
  /** true when every visible row is checked and there is at least one row. */
  all: boolean;
  /** true when some, but not all, visible rows are checked. */
  some: boolean;
  /** true when no visible row is checked. */
  none: boolean;
  /** The state to hand to the header control. */
  state: CheckAllState;
  /** Row count that "select all" would apply. */
  selectable: number;
  /** Unchecked rows on the current page, in list order. */
  missing: Id[];
  /** % of the current page that is checked, rounded. */
  percent: number;
}

/** Toggle a single row on or off. Always returns a new Set. */
export function toggle(selected: ReadonlySet<Id>, id: Id): Set<Id> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Select every id in `ids` (additive — existing picks are preserved). */
export function selectAll(selected: ReadonlySet<Id>, ids: readonly Id[]): Set<Id> {
  const next = new Set(selected);
  for (const id of ids) next.add(id);
  return next;
}

/** Clear every id in `ids` (other picks outside the list survive). */
export function deselectAll(selected: ReadonlySet<Id>, ids: readonly Id[]): Set<Id> {
  const next = new Set(selected);
  for (const id of ids) next.delete(id);
  return next;
}

/**
 * The single behaviour the header checkbox needs: if everything on the page is
 * already checked, uncheck the page; otherwise complete the page.
 */
export function toggleAll(selected: ReadonlySet<Id>, ids: readonly Id[]): Set<Id> {
  return isAllSelected(selected, ids)
    ? deselectAll(selected, ids)
    : selectAll(selected, ids);
}

/** Invert the page: checked rows become unchecked and vice versa. */
export function invert(selected: ReadonlySet<Id>, ids: readonly Id[]): Set<Id> {
  const next = new Set(selected);
  for (const id of ids) {
    if (next.has(id)) next.delete(id);
    else next.add(id);
  }
  return next;
}

/** Comma-free helper: the checked ids that still exist in `ids`, in list order. */
export function selectedInOrder(selected: ReadonlySet<Id>, ids: readonly Id[]): Id[] {
  return ids.filter((id) => selected.has(id));
}

export function isAllSelected(selected: ReadonlySet<Id>, ids: readonly Id[]): boolean {
  return ids.length > 0 && ids.every((id) => selected.has(id));
}

export function isSomeSelected(selected: ReadonlySet<Id>, ids: readonly Id[]): boolean {
  const hits = ids.reduce((n, id) => (selected.has(id) ? n + 1 : n), 0);
  return hits > 0 && hits < ids.length;
}

export function checkAllState(selected: ReadonlySet<Id>, ids: readonly Id[]): CheckAllState {
  if (isAllSelected(selected, ids)) return 'all';
  if (isSomeSelected(selected, ids)) return 'partial';
  return 'none';
}

/**
 * Everything the UI needs to render a truthful header control and counter.
 *
 * Note `count` is the selection size — possibly larger than the page — while
 * `visibleCount` is how much of the page is covered. Keeping both visible is
 * what stops "3 of 12 selected" from looking wrong after a filter change.
 */
export function summarize(selected: ReadonlySet<Id>, ids: readonly Id[]): SelectionSummary {
  const visibleCount = ids.reduce((n, id) => (selected.has(id) ? n + 1 : n), 0);
  const count = selected.size;
  const total = ids.length;
  const all = total > 0 && visibleCount === total;
  const some = visibleCount > 0 && !all;
  const missing = ids.filter((id) => !selected.has(id));
  return {
    count,
    total,
    hidden: Math.max(0, count - visibleCount),
    visibleCount,
    all,
    some,
    none: visibleCount === 0,
    state: all ? 'all' : some ? 'partial' : 'none',
    selectable: missing.length,
    missing,
    percent: total === 0 ? 0 : Math.round((visibleCount / total) * 100),
  };
}

/**
 * Drop ids that no longer exist anywhere in the data set.
 *
 * Called when the underlying rows change (a record deleted, a refresh landed)
 * so a stale id can never be acted on. Ids that are merely filtered out are
 * deliberately kept, so narrowing a search does not throw away the selection.
 */
export function reconcile(selected: ReadonlySet<Id>, allKnownIds: readonly Id[]): Set<Id> {
  const known = new Set(allKnownIds);
  const next = new Set<Id>();
  for (const id of selected) if (known.has(id)) next.add(id);
  return next;
}

/** Human-readable state, used in the on-screen verification readout. */
export function describeState(state: CheckAllState): string {
  if (state === 'all') return 'All selected';
  if (state === 'partial') return 'Partial selection';
  return 'None selected';
}

/** Deterministic key for "are these two selections the same?" */
export function sameSelection(a: ReadonlySet<Id>, b: ReadonlySet<Id>): boolean {
  if (a.size !== b.size) return false;
  for (const id of a) if (!b.has(id)) return false;
  return true;
}
