// Rescues the BuyerEscrowPage whose body was mangled by a partial edit.
import fs from 'node:fs';

const file = 'src/pages/NewRoutes.tsx';
const src = fs.readFileSync(file, 'utf8');
const lines = src.split('\n');

// Boundaries: component starts at line 951 (1-based, the ===== header above the comment).
const START = 950; // 0-based index of '// ====' header for escrow section
// Find the end: the '// BUYER — /buyer/logistics' header block
let END = -1;
for (let i = START + 5; i < lines.length; i++) {
  if (lines[i].includes('// BUYER — /buyer/logistics')) { END = i - 1; break; } // include the ===== line above it
}
if (END < 0) { console.error('could not find end marker'); process.exit(1); }

const replacement = `// ===========================================================================
// BUYER — /buyer/escrow
// ===========================================================================
export const BuyerEscrowPage: React.FC = () => {
  const { data, loading, error, reload } = useAsync(async () => {
    const [ordersRes, escrows] = await Promise.all([
      strictGet<any>('/buyer/orders?limit=20'),
      // One bulk call instead of N per-order lookups: order rows without an
      // escrow record simply come back joined as null.
      strictGet<any[]>('/escrow/list').catch(() => [] as any[]),
    ]);
    const orders: any[] = ordersRes?.orders ?? [];
    const list = Array.isArray(escrows) ? escrows : [];
    return orders.map((o) => ({ order: o, escrow: list.find((e: any) => e.orderId === o.id) ?? null }));
  });

  const rows = data ?? [];
  const withEscrow = rows.filter((r) => r.escrow);
  const held = withEscrow.filter((r) => ['HELD', 'INITIATED', 'DELIVERY_VERIFIED'].includes(String(r.escrow.status)));
  const released = withEscrow.filter((r) => r.escrow.status === 'RELEASED');

  return (
    <DashboardLayout role="buyer">
      <PageHead icon={<Wallet className="h-4 w-4" />} title="Escrow"
        subtitle="Funds held against each procurement order until you accept delivery."
        right={<DemoBadge label="Sandbox payments" />} />

      {loading && <Loading text="Loading escrow positions…" />}
      {!loading && error && <ErrorState message={error} onRetry={reload} />}
      {!loading && !error && (
        <>
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <MetricCard label="Orders with escrow" value={num(withEscrow.length)} icon={<Wallet className="h-4 w-4" />} accent />
            <MetricCard label="Currently held" value={money(held.reduce((s, r) => s + Number(r.escrow.amount ?? 0), 0))} icon={<Clock className="h-4 w-4" />} />
            <MetricCard label="Released to suppliers" value={money(released.reduce((s, r) => s + Number(r.escrow.amount ?? 0), 0))} icon={<CheckCircle2 className="h-4 w-4" />} />
            <MetricCard label="Open disputes" value={num(withEscrow.filter((r) => r.escrow.status === 'DISPUTED').length)} icon={<Gavel className="h-4 w-4" />} />
          </div>

          <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-800">
            No payment gateway is configured. Escrow movements are recorded against a sandbox provider
            (<span className="font-mono">RAZORPAY_MOCK</span>) and represent state transitions in the database — no real money moves.
          </div>

          {withEscrow.length === 0 ? (
            <div className="mt-5"><Empty text="No escrow records against your orders yet." /></div>
          ) : (
            <div className="mt-5 space-y-3">
              {withEscrow.map(({ order, escrow }) => (
                <Card key={escrow.id ?? order.id}>
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={\`/buyer/orders/\${order.id}\`} className="font-mono text-sm font-bold text-brand-deep hover:underline">{order.orderNumber}</Link>
                        <Pill tone={tone(escrow.status)}>{escrow.status}</Pill>
                        {order.parentProcurementId && <Pill tone="bg-violet-50 text-violet-700 border-violet-200">Aggregated</Pill>}
                      </div>
                      <p className="mt-1.5 text-xs text-foreground-secondary">
                        {escrow.paymentProvider ?? 'RAZORPAY_MOCK'}
                        {escrow.paymentReference ? \` · \${escrow.paymentReference}\` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="font-display text-lg font-bold text-foreground">{money(escrow.amount)}</div>
                      <div className="text-[11px] text-foreground-muted">escrowed value</div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-border/60 pt-3 text-[11px] sm:grid-cols-4">
                    <div><div className="text-foreground-muted">Held at</div><div className="font-semibold text-foreground">{escrow.heldAt ? new Date(escrow.heldAt).toLocaleString('en-IN') : '—'}</div></div>
                    <div><div className="text-foreground-muted">Delivery verified</div><div className="font-semibold text-foreground">{escrow.deliveryVerifiedAt ? new Date(escrow.deliveryVerifiedAt).toLocaleString('en-IN') : '—'}</div></div>
                    <div><div className="text-foreground-muted">Released at</div><div className="font-semibold text-foreground">{escrow.releasedAt ? new Date(escrow.releasedAt).toLocaleString('en-IN') : '—'}</div></div>
                    <div><div className="text-foreground-muted">Auto-release</div><div className="font-semibold text-foreground">{escrow.autoReleaseAt ? new Date(escrow.autoReleaseAt).toLocaleDateString('en-IN') : '—'}</div></div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </>
      )}
    </DashboardLayout>
  );
};

`;

const next = [...lines.slice(0, START), ...replacement.split('\n'), ...lines.slice(END)];
fs.writeFileSync(file, next.join('\n'));
console.log('rewrote lines', START + 1, 'to', END, 'of', file);
