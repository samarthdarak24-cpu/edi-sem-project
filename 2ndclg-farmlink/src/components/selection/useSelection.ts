import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  deselectAll as deselectAllFn,
  invert as invertFn,
  reconcile,
  sameSelection,
  selectAll as selectAllFn,
  selectedInOrder,
  summarize,
  toggle as toggleFn,
  toggleAll as toggleAllFn,
  type Id,
  type SelectionSummary,
} from './selection';

export interface UseSelectionOptions {
  /**
   * Ids the selection is allowed to reach. `selectAll` and the header control
   * operate on this list; pass the *filtered/visible* rows so "select all"
   * matches what the user can actually see.
   */
  ids: readonly Id[];
  /**
   * Every id that still exists in the data set, regardless of filtering.
   * Used to drop stale ids when rows disappear. Defaults to `ids`, which is
   * correct for screens without a filter.
   */
  allIds?: readonly Id[];
  /** Optional initial picks (e.g. restoring a saved batch). */
  initial?: readonly Id[];
  /** Called whenever the selection changes. */
  onChange?: (selected: Set<Id>) => void;
}

export interface UseSelectionResult {
  /** The checked ids as an array, in the order of the current list. */
  selected: Id[];
  /** The same ids as a Set, for O(1) row lookups. */
  selectedSet: Set<Id>;
  /** Counters, tri-state and derived flags for the header/counter UI. */
  summary: SelectionSummary;
  /** Toggle one row. */
  toggle: (id: Id) => void;
  /** Toggle the whole current page (what the header checkbox calls). */
  toggleAll: () => void;
  /** Force-select the whole current page. */
  selectAll: () => void;
  /** Force-clear the whole current page. */
  deselectAll: () => void;
  /** Clear everything, including picks hidden by the current filter. */
  clear: () => void;
  /** Invert the current page. */
  invert: () => void;
  /** Replace the selection outright. */
  setSelected: (ids: readonly Id[]) => void;
  isSelected: (id: Id) => boolean;
}

/**
 * Selection state for a list, with the check-all semantics the dashboards need.
 *
 * The two behaviours worth calling out, because they were the source of the
 * original bugs:
 *
 *  1. Header state is derived, never stored. `summary.state` is recomputed from
 *     the live list every render, so unchecking a single row in the detail
 *     panel immediately flips the header from "all" to "partial".
 *  2. `ids` drives scope. When a filter narrows the list, the selection keeps
 *     the filtered-out picks (so clearing a search restores them) but the
 *     header control and counter reflect the rows on screen.
 */
export function useSelection({
  ids,
  allIds,
  initial,
  onChange,
}: UseSelectionOptions): UseSelectionResult {
  const [selectedSet, setSelectedSet] = useState<Set<Id>>(
    () => new Set(initial ?? []),
  );

  // Keep the callback in a ref so `onChange` identity changes do not churn the
  // updaters below (and cannot cause a render loop through a parent's setState).
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // `ids` and `allIds` are almost always inline `map()` results, so their array
  // identity changes on every render. Depending on the arrays directly would
  // rebuild every callback each paint and re-run the reconcile effect forever
  // ("Maximum update depth exceeded"). The joined key is a stable projection of
  // their contents, so it is what the effects and `useMemo`s watch instead.
  const idsKey = ids.join('\u0000');
  const knownIds = allIds ?? ids;
  const knownKey = knownIds.join('\u0000');

  // Latest values behind refs so the stable callbacks below can read them
  // without taking them as dependencies.
  const idsRef = useRef(ids);
  const knownIdsRef = useRef(knownIds);
  useEffect(() => {
    idsRef.current = ids;
    knownIdsRef.current = knownIds;
  });

  // One shared commit path: it de-duplicates no-op updates and notifies the
  // parent exactly once per real change.
  const apply = useCallback((updater: (prev: Set<Id>) => Set<Id>) => {
    setSelectedSet((prev) => {
      const next = updater(prev);
      if (sameSelection(prev, next)) return prev;
      onChangeRef.current?.(next);
      return next;
    });
  }, []);

  // Drop ids whose row no longer exists. Filtered-out ids survive on purpose.
  useEffect(() => {
    const known = knownIdsRef.current;
    apply((prev) => reconcile(prev, known));
    // `knownKey` is the stable projection of knownIds; watching the array itself
    // would re-run this on every render for callers building it inline.
  }, [knownKey, apply]);

  const summary = useMemo(
    () => summarize(selectedSet, ids),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedSet, idsKey],
  );

  // `selected` must list the whole selection, not just the visible slice.
  // Projecting through `ids` alone dropped every pick hidden by the current
  // filter, so a bulk action reading this list acted on the wrong rows while
  // the counter (built from the Set) still said the larger number.
  const selected = useMemo(() => {
    const visible = selectedInOrder(selectedSet, idsRef.current);
    const seen = new Set(visible);
    const hidden: Id[] = [];
    for (const id of selectedSet) {
      if (!seen.has(id)) hidden.push(id);
    }
    return [...visible, ...hidden];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSet, idsKey]);

  // Every mutator reads the current state from inside the updater and the row
  // list from a ref, so each one has an empty dependency list and keeps a
  // stable identity across renders.
  const toggle = useCallback(
    (id: Id) => apply((prev) => toggleFn(prev, id)),
    [apply],
  );

  const toggleAll = useCallback(
    () => apply((prev) => toggleAllFn(prev, idsRef.current)),
    [apply],
  );

  const selectAll = useCallback(
    () => apply((prev) => selectAllFn(prev, idsRef.current)),
    [apply],
  );

  const deselectAll = useCallback(
    () => apply((prev) => deselectAllFn(prev, idsRef.current)),
    [apply],
  );

  const invert = useCallback(
    () => apply((prev) => invertFn(prev, idsRef.current)),
    [apply],
  );

  const clear = useCallback(() => apply(() => new Set<Id>()), [apply]);

  const setSelected = useCallback(
    (next: readonly Id[]) => apply(() => new Set(next)),
    [apply],
  );

  const isSelected = useCallback(
    (id: Id) => selectedSet.has(id),
    [selectedSet],
  );

  return {
    selected,
    selectedSet,
    summary,
    toggle,
    toggleAll,
    selectAll,
    deselectAll,
    clear,
    invert,
    setSelected,
    isSelected,
  };
}
