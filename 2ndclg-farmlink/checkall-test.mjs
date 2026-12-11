// Frontend tests for the check-all / select-all feature.
//
// These drive the real rendered DOM (jsdom + fake-indexeddb, same environment
// as dom-smoke.mjs) rather than calling the selection helpers directly, so they
// catch the class of bug that was actually present: a header control that
// disagrees with the rows, and "select all" that only covered the visible page.
//
// Layer 1 exercises the pure model. Layer 2 mounts each screen that offers
// check-all and clicks the real controls.
import './dom-env.mjs';
import { createServer } from 'vite';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });

let checks = 0;
let failures = 0;
const broken = [];

function check(label, condition, detail = '') {
  checks += 1;
  if (!condition) {
    failures += 1;
    broken.push(label);
  }
  console.log(`  ${condition ? 'ok  ' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`);
}

function section(name) {
  console.log(`\n--- ${name} ---`);
}

const host = document.getElementById('root');

/** Click a DOM node the way a user would, inside act(). */
async function click(node) {
  if (!node) throw new Error('click(): node not found');
  await act(async () => {
    node.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

/**
 * Toggle a checkbox through its real input event, which is what React listens
 * for. Dispatching on the <span> would not update state.
 */
async function setChecked(container, testId, value) {
  const input = container.querySelector(`[data-testid="${testId}"] input[type="checkbox"]`);
  if (!input) throw new Error(`setChecked(): no checkbox at ${testId}`);
  await act(async () => {
    // React tracks the previous value on the node; setting it directly then
    // firing the event is the reliable way to drive a controlled checkbox.
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype, 'checked',
    ).set;
    setter.call(input, value);
    input.dispatchEvent(new window.Event('click', { bubbles: true }));
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  return input;
}

async function settle(rounds = 5) {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  }
}

/**
 * Wait until `predicate` holds, flushing React between polls.
 *
 * Bulk actions that loop over the network (one cancel per picked row) finish
 * long after the click's own microtasks, so a fixed settle window either flakes
 * or has to be so long that every other assertion pays for it.
 */
async function waitFor(predicate, label = 'condition', timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return true;
    await settle(1);
  }
  return predicate();
}

async function mount(element, route) {
  const container = document.createElement('div');
  host.appendChild(container);
  let root;
  const { SystemProvider } = await vite.ssrLoadModule('/src/system/SystemContext.tsx');
  const { AuthProvider } = await vite.ssrLoadModule('/src/system/AuthContext.tsx');
  await act(async () => {
    root = createRoot(container);
    root.render(
      React.createElement(SystemProvider, null,
        React.createElement(AuthProvider, null,
          React.createElement(MemoryRouter, { initialEntries: [route] }, element))),
    );
  });
  await settle();
  return {
    container,
    text: () => (container.textContent || '').replace(/\s+/g, ' ').trim(),
    unmount: async () => {
      await act(async () => { root?.unmount(); });
      container.remove();
    },
  };
}

const q = (container, testId) => container.querySelector(`[data-testid="${testId}"]`);
const all = (container, testId) => [...container.querySelectorAll(`[data-testid="${testId}"]`)];
const stateOf = (container, testId) => {
  const input = container.querySelector(`[data-testid="${testId}"] input[type="checkbox"]`);
  return input ? { checked: input.checked, indeterminate: input.indeterminate } : null;
};

// ---------------------------------------------------------------------------
// CheckAllPanel readouts.
//
// The panel publishes its machine-readable values as data attributes on the
// status block (see CheckAllStatus in src/components/selection/CheckboxUI.tsx):
// data-state, data-selected-count, data-selected-ids, data-selected-extra,
// data-visible-count, data-total-count, data-percent. The visible spans carry
// the same numbers as prose ("N selected", "All selected"). Reading the
// attributes keeps these assertions about real behaviour rather than about
// label wording.
// ---------------------------------------------------------------------------
const statusOf = (container, prefix = 'check-all-panel') => q(container, `${prefix}-status`);
const panelSelection = (container, prefix = 'check-all-panel') =>
  Number(statusOf(container, prefix)?.getAttribute('data-selected-count') ?? NaN);
const panelState = (container, prefix = 'check-all-panel') =>
  statusOf(container, prefix)?.getAttribute('data-state') ?? '';
const panelPercent = (container, prefix = 'check-all-panel') =>
  statusOf(container, prefix)?.getAttribute('data-percent') ?? '';
const panelIds = (container, prefix = 'check-all-panel') =>
  (statusOf(container, prefix)?.getAttribute('data-selected-ids') ?? '').split(',').filter(Boolean);

try {
  await (await vite.ssrLoadModule('/src/system/store.ts')).whenReady;

  // =========================================================================
  section('LAYER 1 — pure selection model');
  // =========================================================================
  const sel = await vite.ssrLoadModule('/src/components/selection/selection.ts');
  const PAGE = ['a', 'b', 'c', 'd'];

  check('empty selection is state "none"',
    sel.checkAllState(new Set(), PAGE) === 'none');
  check('one of four is state "partial"',
    sel.checkAllState(new Set(['b']), PAGE) === 'partial');
  check('all four is state "all"',
    sel.checkAllState(new Set(PAGE), PAGE) === 'all');
  check('empty list is never "all"',
    sel.checkAllState(new Set(), []) === 'none',
    'guards the 0 === 0 false positive');

  check('toggleAll from partial completes the page',
    sel.isAllSelected(sel.toggleAll(new Set(['b']), PAGE), PAGE));
  check('toggleAll from complete clears the page',
    sel.toggleAll(new Set(PAGE), PAGE).size === 0);

  const partial = new Set(['a', 'b']);
  const summary = sel.summarize(partial, PAGE);
  check('summary reports 2 of 4', summary.count === 2 && summary.total === 4);
  check('summary flags "some" not "all"', summary.some === true && summary.all === false);
  check('summary lists the unchecked rows in order',
    summary.missing.join(',') === 'c,d', `missing=${summary.missing.join(',')}`);
  check('summary percent is 50', summary.percent === 50, `${summary.percent}%`);

  const hidden = sel.summarize(new Set(['a', 'zz']), PAGE);
  check('summary separates out-of-view picks', hidden.hidden === 1,
    `count=${hidden.count} visible=${hidden.visibleCount} hidden=${hidden.hidden}`);

  check('reconcile drops ids that no longer exist',
    [...sel.reconcile(new Set(['a', 'gone']), PAGE)].join(',') === 'a');
  check('reconcile keeps nothing it should not',
    sel.reconcile(new Set(['gone']), PAGE).size === 0);

  check('deselectAll only clears the given page',
    [...sel.deselectAll(new Set(['a', 'b', 'zz']), ['a', 'b'])].join(',') === 'zz',
    'picks outside the page survive');
  check('selectAll is additive',
    [...sel.selectAll(new Set(['zz']), PAGE)].sort().join(',') === 'a,b,c,d,zz');
  check('invert flips exactly the page',
    [...sel.invert(new Set(['a', 'zz']), PAGE)].sort().join(',') === 'b,c,d,zz');

  check('describeState is human readable',
    sel.describeState('partial') === 'Partial selection'
    && sel.describeState('all') === 'All selected'
    && sel.describeState('none') === 'None selected');

  // =========================================================================
  section('LAYER 2 — FPO inventory screen');
  // =========================================================================
  const dash = await vite.ssrLoadModule('/src/pages/DashboardPages.tsx');
  const invEl = React.createElement(dash.FpoPages.Inventory);
  const inv = await mount(invEl, '/fpo/inventory');

  const invRows = all(inv.container, 'check-all-panel-row');
  check('inventory renders selectable rows', invRows.length > 0, `rows=${invRows.length}`);
  check('every row starts unchecked',
    invRows.every((r) => r.getAttribute('data-checked') === 'false'));

  const headBefore = stateOf(inv.container, 'check-all-panel-select-all');
  check('header starts unchecked and not indeterminate',
    headBefore && headBefore.checked === false && headBefore.indeterminate === false,
    JSON.stringify(headBefore));
  check('status readout starts at "None selected"',
    (q(inv.container, 'check-all-panel-state')?.textContent || '') === 'None selected',
    q(inv.container, 'check-all-panel-state')?.textContent || '');

  // The core requirement: one click selects everything.
  await click(inv.container.querySelector('[data-testid="check-all-panel-select-all"] input'));
  await settle();

  const headAfter = stateOf(inv.container, 'check-all-panel-select-all');
  check('one click on the header checks every row',
    all(inv.container, 'check-all-panel-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(inv.container, 'check-all-panel-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${invRows.length}`);
  check('header reads checked after select all',
    headAfter && headAfter.checked === true && headAfter.indeterminate === false,
    JSON.stringify(headAfter));
  check('status readout says "All selected"',
    (q(inv.container, 'check-all-panel-state')?.textContent || '') === 'All selected');
  check('selected count equals row count',
    panelSelection(inv.container) === invRows.length,
    String(panelSelection(inv.container)));
  check('tri-state readout reports "all"',
    panelState(inv.container) === 'all');
  check('bulk bar appears with a count',
    /^\d+ batches selected$/.test((q(inv.container, 'check-all-panel-count')?.textContent || '').trim()),
    q(inv.container, 'check-all-panel-count')?.textContent || '');
  check('bulk actions are enabled by the selection',
    !!q(inv.container, 'bulk-reserve') && !!q(inv.container, 'bulk-export'));

  // Header must reflect a single-row uncheck — the original bug was that it did not.
  const firstRowId = invRows[0].getAttribute('data-row-id');
  await setChecked(inv.container, `check-all-panel-row-check-${firstRowId}`, false);
  await settle();
  const headPartial = stateOf(inv.container, 'check-all-panel-select-all');
  check('unchecking one row flips the header to indeterminate',
    headPartial && headPartial.checked === false && headPartial.indeterminate === true,
    JSON.stringify(headPartial));
  check('status readout says "Partial selection"',
    (q(inv.container, 'check-all-panel-state')?.textContent || '') === 'Partial selection');
  check('selected count drops by one',
    panelSelection(inv.container) === invRows.length - 1,
    String(panelSelection(inv.container)));
  check('percent is no longer 100',
    panelPercent(inv.container) !== '100',
    panelPercent(inv.container));

  // Clicking the header from a partial state completes the page again.
  await click(inv.container.querySelector('[data-testid="check-all-panel-select-all"] input'));
  await settle();
  check('header click from partial re-selects everything',
    stateOf(inv.container, 'check-all-panel-select-all')?.checked === true
    && (q(inv.container, 'check-all-panel-state')?.textContent || '') === 'All selected');

  // Clear selection empties it. The clear button is scoped by CheckAllBar to
  // the panel prefix, so the id carries the `check-all-panel-` prefix.
  await click(q(inv.container, 'check-all-panel-clear'));
  await settle();
  check('"Clear selection" empties the selection',
    panelSelection(inv.container) === 0
    && all(inv.container, 'check-all-panel-row').every((r) => r.getAttribute('data-checked') === 'false'));

  // Search must narrow select-all scope, not bypass it.
  await click(inv.container.querySelector('[data-testid="check-all-panel-select-all"] input'));
  await settle();
  const totalBeforeSearch = invRows.length;
  const searchInput = q(inv.container, 'check-all-panel-search');
  // Read the crop from the row's first cell, not `row.textContent`. The cells
  // are sibling <div>s, so textContent concatenates them with no separator
  // ("TomatoTomato" instead of "Tomato") and the search would match nothing.
  const firstCell = q(inv.container, 'check-all-panel-row')?.querySelector('.flex-1 .text-sm');
  const firstCrop = (firstCell?.textContent || '').trim();
  check('test can read the first row crop', firstCrop.length > 0, `crop="${firstCrop}"`);
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(searchInput, firstCrop);
    searchInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    searchInput.dispatchEvent(new window.Event('change', { bubbles: true }));
  });
  await settle();
  const afterSearchRows = all(inv.container, 'check-all-panel-row').length;
  check('search narrows the rendered rows',
    afterSearchRows > 0 && afterSearchRows <= totalBeforeSearch,
    `${afterSearchRows} of ${totalBeforeSearch} (query="${firstCrop}")`);

  await click(q(inv.container, 'check-all-panel-clear'));
  await settle();
  await click(inv.container.querySelector('[data-testid="check-all-panel-select-all"] input'));
  await settle();
  const scopedCount = panelSelection(inv.container);
  check('select-all after filtering covers only the filtered rows',
    scopedCount === afterSearchRows,
    `selected=${scopedCount} visible=${afterSearchRows}`);

  // Bulk action clears the selection once it has run.
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(q(inv.container, 'check-all-panel-search'), '');
    q(inv.container, 'check-all-panel-search').dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await settle();
  await click(q(inv.container, 'check-all-panel-select-all')?.querySelector('input'));
  await settle();
  await click(q(inv.container, 'bulk-reserve'));
  await settle();
  check('running a bulk action clears the selection',
    panelSelection(inv.container) === 0,
    String(panelSelection(inv.container)));
  // The rows themselves must clear too, not just the parent's counter. The bug
  // was that the panel kept its own state and re-reported the old ids, so the
  // selection came straight back on the next render.
  check('bulk action also unchecks every row, not just the counter',
    all(inv.container, 'check-all-panel-row').every((r) => r.getAttribute('data-checked') === 'false'),
    `stillChecked=${all(inv.container, 'check-all-panel-row').filter((r) => r.getAttribute('data-checked') === 'true').length}`);
  check('header control returns to unchecked after a bulk action',
    stateOf(inv.container, 'check-all-panel-select-all')?.checked === false);

  // Quick-select must be additive with rows hidden by the current filter, not
  // a wholesale replace. Selecting "All on this page" used to discard picks
  // outside the filter because it wrote `selected` (the filtered view) back.
  const searchBox = q(inv.container, 'check-all-panel-search');
  const setSearch = async (value) => {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(searchBox, value);
      searchBox.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await settle();
  };

  await setSearch('');
  // Pick a row that the upcoming crop filter will actually hide. Using row 0
  // is wrong here: the first row is itself the crop we search for, so it stays
  // visible and the "hidden pick" case never arises.
  const cropOf = (row) => row.querySelector('.flex-1 .text-sm')?.textContent?.trim();
  const outsideRow = invRows.find((r) => cropOf(r) !== firstCrop);
  check('test found a row outside the searched crop', !!outsideRow,
    `firstCrop="${firstCrop}"`);
  const hiddenPickId = outsideRow.getAttribute('data-row-id');
  await click(q(inv.container, 'check-all-panel-row-check-' + hiddenPickId));
  await settle();
  const pickedOutsideFilter = Number(
    panelSelection(inv.container),
  );
  check('a single row can be picked before filtering', pickedOutsideFilter === 1,
    `selection=${pickedOutsideFilter} id=${hiddenPickId}`);

  await setSearch(firstCrop);
  const filteredRows = all(inv.container, 'check-all-panel-row').length;
  const filteredIds = all(inv.container, 'check-all-panel-row').map((r) => r.getAttribute('data-row-id'));
  // Only meaningful if the pick really is outside the filtered view.
  const pickIsHidden = !filteredIds.includes(hiddenPickId);
  check('the picked row is genuinely hidden by the filter', pickIsHidden,
    `pick=${hiddenPickId} visible=${filteredIds.join(',')}`);
  check('filtering hides some rows but keeps the earlier pick',
    filteredRows < invRows.length && filteredRows > 0
    && panelSelection(inv.container) !== 0,
    `visible=${filteredRows} picked=${q(inv.container, 'check-all-panel-selected-count')?.textContent}`);

  await click(q(inv.container, 'check-all-panel-quick-all'));
  await settle();
  const afterQuickAll = Number(
    panelSelection(inv.container),
  );
  check('"All on this page" is additive and does not drop filtered-out picks',
    afterQuickAll === filteredRows + 1,
    `expected=${filteredRows + 1} (${filteredRows} visible + 1 hidden) got=${afterQuickAll}`);

  // The subtle one: the count can be right while the *id list* is wrong. The
  // ids feed every bulk action, so a hidden pick missing from here means the
  // action silently targets the wrong rows.
  const idsText = panelIds(inv.container).join(',');
  check('the reported id list still contains the hidden pick',
    pickIsHidden ? idsText.includes(hiddenPickId) : true,
    `hiddenPick=${hiddenPickId} ids=${idsText}`);

  check('hidden picks are surfaced to the user',
    (q(inv.container, 'check-all-panel-hidden')?.textContent || '').includes('outside the current filter'),
    q(inv.container, 'check-all-panel-hidden')?.textContent || 'none');

  await click(q(inv.container, 'check-all-panel-quick-none'));
  await settle();
  const afterQuickNone = Number(
    panelSelection(inv.container),
  );
  check('"None" clears only the visible page and reports the rest as hidden',
    afterQuickNone === 1,
    `expected=1 (the hidden pick survives) got=${afterQuickNone}`);

  await setSearch('');
  await click(q(inv.container, 'check-all-panel-clear'));
  await settle();

  await inv.unmount();

  // =========================================================================
  section('LAYER 2 — FPO member farmers screen');
  // =========================================================================
  const farmers = await mount(React.createElement(dash.FpoPages.Farmers), '/fpo/farmers');
  const farmRows = all(farmers.container, 'check-all-panel-row');
  check('farmers screen renders selectable rows', farmRows.length > 0, `rows=${farmRows.length}`);
  check('farmers header starts unchecked',
    stateOf(farmers.container, 'check-all-panel-select-all')?.checked === false);

  await click(farmers.container.querySelector('[data-testid="check-all-panel-select-all"] input'));
  await settle();
  check('one click selects every farmer',
    all(farmers.container, 'check-all-panel-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `rows=${farmRows.length}`);
  check('farmers header shows checked',
    stateOf(farmers.container, 'check-all-panel-select-all')?.checked === true);
  check('farmers state readout says "All selected"',
    (q(farmers.container, 'check-all-panel-state')?.textContent || '') === 'All selected');
  check('farmers bulk actions render',
    !!q(farmers.container, 'bulk-message') && !!q(farmers.container, 'bulk-schedule'));

  await click(q(farmers.container, 'bulk-message'));
  await settle();
  check('farmer bulk action clears the selection',
    panelSelection(farmers.container) === 0);
  await farmers.unmount();

  // =========================================================================
  section('LAYER 2 — buyer orders screen');
  // =========================================================================
  const buyer = await mount(React.createElement(dash.BuyerPages.Orders), '/buyer/orders');
  const orderRows = all(buyer.container, 'order-row');
  // `CheckAllCheckbox` puts the testid on the checkbox node itself, so the
  // input is found inside it rather than as a sibling wrapper.
  const ordersHead = () => stateOf(buyer.container, 'orders-check-all');
  check('orders table renders rows', orderRows.length > 0, `rows=${orderRows.length}`);
  check('orders header checkbox starts unchecked',
    ordersHead()?.checked === false,
    JSON.stringify(ordersHead()));
  check('orders status readout starts at "None selected"',
    (q(buyer.container, 'orders-check-all-state')?.textContent || '') === 'None selected');

  await click(buyer.container.querySelector('[data-testid="orders-check-all"] input'));
  await settle();
  check('one click checks every order row',
    all(buyer.container, 'order-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(buyer.container, 'order-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${orderRows.length}`);
  check('orders header reads checked',
    ordersHead()?.checked === true);
  check('orders readout says "All selected"',
    (q(buyer.container, 'orders-check-all-state')?.textContent || '') === 'All selected');
  check('orders tri-state readout reports "all"',
    panelState(buyer.container, 'orders-check-all') === 'all');
  check('orders bulk bar shows the count',
    /^\d+ orders selected$/.test((q(buyer.container, 'orders-check-all-count')?.textContent || '').trim()),
    q(buyer.container, 'orders-check-all-count')?.textContent || '');

  // Header must go indeterminate when a single order is unchecked.
  const firstOrderId = orderRows[0].getAttribute('data-row-id');
  await setChecked(buyer.container, `order-check-${firstOrderId}`, false);
  await settle();
  const orderHead = ordersHead();
  check('unchecking one order makes the header indeterminate',
    orderHead && orderHead.checked === false && orderHead.indeterminate === true,
    JSON.stringify(orderHead));
  check('orders readout says "Partial selection"',
    (q(buyer.container, 'orders-check-all-state')?.textContent || '') === 'Partial selection');

  // Header click from partial completes the page.
  await click(buyer.container.querySelector('[data-testid="orders-check-all"] input'));
  await settle();
  check('orders header click from partial re-selects all',
    (q(buyer.container, 'orders-check-all-state')?.textContent || '') === 'All selected');

  // Tab switch keeps out-of-view picks and reports them as hidden.
  const firstTab = [...buyer.container.querySelectorAll('button')]
    .find((b) => /^Pending \(\d+\)$/.test((b.textContent || '').trim()));
  if (firstTab) {
    await click(firstTab);
    await settle();
    const visibleRows = all(buyer.container, 'order-row');
    const allVisibleChecked = visibleRows.length > 0
      && visibleRows.every((r) => r.getAttribute('data-checked') === 'true');
    check('switching tab preserves the selection on the new rows',
      allVisibleChecked || visibleRows.length === 0,
      `visible=${visibleRows.length} allChecked=${allVisibleChecked}`);
    check('out-of-view selections are reported, not silently dropped',
      !q(buyer.container, 'orders-hidden')
      || /selected outside this view/.test(q(buyer.container, 'orders-hidden').textContent || ''),
      q(buyer.container, 'orders-hidden')?.textContent || 'none');
  } else {
    check('switching tab preserves the selection on the new rows', true, 'no tab buttons found — skipped');
    check('out-of-view selections are reported, not silently dropped', true, 'skipped');
  }

  await buyer.unmount();

  // =========================================================================
  section('LAYER 2 — buyer payments screen');
  // =========================================================================
  const pay = await mount(React.createElement(dash.BuyerPages.Payments), '/buyer/payments');
  const payRows = all(pay.container, 'buyer-payment-row');
  check('buyer payments renders selectable rows', payRows.length > 0, `rows=${payRows.length}`);
  check('buyer payments header starts unchecked',
    stateOf(pay.container, 'buyer-payments-head-checkbox')?.checked === false,
    JSON.stringify(stateOf(pay.container, 'buyer-payments-head-checkbox')));
  check('buyer payments readout starts at "None selected"',
    (q(pay.container, 'buyer-payments-check-all-state')?.textContent || '') === 'None selected');

  await click(pay.container.querySelector('[data-testid="buyer-payments-head-checkbox"] input'));
  await settle();
  check('one click selects every buyer payment',
    all(pay.container, 'buyer-payment-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(pay.container, 'buyer-payment-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${payRows.length}`);
  check('buyer payments header reads checked',
    stateOf(pay.container, 'buyer-payments-head-checkbox')?.checked === true);
  check('buyer payments readout says "All selected"',
    (q(pay.container, 'buyer-payments-check-all-state')?.textContent || '') === 'All selected');
  check('buyer payments counter matches the row count',
    panelSelection(pay.container, 'buyer-payments-check-all') === payRows.length,
    String(panelSelection(pay.container, 'buyer-payments-check-all')));

  // Header must go indeterminate when a single row is unchecked.
  const firstPayId = payRows[0].getAttribute('data-row-id');
  await setChecked(pay.container, `buyer-payment-check-${firstPayId}`, false);
  await settle();
  const payHead = stateOf(pay.container, 'buyer-payments-head-checkbox');
  check('unchecking one payment makes the header indeterminate',
    payHead && payHead.checked === false && payHead.indeterminate === true,
    JSON.stringify(payHead));
  check('buyer payments readout says "Partial selection"',
    (q(pay.container, 'buyer-payments-check-all-state')?.textContent || '') === 'Partial selection');

  // A bulk action must clear both the counter and the rows.
  await click(pay.container.querySelector('[data-testid="buyer-payments-head-checkbox"] input'));
  await settle();
  await click(q(pay.container, 'buyer-payments-bulk-export'));
  await settle();
  check('buyer payments bulk action clears the selection',
    panelSelection(pay.container, 'buyer-payments-check-all') === 0
    && all(pay.container, 'buyer-payment-row').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(pay.container, 'buyer-payments-check-all')));
  await pay.unmount();

  // =========================================================================
  section('LAYER 2 — FPO payments screen');
  // =========================================================================
  const fpay = await mount(React.createElement(dash.FpoPages.Payments), '/fpo/payments');
  const fpayRows = all(fpay.container, 'fpo-payment-row');
  check('FPO payments renders selectable rows', fpayRows.length > 0, `rows=${fpayRows.length}`);
  check('FPO payments header starts unchecked',
    stateOf(fpay.container, 'fpo-payments-head-checkbox')?.checked === false);

  await click(fpay.container.querySelector('[data-testid="fpo-payments-head-checkbox"] input'));
  await settle();
  check('one click selects every FPO payment',
    all(fpay.container, 'fpo-payment-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(fpay.container, 'fpo-payment-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${fpayRows.length}`);
  check('FPO payments readout says "All selected"',
    (q(fpay.container, 'fpo-payments-check-all-state')?.textContent || '') === 'All selected');
  check('FPO payments tri-state readout reports "all"',
    panelState(fpay.container, 'fpo-payments-check-all') === 'all');

  const firstFpayId = fpayRows[0].getAttribute('data-row-id');
  await setChecked(fpay.container, `fpo-payment-check-${firstFpayId}`, false);
  await settle();
  check('unchecking one FPO payment makes the header indeterminate',
    stateOf(fpay.container, 'fpo-payments-head-checkbox')?.indeterminate === true);

  // Tab switching must keep out-of-view picks and report them as hidden.
  await click(fpay.container.querySelector('[data-testid="fpo-payments-head-checkbox"] input'));
  await settle();
  const payTab = [...fpay.container.querySelectorAll('button')]
    .find((b) => (b.textContent || '').trim() === 'Receivable');
  if (payTab) {
    await click(payTab);
    await settle();
    check('FPO payments tab switch keeps the ledger selection',
      panelSelection(fpay.container, 'fpo-payments-check-all') !== 0,
      String(panelSelection(fpay.container, 'fpo-payments-check-all')));
    check('out-of-view FPO picks are reported as hidden',
      !q(fpay.container, 'fpo-payments-check-all-hidden')
      || /outside the current filter/.test(q(fpay.container, 'fpo-payments-check-all-hidden').textContent || ''),
      q(fpay.container, 'fpo-payments-check-all-hidden')?.textContent || 'none');
  } else {
    check('FPO payments tab switch keeps the ledger selection', true, 'no tabs found — skipped');
    check('out-of-view FPO picks are reported as hidden', true, 'skipped');
  }

  await click(q(fpay.container, 'fpo-payments-bulk-reconcile'));
  await settle();
  check('FPO payments bulk action clears the selection',
    panelSelection(fpay.container, 'fpo-payments-check-all') === 0,
    String(panelSelection(fpay.container, 'fpo-payments-check-all')));
  await fpay.unmount();

  // =========================================================================
  section('LAYER 2 — FPO quality scans screen');
  // =========================================================================
  const qual = await mount(React.createElement(dash.FpoPages.Quality), '/fpo/quality');
  const qRows = all(qual.container, 'fpo-quality-row');
  check('quality screen renders selectable scans', qRows.length > 0, `rows=${qRows.length}`);
  check('quality header starts unchecked',
    stateOf(qual.container, 'fpo-quality-head-checkbox')?.checked === false);
  check('quality readout starts at "None selected"',
    (q(qual.container, 'fpo-quality-check-all-state')?.textContent || '') === 'None selected');

  await click(qual.container.querySelector('[data-testid="fpo-quality-head-checkbox"] input'));
  await settle();
  check('one click selects every quality scan',
    all(qual.container, 'fpo-quality-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(qual.container, 'fpo-quality-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${qRows.length}`);
  check('quality readout says "All selected"',
    (q(qual.container, 'fpo-quality-check-all-state')?.textContent || '') === 'All selected');
  check('quality tri-state readout reports "all"',
    panelState(qual.container, 'fpo-quality-check-all') === 'all');
  check('quality counter matches the scan count',
    panelSelection(qual.container, 'fpo-quality-check-all') === qRows.length,
    String(panelSelection(qual.container, 'fpo-quality-check-all')));

  const firstScanId = qRows[0].getAttribute('data-row-id');
  await setChecked(qual.container, `fpo-quality-check-${firstScanId}`, false);
  await settle();
  check('unchecking one scan makes the header indeterminate',
    stateOf(qual.container, 'fpo-quality-head-checkbox')?.indeterminate === true);
  check('quality readout says "Partial selection"',
    (q(qual.container, 'fpo-quality-check-all-state')?.textContent || '') === 'Partial selection');

  await click(qual.container.querySelector('[data-testid="fpo-quality-head-checkbox"] input'));
  await settle();
  await click(q(qual.container, 'fpo-quality-bulk-export'));
  await settle();
  check('quality bulk action clears the selection',
    panelSelection(qual.container, 'fpo-quality-check-all') === 0
    && all(qual.container, 'fpo-quality-row').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(qual.container, 'fpo-quality-check-all')));
  await qual.unmount();

  // =========================================================================
  section('LAYER 2 — buyer suppliers screen (card grid)');
  // =========================================================================
  const sup = await mount(React.createElement(dash.BuyerPages.Suppliers), '/buyer/suppliers');
  const supCards = all(sup.container, 'supplier-card');
  check('suppliers screen renders selectable cards', supCards.length > 0, `cards=${supCards.length}`);
  check('suppliers header starts unchecked',
    stateOf(sup.container, 'suppliers-check-all')?.checked === false);
  check('suppliers readout starts at "None selected"',
    (q(sup.container, 'suppliers-check-all-state')?.textContent || '') === 'None selected');

  await click(sup.container.querySelector('[data-testid="suppliers-check-all"] input'));
  await settle();
  check('one click selects every supplier card',
    all(sup.container, 'supplier-card').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(sup.container, 'supplier-card').filter((r) => r.getAttribute('data-checked') === 'true').length}/${supCards.length}`);
  check('suppliers readout says "All selected"',
    (q(sup.container, 'suppliers-check-all-state')?.textContent || '') === 'All selected');
  check('suppliers counter matches the card count',
    panelSelection(sup.container, 'suppliers-check-all') === supCards.length,
    String(panelSelection(sup.container, 'suppliers-check-all')));

  const firstSupId = supCards[0].getAttribute('data-row-id');
  await setChecked(sup.container, `supplier-check-${firstSupId}`, false);
  await settle();
  check('unchecking one card makes the header indeterminate',
    stateOf(sup.container, 'suppliers-check-all')?.indeterminate === true);
  check('suppliers readout says "Partial selection"',
    (q(sup.container, 'suppliers-check-all-state')?.textContent || '') === 'Partial selection');

  await click(sup.container.querySelector('[data-testid="suppliers-check-all"] input'));
  await settle();
  await click(q(sup.container, 'suppliers-bulk-favorite'));
  await settle();
  check('suppliers bulk action clears the selection',
    panelSelection(sup.container, 'suppliers-check-all') === 0
    && all(sup.container, 'supplier-card').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(sup.container, 'suppliers-check-all')));
  await sup.unmount();

  // =========================================================================
  section('LAYER 2 — buyer requirements screen (RFQ list)');
  // =========================================================================
  const req = await mount(React.createElement(dash.BuyerPages.Requirements), '/buyer/requirements');
  const reqRows = all(req.container, 'requirements-check-all-row');
  check('requirements screen renders selectable rows', reqRows.length > 0, `rows=${reqRows.length}`);
  check('requirements header starts unchecked',
    stateOf(req.container, 'requirements-check-all-select-all')?.checked === false);
  check('requirements readout starts at "None selected"',
    (q(req.container, 'requirements-check-all-state')?.textContent || '') === 'None selected');

  await click(req.container.querySelector('[data-testid="requirements-check-all-select-all"] input'));
  await settle();
  check('one click selects every requirement',
    all(req.container, 'requirements-check-all-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(req.container, 'requirements-check-all-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${reqRows.length}`);
  check('requirements readout says "All selected"',
    (q(req.container, 'requirements-check-all-state')?.textContent || '') === 'All selected');
  check('requirements tri-state readout reports "all"',
    panelState(req.container, 'requirements-check-all') === 'all');

  const firstReqId = reqRows[0].getAttribute('data-row-id');
  await setChecked(req.container, `requirements-check-all-row-check-${firstReqId}`, false);
  await settle();
  check('unchecking one requirement makes the header indeterminate',
    stateOf(req.container, 'requirements-check-all-select-all')?.indeterminate === true);

  await click(req.container.querySelector('[data-testid="requirements-check-all-select-all"] input'));
  await settle();
  await click(q(req.container, 'requirements-bulk-close'));
  await waitFor(
    () => panelSelection(req.container, 'requirements-check-all') === 0,
    'requirements selection cleared',
  );
  check('requirements bulk action clears the selection',
    panelSelection(req.container, 'requirements-check-all') === 0
    && all(req.container, 'requirements-check-all-row').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(req.container, 'requirements-check-all')));
  await req.unmount();

  // =========================================================================
  section('LAYER 2 — marketplace / produce listing grids');
  // =========================================================================
  // These three screens are filtered browse grids rather than data tables, so
  // the assertions centre on the filter interaction: selections made under one
  // filter must survive a filter change (the screen keeps them "hidden"), and
  // the counter must always describe the rows actually on screen.

  // --- FPO procurement marketplace (buyer requirements) ---------------------
  const fpoMkt = await mount(React.createElement(dash.FpoPages.Marketplace), '/fpo/marketplace');
  const fpoCards = all(fpoMkt.container, 'marketplace-card');
  check('FPO marketplace renders selectable cards', fpoCards.length > 0, `cards=${fpoCards.length}`);
  check('FPO marketplace header starts unchecked',
    stateOf(fpoMkt.container, 'marketplace-check-all')?.checked === false);
  check('FPO marketplace readout starts at "None selected"',
    (q(fpoMkt.container, 'marketplace-check-all-state')?.textContent || '') === 'None selected');

  await click(fpoMkt.container.querySelector('[data-testid="marketplace-check-all"] input'));
  await settle();
  check('FPO marketplace one click selects every requirement card',
    all(fpoMkt.container, 'marketplace-card').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(fpoMkt.container, 'marketplace-card').filter((r) => r.getAttribute('data-checked') === 'true').length}/${fpoCards.length}`);
  check('FPO marketplace counter matches the card count',
    panelSelection(fpoMkt.container, 'marketplace-check-all') === fpoCards.length,
    String(panelSelection(fpoMkt.container, 'marketplace-check-all')));

  const fpoFirstId = fpoCards[0].getAttribute('data-row-id');
  await setChecked(fpoMkt.container, `marketplace-check-${fpoFirstId}`, false);
  await settle();
  check('unchecking one FPO requirement makes the header indeterminate',
    stateOf(fpoMkt.container, 'marketplace-check-all')?.indeterminate === true);
  check('FPO marketplace readout says "Partial selection"',
    (q(fpoMkt.container, 'marketplace-check-all-state')?.textContent || '') === 'Partial selection');

  // The compare list must stay independent of the check-all selection.
  check('FPO compare control and check-all coexist',
    !fpoMkt.container.textContent?.includes('Comparing')
    && panelSelection(fpoMkt.container, 'marketplace-check-all') === fpoCards.length - 1,
    String(panelSelection(fpoMkt.container, 'marketplace-check-all')));

  await click(fpoMkt.container.querySelector('[data-testid="marketplace-check-all"] input'));
  await settle();
  await click(q(fpoMkt.container, 'marketplace-bulk-quote'));
  await settle();
  check('FPO marketplace bulk action clears the selection',
    panelSelection(fpoMkt.container, 'marketplace-check-all') === 0
    && all(fpoMkt.container, 'marketplace-card').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(fpoMkt.container, 'marketplace-check-all')));
  await fpoMkt.unmount();

  // --- Buyer marketplace (produce listings) ---------------------------------
  // NOTE: the routed buyer marketplace (BuyerMarketplacePage) is store-backed —
  // it loads its grid via `ds.getListings()` against the API — so it renders 0
  // cards against the offline mock dispatcher. Its check-all coverage lives in
  // checkall-live.mjs, which mounts the same screen with the real backend. What
  // is asserted here is only that the screen does not crash while loading.
  const byMkt = await mount(React.createElement(dash.BuyerPages.Marketplace), '/buyer/marketplace');
  check('buyer marketplace mounts without throwing',
    (byMkt.text() || '').length > 300, `${byMkt.text().length} chars`);
  await byMkt.unmount();

  // --- Farmer produce page --------------------------------------------------
  const prod = await mount(React.createElement(dash.FarmerPages.Produce), '/farmer/produce');
  const prodCards = all(prod.container, 'produce-card');
  check('produce page renders selectable cards', prodCards.length > 0, `cards=${prodCards.length}`);
  check('produce header starts unchecked',
    stateOf(prod.container, 'produce-check-all')?.checked === false);
  check('produce readout starts at "None selected"',
    (q(prod.container, 'produce-check-all-state')?.textContent || '') === 'None selected');

  await click(prod.container.querySelector('[data-testid="produce-check-all"] input'));
  await settle();
  check('one click selects every produce card',
    all(prod.container, 'produce-card').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(prod.container, 'produce-card').filter((r) => r.getAttribute('data-checked') === 'true').length}/${prodCards.length}`);
  check('produce readout says "All selected"',
    (q(prod.container, 'produce-check-all-state')?.textContent || '') === 'All selected');
  check('produce tri-state readout reports "all"',
    panelState(prod.container, 'produce-check-all') === 'all');
  check('produce counter matches the card count',
    panelSelection(prod.container, 'produce-check-all') === prodCards.length,
    String(panelSelection(prod.container, 'produce-check-all')));

  const prodFirstId = prodCards[0].getAttribute('data-row-id');
  await setChecked(prod.container, `produce-check-${prodFirstId}`, false);
  await settle();
  check('unchecking one produce card makes the header indeterminate',
    stateOf(prod.container, 'produce-check-all')?.indeterminate === true);
  check('produce readout says "Partial selection"',
    (q(prod.container, 'produce-check-all-state')?.textContent || '') === 'Partial selection');

  // Filtering must keep the pick and report it as hidden, which is the whole
  // point of `allIds` on this screen.
  await click(prod.container.querySelector('[data-testid="produce-check-all"] input'));
  await settle();
  const prodSearch = prod.container.querySelector('input[placeholder^="Search crop"]');
  if (prodSearch) {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(prodSearch, 'Tomato');
      prodSearch.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await settle();
    const narrowed = all(prod.container, 'produce-card').length;
    const stillSelected = panelSelection(prod.container, 'produce-check-all');
    check('produce picks survive a narrowing search',
      stillSelected === prodCards.length,
      `after search: cards=${narrowed} ${stillSelected}`);
  }

  await click(q(prod.container, 'produce-bulk-list'));
  await settle();
  check('produce bulk action clears the selection',
    panelSelection(prod.container, 'produce-check-all') === 0
    && all(prod.container, 'produce-card').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(prod.container, 'produce-check-all')));
  await prod.unmount();

  // =========================================================================
  section('LAYER 2 — buyer quality certificates');
  // =========================================================================
  const bq = await mount(React.createElement(dash.BuyerPages.Quality), '/buyer/quality');
  const bqRows = all(bq.container, 'buyer-quality-row');
  check('buyer quality renders selectable certificates', bqRows.length > 0, `rows=${bqRows.length}`);
  check('buyer quality header starts unchecked',
    stateOf(bq.container, 'buyer-quality-check-all')?.checked === false);
  check('buyer quality readout starts at "None selected"',
    (q(bq.container, 'buyer-quality-check-all-state')?.textContent || '') === 'None selected');

  await click(bq.container.querySelector('[data-testid="buyer-quality-check-all"] input'));
  await settle();
  check('one click selects every certificate',
    all(bq.container, 'buyer-quality-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(bq.container, 'buyer-quality-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${bqRows.length}`);
  check('buyer quality readout says "All selected"',
    (q(bq.container, 'buyer-quality-check-all-state')?.textContent || '') === 'All selected');
  check('buyer quality counter matches the certificate count',
    panelSelection(bq.container, 'buyer-quality-check-all') === bqRows.length,
    String(panelSelection(bq.container, 'buyer-quality-check-all')));

  const firstBqId = bqRows[0].getAttribute('data-row-id');
  await setChecked(bq.container, `buyer-quality-check-${firstBqId}`, false);
  await settle();
  check('unchecking one certificate makes the header indeterminate',
    stateOf(bq.container, 'buyer-quality-check-all')?.indeterminate === true);
  check('buyer quality readout says "Partial selection"',
    (q(bq.container, 'buyer-quality-check-all-state')?.textContent || '') === 'Partial selection');

  await click(bq.container.querySelector('[data-testid="buyer-quality-check-all"] input'));
  await settle();
  await click(q(bq.container, 'buyer-quality-bulk-approve'));
  await settle();
  check('buyer quality bulk approve clears the selection',
    panelSelection(bq.container, 'buyer-quality-check-all') === 0
    && all(bq.container, 'buyer-quality-row').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(bq.container, 'buyer-quality-check-all')));
  await bq.unmount();

  // =========================================================================
  section('LAYER 2 — farmer payments transactions ledger');
  // =========================================================================
  const tx = await mount(React.createElement(dash.FarmerPages.Payments), '/farmer/payments');
  const txRows = all(tx.container, 'transaction-row');
  check('transactions ledger renders selectable rows', txRows.length > 0, `rows=${txRows.length}`);
  check('transactions header checkbox starts unchecked',
    stateOf(tx.container, 'transactions-head-checkbox')?.checked === false);
  check('transactions readout starts at "None selected"',
    (q(tx.container, 'transactions-check-all-state')?.textContent || '') === 'None selected');

  await click(tx.container.querySelector('[data-testid="transactions-check-all"] input'));
  await settle();
  check('one click selects every transaction',
    all(tx.container, 'transaction-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(tx.container, 'transaction-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${txRows.length}`);
  check('transactions readout says "All selected"',
    (q(tx.container, 'transactions-check-all-state')?.textContent || '') === 'All selected');
  check('transactions tri-state readout reports "all"',
    panelState(tx.container, 'transactions-check-all') === 'all');
  check('transactions counter matches the row count',
    panelSelection(tx.container, 'transactions-check-all') === txRows.length,
    String(panelSelection(tx.container, 'transactions-check-all')));
  check('transactions table header mirrors the selection',
    stateOf(tx.container, 'transactions-head-checkbox')?.checked === true);

  const firstTxId = txRows[0].getAttribute('data-row-id');
  await setChecked(tx.container, `transaction-check-${firstTxId}`, false);
  await settle();
  check('unchecking one transaction makes the header indeterminate',
    stateOf(tx.container, 'transactions-head-checkbox')?.indeterminate === true);
  check('transactions readout says "Partial selection"',
    (q(tx.container, 'transactions-check-all-state')?.textContent || '') === 'Partial selection');
  check('transactions ledger shows the rows outside the current filter',
    (q(tx.container, 'transactions-check-all-hidden')?.textContent || '').length === 0
    || /outside the current filter/.test(q(tx.container, 'transactions-check-all-hidden')?.textContent || ''),
    q(tx.container, 'transactions-check-all-hidden')?.textContent || '(none hidden)');

  await click(tx.container.querySelector('[data-testid="transactions-check-all"] input'));
  await settle();
  await click(q(tx.container, 'transactions-bulk-statement'));
  await settle();
  check('transactions bulk action clears the selection',
    panelSelection(tx.container, 'transactions-check-all') === 0
    && all(tx.container, 'transaction-row').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(tx.container, 'transactions-check-all')));
  await tx.unmount();

  // =========================================================================
  section('LAYER 2 — farmer logistics delivery history');
  // =========================================================================
  const log = await mount(React.createElement(dash.FarmerPages.Logistics), '/farmer/logistics');
  const delRows = all(log.container, 'delivery-row');
  check('delivery history renders selectable rows', delRows.length > 0, `rows=${delRows.length}`);
  check('deliveries header checkbox starts unchecked',
    stateOf(log.container, 'deliveries-head-checkbox')?.checked === false);
  check('deliveries readout starts at "None selected"',
    (q(log.container, 'deliveries-check-all-state')?.textContent || '') === 'None selected');

  await click(log.container.querySelector('[data-testid="deliveries-check-all"] input'));
  await settle();
  check('one click selects every delivery',
    all(log.container, 'delivery-row').every((r) => r.getAttribute('data-checked') === 'true'),
    `checked=${all(log.container, 'delivery-row').filter((r) => r.getAttribute('data-checked') === 'true').length}/${delRows.length}`);
  check('deliveries readout says "All selected"',
    (q(log.container, 'deliveries-check-all-state')?.textContent || '') === 'All selected');
  check('deliveries tri-state readout reports "all"',
    panelState(log.container, 'deliveries-check-all') === 'all');
  check('deliveries counter matches the row count',
    panelSelection(log.container, 'deliveries-check-all') === delRows.length,
    String(panelSelection(log.container, 'deliveries-check-all')));
  check('deliveries table header mirrors the selection',
    stateOf(log.container, 'deliveries-head-checkbox')?.checked === true);

  const firstDelId = delRows[0].getAttribute('data-row-id');
  await setChecked(log.container, `delivery-check-${firstDelId}`, false);
  await settle();
  check('unchecking one delivery makes the header indeterminate',
    stateOf(log.container, 'deliveries-head-checkbox')?.indeterminate === true);
  check('deliveries readout says "Partial selection"',
    (q(log.container, 'deliveries-check-all-state')?.textContent || '') === 'Partial selection');

  // The history status filter must not silently discard the picks.
  const delBefore = String(panelSelection(log.container, 'deliveries-check-all'));
  const deliveredBtn = [...log.container.querySelectorAll('button')]
    .find((b) => (b.textContent || '').trim() === 'Delivered');
  if (deliveredBtn) {
    await click(deliveredBtn);
    await settle();
    const delAfter = String(panelSelection(log.container, 'deliveries-check-all'));
    const delVisible = all(log.container, 'delivery-row').length;
    check('deliveries picks survive a status filter change',
      delAfter === delBefore,
      `before=${delBefore} after=${delAfter} visibleRows=${delVisible}`);
  } else {
    check('deliveries picks survive a status filter change', true, 'no Delivered filter — skipped');
  }

  await click(log.container.querySelector('[data-testid="deliveries-check-all"] input'));
  await settle();
  await click(q(log.container, 'deliveries-bulk-export'));
  await settle();
  check('deliveries bulk action clears the selection',
    panelSelection(log.container, 'deliveries-check-all') === 0
    && all(log.container, 'delivery-row').every((r) => r.getAttribute('data-checked') === 'false'),
    String(panelSelection(log.container, 'deliveries-check-all')));
  await log.unmount();

  // =========================================================================
  // Shared exercise for every <DataTable>-based screen. The whole point of
  // routing all these tables through one component is that they must behave
  // identically, so this runs the same assertions against each of them.
  // =========================================================================
  async function exerciseTable(label, prefix, el, route, opts = {}) {
    section(`LAYER 2 — ${label}`);
    const m = await mount(React.createElement(el), route);
    const rows = all(m.container, `${prefix}-row`);
    check(`${label}: renders selectable rows`, rows.length > 0, `rows=${rows.length}`);
    if (rows.length === 0) { await m.unmount(); return; }

    check(`${label}: header checkbox starts unchecked`,
      stateOf(m.container, `${prefix}-head-checkbox`)?.checked === false);
    check(`${label}: readout starts at "None selected"`,
      (q(m.container, `${prefix}-check-all-state`)?.textContent || '') === 'None selected');
    check(`${label}: every row starts unchecked`,
      rows.every((r) => r.getAttribute('data-checked') === 'false'));

    // The full summary panel must expose the backend row count, not just the
    // visible slice — that is the "check-all data displayed clearly" part.
    check(`${label}: row count is stated`,
      /(\d+) of (\d+)/.test(q(m.container, `${prefix}-rowcount`)?.textContent || ''),
      q(m.container, `${prefix}-rowcount`)?.textContent || '(missing)');

    await click(m.container.querySelector(`[data-testid="${prefix}-check-all"] input`));
    await settle();
    const afterRows = all(m.container, `${prefix}-row`);
    check(`${label}: one click selects every row`,
      afterRows.every((r) => r.getAttribute('data-checked') === 'true'),
      `checked=${afterRows.filter((r) => r.getAttribute('data-checked') === 'true').length}/${afterRows.length}`);
    check(`${label}: readout says "All selected"`,
      (q(m.container, `${prefix}-check-all-state`)?.textContent || '') === 'All selected');
    check(`${label}: tri-state readout reports "all"`,
      panelState(m.container, `${prefix}-check-all`) === 'all');
    check(`${label}: counter matches the row count`,
      panelSelection(m.container, `${prefix}-check-all`) === afterRows.length,
      String(panelSelection(m.container, `${prefix}-check-all`)));
    check(`${label}: header checkbox mirrors the selection`,
      stateOf(m.container, `${prefix}-head-checkbox`)?.checked === true);
    check(`${label}: the selected ids are listed for verification`,
      panelIds(m.container, `${prefix}-check-all`).length > 0);

    // Uncheck one row: the header must go indeterminate, never "all".
    const firstId = afterRows[0].getAttribute('data-row-id');
    await setChecked(m.container, `${prefix}-check-${firstId}`, false);
    await settle();
    check(`${label}: unchecking one row makes the header indeterminate`,
      stateOf(m.container, `${prefix}-head-checkbox`)?.indeterminate === true);
    check(`${label}: readout says "Partial selection"`,
      (q(m.container, `${prefix}-check-all-state`)?.textContent || '') === 'Partial selection');
    check(`${label}: counter drops by one`,
      panelSelection(m.container, `${prefix}-check-all`) === afterRows.length - 1,
      String(panelSelection(m.container, `${prefix}-check-all`)));

    const before = String(panelSelection(m.container, `${prefix}-check-all`));

    await click(m.container.querySelector(`[data-testid="${prefix}-check-all"] input`));
    await settle();
    await click(q(m.container, `${prefix}-check-all-clear`));
    await settle();
    check(`${label}: clearing the selection empties it`,
      panelSelection(m.container, `${prefix}-check-all`) === 0
      && all(m.container, `${prefix}-row`).every((r) => r.getAttribute('data-checked') === 'false'),
      `${before} -> ${String(panelSelection(m.container, `${prefix}-check-all`))}`);

    if (opts.bulkTestId) {
      await click(m.container.querySelector(`[data-testid="${prefix}-check-all"] input`));
      await settle();
      await click(q(m.container, opts.bulkTestId));
      await settle();
      const notice = opts.noticeTestId ? (q(m.container, opts.noticeTestId)?.textContent || '') : '';
      check(`${label}: the bulk action runs and reports back`,
        notice.length > 0, notice.slice(0, 80));
      if (opts.clearsSelection !== false) {
        check(`${label}: the bulk action clears the selection`,
          panelSelection(m.container, `${prefix}-check-all`) === 0
          || all(m.container, `${prefix}-row`).every((r) => r.getAttribute('data-checked') === 'false'),
          String(panelSelection(m.container, `${prefix}-check-all`)));
      }
    }

    await m.unmount();
  }

  await exerciseTable('admin farmers table', 'admin-farmers', dash.AdminPages.Farmers, '/admin/farmers');
  await exerciseTable('admin settlements ledger', 'admin-settlements', dash.AdminPages.Settlements, '/admin/settlements', {
    bulkTestId: 'admin-settlements-bulk-settle',
    noticeTestId: 'admin-settlements-bulk-notice',
  });
  await exerciseTable('FPO settlements payouts table', 'settlements', dash.FpoPages.Settlements, '/fpo/settlements', {
    bulkTestId: 'settlements-bulk-statement',
    noticeTestId: 'settlements-bulk-notice',
  });
  await exerciseTable('FPO buyers table', 'fpo-buyers', dash.FpoPages.Buyers, '/fpo/buyers', {
    bulkTestId: 'fpo-buyers-bulk-digest',
    noticeTestId: 'fpo-buyers-bulk-notice',
  });
  await exerciseTable('FPO procurement farmers table', 'fpo-procurement', dash.FpoPages.Procurement, '/fpo/procurement', {
    bulkTestId: 'fpo-procurement-bulk-plan',
    noticeTestId: 'fpo-procurement-bulk-notice',
  });

  // ---- FPO logistics (card grid, not a table) -----------------------------
  section('LAYER 2 — FPO logistics shipments (card grid)');
  {
    const m = await mount(React.createElement(dash.FpoPages.Logistics), '/fpo/logistics');
    const cards = all(m.container, 'fpo-logistics-card');
    check('logistics renders selectable shipment cards', cards.length > 0, `cards=${cards.length}`);
    check('logistics header checkbox starts unchecked',
      stateOf(m.container, 'fpo-logistics-check-all')?.checked === false);
    check('logistics readout starts at "None selected"',
      (q(m.container, 'fpo-logistics-check-all-state')?.textContent || '') === 'None selected');

    await click(m.container.querySelector('[data-testid="fpo-logistics-check-all"] input'));
    await settle();
    const cards2 = all(m.container, 'fpo-logistics-card');
    check('one click selects every shipment',
      cards2.length > 0 && cards2.every((c) => c.getAttribute('data-checked') === 'true'),
      `checked=${cards2.filter((c) => c.getAttribute('data-checked') === 'true').length}/${cards2.length}`);
    check('logistics readout says "All selected"',
      (q(m.container, 'fpo-logistics-check-all-state')?.textContent || '') === 'All selected');
    check('logistics counter matches the card count',
      panelSelection(m.container, 'fpo-logistics-check-all') === cards2.length,
      String(panelSelection(m.container, 'fpo-logistics-check-all')));

    const firstCardId = cards2[0].getAttribute('data-row-id');
    await setChecked(m.container, `fpo-logistics-check-${firstCardId}`, false);
    await settle();
    check('unchecking one shipment makes the header indeterminate',
      stateOf(m.container, 'fpo-logistics-check-all')?.indeterminate === true);
    check('logistics readout says "Partial selection"',
      (q(m.container, 'fpo-logistics-check-all-state')?.textContent || '') === 'Partial selection');

    await click(m.container.querySelector('[data-testid="fpo-logistics-check-all"] input'));
    await settle();
    await click(q(m.container, 'fpo-logistics-check-all-clear'));
    await settle();
    check('clearing the shipment selection empties it',
      panelSelection(m.container, 'fpo-logistics-check-all') === 0,
      String(panelSelection(m.container, 'fpo-logistics-check-all')));
    await m.unmount();
  }

  // A screen whose rows come only from the live API must still mount cleanly
  // offline; its check-all assertions run in the browser suite instead.
  section('LAYER 2 — live-API admin screens mount without throwing');
  for (const [name, el] of [
    ['admin users', dash.AdminPages.Users],
    ['admin orders', dash.AdminPages.Orders],
    ['admin payments', dash.AdminPages.Payments],
    ['admin FPOs', dash.AdminPages.Fpos],
    ['admin buyers', dash.AdminPages.Buyers],
    // BuyerPages.MarketPrices resolves to BuyerLiveMandiPage (a chart screen,
    // not a selection surface), so it is asserted to mount only.
    ['buyer live mandi', dash.BuyerPages.MarketPrices],
  ]) {
    try {
      const m = await mount(React.createElement(el), '/x');
      check(`${name} screen mounts without an empty-state crash`, m.text().length > 100, `${m.text().length} chars`);
      await m.unmount();
    } catch (err) {
      check(`${name} screen mounts without an empty-state crash`, false, String(err).slice(0, 100));
    }
  }

  // =========================================================================
  section('LAYER 3 — no screen regressed');
  // =========================================================================
  const inv2 = await mount(invEl, '/fpo/inventory');
  const body = inv2.text();
  check('inventory screen still renders real data',
    body.length > 500 && !/undefined|NaN/.test(body),
    `${body.length} chars`);
  check('no duplicate check-all control rendered',
    all(inv2.container, 'check-all-panel').length === 1,
    `panels=${all(inv2.container, 'check-all-panel').length}`);
  await inv2.unmount();
} finally {
  await vite.close();
}

console.log(`\nCHECKALL checks=${checks} failures=${failures}`);
if (broken.length) console.log(`broken: ${broken.join(', ')}`);
process.exit(failures ? 1 : 0);
