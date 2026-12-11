import React, { useMemo } from 'react';
import { CheckAllBar, CheckAllCheckbox, CheckAllStatus, Checkbox } from '../selection/CheckboxUI';
import { useSelection } from '../selection/useSelection';
import type { Id } from '../selection/selection';

/**
 * The dashboard's shared data table, with check-all built in.
 *
 * The admin console alone had seven near-identical copies of the same
 * `<table>`: same header styling, same empty state, same `colSpan` guess. The
 * FPO and buyer consoles added several more. Adding select-all to each one
 * separately would have produced a dozen subtly different behaviours — which is
 * exactly the class of bug this whole feature set exists to remove — so the
 * table itself lives here and every caller gets the same semantics.
 *
 * `getId` is required rather than using the array index: an index key is
 * unstable the moment a filter reorders the rows, and selection would then
 * point at the wrong record.
 */

export interface DataTableColumn {
  key: string;
  label: string;
  /** Keep the cell hidden below `md`, matching the header. */
  hideOnMobile?: boolean;
  /** Right-align (amounts, dates). */
  align?: 'left' | 'right' | 'center';
}

export interface DataTableProps<T> {
  /** Human name for the row type, used in every generated label. */
  noun: string;
  plural?: string;
  rows: readonly T[];
  /**
   * Every row that still exists, regardless of the active filter. Lets picks
   * survive a filter change instead of being silently dropped.
   */
  allIds: readonly Id[];
  getId: (row: T) => Id;
  columns: readonly DataTableColumn[];
  /** Cell contents; return one element per column, in `columns` order. */
  renderCells: (row: T) => React.ReactNode;
  /**
   * Optional bulk actions. Either a fixed node, or a function that receives
   * the currently selected ids so the actions can act on exactly those rows.
   *
   * When a function is passed the table also hands over `clear`, and every
   * bulk action in this app is expected to call it once it has run: leaving
   * rows checked after the action completed is how a stale selection silently
   * leaks into the next action.
   */
  bulkActions?:
    | React.ReactNode
    | ((selectedIds: readonly Id[], clear: () => void) => React.ReactNode);
  emptyMessage?: string;
  /** Prefix for every `data-testid` this table renders. */
  testIdPrefix: string;
  /** Extra controls rendered next to the select-all checkbox. */
  toolbarExtra?: React.ReactNode;
}

const alignClass = (align: DataTableColumn['align']) =>
  align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';

export function DataTable<T>({
  noun,
  plural,
  rows,
  allIds,
  getId,
  columns,
  renderCells,
  bulkActions,
  emptyMessage,
  testIdPrefix,
  toolbarExtra,
}: DataTableProps<T>) {
  const ids = useMemo(() => rows.map(getId), [rows, getId]);
  const selection = useSelection({ ids, allIds });

  return (
    <div className="mt-5 space-y-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <CheckAllCheckbox
          summary={selection.summary}
          onToggleAll={selection.toggleAll}
          noun={plural ?? `${noun}s`}
          testId={`${testIdPrefix}-check-all`}
        />
        <span className="text-xs text-foreground-muted font-mono" data-testid={`${testIdPrefix}-rowcount`}>
          {rows.length} of {allIds.length} {plural ?? `${noun}s`} shown
        </span>
        {toolbarExtra}
      </div>

      <CheckAllStatus
        summary={selection.summary}
        selectedIds={selection.selected}
        idPrefix={`${testIdPrefix}-check-all`}
      />

      <CheckAllBar
        summary={selection.summary}
        noun={noun}
        plural={plural}
        onClear={selection.clear}
        onInvert={selection.invert}
        idPrefix={`${testIdPrefix}-check-all`}
        actions={bulkActions}
        selectedIds={selection.selected}
      />

      <div className="rounded-2xl border border-border overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wider text-foreground-muted border-b border-border bg-background-secondary/40">
              <th className="py-3 px-4 w-10">
                <Checkbox
                  checked={selection.summary.all}
                  indeterminate={selection.summary.some}
                  onChange={selection.toggleAll}
                  label={
                    selection.summary.all
                      ? `Deselect all ${plural ?? `${noun}s`}`
                      : `Select all ${plural ?? `${noun}s`}`
                  }
                  size="md"
                  testId={`${testIdPrefix}-head-checkbox`}
                />
              </th>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={`py-3 px-4 ${alignClass(c.align)} ${c.hideOnMobile ? 'hidden md:table-cell' : ''}`}
                >
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length + 1} className="py-6 text-center text-foreground-secondary">
                  {emptyMessage ?? `No ${plural ?? `${noun}s`} found.`}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const id = getId(row);
                const checked = selection.selectedSet.has(id);
                return (
                  <tr
                    key={id}
                    className={checked ? 'bg-brand-subtle/60' : undefined}
                    data-testid={`${testIdPrefix}-row`}
                    data-row-id={id}
                    data-checked={checked ? 'true' : 'false'}
                  >
                    <td className="py-3 px-4">
                      <Checkbox
                        checked={checked}
                        onChange={() => selection.toggle(id)}
                        label={`Select ${noun} ${id}`}
                        testId={`${testIdPrefix}-check-${id}`}
                      />
                    </td>
                    {renderCells(row)}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default DataTable;
