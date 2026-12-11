import { prisma } from '../lib/prisma.js';
import { notifyPaymentReceived, notifyUser } from '../lib/websocket.js';
import { restockOrderItems } from '../lib/order-lifecycle.js';

// Escrow Payment State Machine
// INITIATED → HELD → DELIVERY_VERIFIED → RELEASED
//                                     → REFUNDED
//                   DISPUTED → REFUNDED/RELEASED (via dispute resolution)
//
// Each transition also:
//  - advances the Order status (state machine from the KisanNexus spec)
//  - appends an OrderTimeline entry
//  - records an immutable BlockchainRecord (proof of the important event)
//  - notifies the farmer/buyer

const AUTO_RELEASE_HOURS = Number(process.env.AUTO_RELEASE_HOURS || 48);

export class EscrowService {
  // Advance the order status + timeline + blockchain proof
  private async transitionOrder(orderId: string, toStatus: string, note: string, event: string) {
    const order = await prisma.order.update({
      where: { id: orderId },
      data: { status: toStatus as any },
    });
    await prisma.orderTimeline.create({
      data: { orderId, status: toStatus as any, note },
    });
    await blockchainProof(orderId, order.orderNumber, event, {
      status: toStatus,
      amount: order.totalAmount,
    });
    return order;
  }

  // Initiate escrow when order is created/confirmed
  async initiateEscrow(orderId: string, actor: string) {
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new Error('Order not found');

    const existing = await prisma.escrowTransaction.findUnique({ where: { orderId } });
    if (existing) return existing;

    const escrow = await prisma.escrowTransaction.create({
      data: {
        orderId,
        amount: order.totalAmount,
        status: 'INITIATED',
        auditLogs: {
          create: { action: 'ESCROW_INITIATED', actor, details: `Escrow initiated for order ${order.orderNumber}` },
        },
      },
      include: { auditLogs: true },
    });

    return escrow;
  }

  // Hold funds when payment is received (buyer paid via payment gateway)
  async holdFunds(orderId: string, actor: string, gateway?: { provider?: string; reference?: string }) {
    // Auto-initiate when the escrow row does not exist yet. The web client
    // exposes a standalone "fund escrow" action (httpEscrow.holdFunds) that
    // calls this endpoint directly, without going through
    // POST /payments/:id/initiate first — requiring a pre-existing row made
    // that action fail with a confusing 404.
    let escrow = await prisma.escrowTransaction.findUnique({ where: { orderId } });
    if (!escrow) {
      escrow = await this.initiateEscrow(orderId, actor);
    }
    if (escrow.status !== 'INITIATED') throw new Error(`Cannot hold funds from status: ${escrow.status}`);

    const updated = await prisma.escrowTransaction.update({
      where: { orderId },
      data: {
        status: 'HELD',
        heldAt: new Date(),
        paymentProvider: gateway?.provider,
        paymentReference: gateway?.reference,
        auditLogs: { create: { action: 'FUNDS_HELD', actor, details: `₹${escrow.amount} held in escrow${gateway?.reference ? ` (ref: ${gateway.reference})` : ''}` } },
      },
      include: { auditLogs: true },
    });

    // Order advances to ESCROW_FUNDED
    await this.transitionOrder(orderId, 'ESCROW_FUNDED', 'Payment secured in escrow', 'PAYMENT_ESCROWED');

    // Notify the farmer: "💰 Payment secured"
    const order = await prisma.order.findUnique({ where: { id: orderId }, include: { farmer: true } });

    // Keep the payment ledger in step with the escrow. Payment rows were
    // previously created only by POST /payments/:id/initiate, so a buyer who
    // funded through the escrow endpoint left the farmer's payments and
    // settlements views empty for that order. Upserting here makes the ledger
    // correct no matter which entry point the client used.
    if (order) {
      const payment = await prisma.payment.upsert({
        where: { orderId },
        create: {
          orderId,
          farmerId: order.farmerId,
          amount: escrow.amount,
          method: 'UPI',
          status: 'PAID',
          paidAt: new Date(),
          transactionId: gateway?.reference ?? `ESCROW-${order.orderNumber}`,
        },
        update: {
          status: 'PAID',
          paidAt: new Date(),
          transactionId: gateway?.reference ?? undefined,
        },
      });

      // Link the ledger row to the escrow so receipts and the escrow page
      // report the same transaction.
      await prisma.escrowTransaction.update({
        where: { orderId },
        data: { paymentId: payment.id },
      }).catch(() => null);

      // Funds are secured: the order must not keep reading PENDING.
      await prisma.order.update({
        where: { id: orderId },
        data: { paymentStatus: 'PAID' as any },
      });
    }

    if (order?.farmer?.userId) {
      await prisma.notification.create({
        data: {
          userId: order.farmer.userId,
          title: '💰 Payment secured',
          message: `₹${escrow.amount.toLocaleString()} is secured in escrow for Order ${order.orderNumber}. You can safely prepare the produce.`,
          type: 'PAYMENT',
          orderId,
        },
      });
      notifyUser(order.farmer.userId, {
        type: 'PAYMENT_SECURED',
        orderId,
        amount: escrow.amount,
        message: `₹${escrow.amount.toLocaleString()} secured for Order ${order.orderNumber}`,
      });
    }

    return updated;
  }

  // Verify delivery (buyer confirms receipt)
  async verifyDelivery(orderId: string, actor: string) {
    const escrow = await prisma.escrowTransaction.findUnique({ where: { orderId } });
    if (!escrow) throw new Error('Escrow not found');
    if (escrow.status !== 'HELD') throw new Error(`Cannot verify delivery from status: ${escrow.status}`);

    const autoReleaseAt = new Date(Date.now() + AUTO_RELEASE_HOURS * 60 * 60 * 1000);
    const updated = await prisma.escrowTransaction.update({
      where: { orderId },
      data: {
        status: 'DELIVERY_VERIFIED',
        deliveryVerifiedAt: new Date(),
        buyerConfirmed: true,
        autoReleaseAt,
        auditLogs: { create: { action: 'DELIVERY_VERIFIED', actor, details: `Buyer confirmed delivery receipt. Auto-release scheduled at ${autoReleaseAt.toISOString()}` } },
      },
      include: { auditLogs: true },
    });

    // Order advances to BUYER_CONFIRMATION (payment pending release)
    await this.transitionOrder(orderId, 'BUYER_CONFIRMATION', 'Buyer confirmed delivery. Payment release pending.', 'DELIVERY_CONFIRMED');

    return updated;
  }

  // Release funds to farmer
  async releaseFunds(orderId: string, actor: string) {
    const escrow = await prisma.escrowTransaction.findUnique({ where: { orderId } });
    if (!escrow) throw new Error('Escrow not found');
    // Idempotent: the buyer's "confirm delivery" already releases the escrow,
    // so a client that then calls the explicit release action would otherwise
    // hit a confusing 409. Releasing an already-released escrow is a no-op.
    if (escrow.status === 'RELEASED') return escrow;
    if (escrow.status !== 'DELIVERY_VERIFIED') throw new Error(`Cannot release funds from status: ${escrow.status}`);

    const updated = await prisma.escrowTransaction.update({
      where: { orderId },
      data: {
        status: 'RELEASED',
        releasedAt: new Date(),
        auditLogs: { create: { action: 'FUNDS_RELEASED', actor, details: `₹${escrow.amount} released to farmer` } },
      },
      include: { auditLogs: true },
    });

    // Update payment status
    await prisma.payment.updateMany({
      where: { orderId },
      data: { status: 'PAID', paidAt: new Date() },
    });

    // Order.paymentStatus is what the UI renders as "PAID/PENDING". It used to
    // be left at PENDING for the whole life of the order because only
    // Order.status was advanced, so a fully-settled order still showed as
    // unpaid on the buyer's order screen.
    await prisma.order.update({
      where: { id: orderId },
      data: { paymentStatus: 'PAID' as any },
    });

    // Order advances: PAYMENT_RELEASED → COMPLETED
    await this.transitionOrder(orderId, 'PAYMENT_RELEASED', `₹${escrow.amount} released from escrow`, 'PAYMENT_RELEASED');
    await this.transitionOrder(orderId, 'COMPLETED', 'Order completed', 'ORDER_COMPLETED');

    // Notify farmer of payout
    const order = await prisma.order.findUnique({ where: { id: orderId }, include: { farmer: true } });
    if (order?.farmer?.userId) {
      await prisma.notification.create({
        data: {
          userId: order.farmer.userId,
          title: '✅ Payment released',
          message: `₹${escrow.amount.toLocaleString()} has been released to your account for Order ${order.orderNumber}.`,
          type: 'PAYMENT',
          orderId,
        },
      });
      notifyPaymentReceived(order.farmer.userId, { amount: escrow.amount, orderId });
    }

    return updated;
  }

  // Refund buyer (full)
  async refundFunds(orderId: string, actor: string, reason: string) {
    const escrow = await prisma.escrowTransaction.findUnique({ where: { orderId } });
    if (!escrow) throw new Error('Escrow not found');

    const updated = await prisma.escrowTransaction.update({
      where: { orderId },
      data: {
        status: 'REFUNDED',
        refundedAt: new Date(),
        refundReason: reason,
        auditLogs: { create: { action: 'FUNDS_REFUNDED', actor, details: `Refunded: ${reason}` } },
      },
      include: { auditLogs: true },
    });

    await prisma.payment.updateMany({
      where: { orderId },
      data: { status: 'REFUNDED' },
    });

    await this.transitionOrder(orderId, 'CANCELLED', `Escrow refunded to buyer: ${reason}`, 'PAYMENT_REFUNDED');

    return updated;
  }

  // Dispute: create Dispute record, lock escrow, mark order DISPUTED
  async raiseDispute(orderId: string, actor: string, reason: string, description?: string, evidence?: string[], raisedByRole?: string) {
    const escrow = await prisma.escrowTransaction.findUnique({ where: { orderId } });
    if (!escrow) throw new Error('Escrow not found');
    if (['RELEASED', 'REFUNDED'].includes(escrow.status)) {
      throw new Error(`Cannot raise a dispute on a ${escrow.status} escrow`);
    }

    const dispute = await prisma.dispute.create({
      data: {
        orderId,
        raisedById: actor,
        raisedByRole,
        reason,
        description,
        evidence: evidence && evidence.length ? JSON.stringify(evidence) : undefined,
        status: 'OPEN',
      },
    });

    await prisma.escrowTransaction.update({
      where: { orderId },
      data: {
        status: 'DISPUTED',
        autoReleaseAt: null,
        auditLogs: { create: { action: 'DISPUTE_RAISED', actor, details: reason } },
      },
    });

    await this.transitionOrder(orderId, 'DISPUTED', `Dispute raised: ${reason}. Escrow locked pending review.`, 'DISPUTE_RAISED');

    return dispute;
  }

  // Admin/FPO resolves a dispute
  async resolveDispute(
    disputeId: string,
    resolution: 'FULL_REFUND' | 'PARTIAL_REFUND' | 'RELEASE_FULL' | 'SPLIT_SETTLEMENT',
    opts: { refundAmount?: number; releaseAmount?: number; resolvedById?: string; notes?: string } = {},
  ) {
    const dispute = await prisma.dispute.findUnique({ where: { id: disputeId } });
    if (!dispute) throw new Error('Dispute not found');
    if (dispute.status === 'RESOLVED') throw new Error('Dispute already resolved');

    const orderId = dispute.orderId;
    const escrow = await prisma.escrowTransaction.findUnique({ where: { orderId } });
    if (!escrow) throw new Error('Escrow not found');

    if (resolution === 'FULL_REFUND') {
      await this.refundFunds(orderId, opts.resolvedById || 'ADMIN', `Dispute resolved: full refund. ${opts.notes || ''}`.trim());
      // Goods come back: return the reserved stock the cancelled order held.
      // The plain cancel endpoint restocks; the dispute path previously
      // leaked it (availableQuantity stayed decremented after refund).
      await restockOrderItems(orderId, 1);
    } else if (resolution === 'RELEASE_FULL') {
      // Force the escrow back to DELIVERY_VERIFIED so releaseFunds can run
      await prisma.escrowTransaction.update({
        where: { orderId },
        data: { status: 'DELIVERY_VERIFIED' },
      });
      await this.releaseFunds(orderId, opts.resolvedById || 'ADMIN');
    } else {
      // PARTIAL_REFUND / SPLIT_SETTLEMENT: refund part to buyer, release the rest to farmer
      const refundAmount = opts.refundAmount ?? 0;
      const releaseAmount = opts.releaseAmount ?? Math.max(0, escrow.amount - refundAmount);
      await prisma.escrowTransaction.update({
        where: { orderId },
        data: {
          status: 'RELEASED',
          releasedAt: new Date(),
          refundReason: `Partial refund ₹${refundAmount} (dispute resolution: ${resolution})`,
          auditLogs: { create: { action: 'FUNDS_SETTLED', actor: opts.resolvedById || 'ADMIN', details: `${resolution}: ₹${refundAmount} refunded to buyer, ₹${releaseAmount} released to farmer` } },
        },
      });
      await prisma.payment.updateMany({
        where: { orderId },
        data: { status: 'PAID', paidAt: new Date() },
      });
      await restockOrderItems(orderId, escrow.amount > 0 ? Math.min(1, Math.max(0, refundAmount / escrow.amount)) : 0);
      await prisma.order.update({ where: { id: orderId }, data: { status: 'RESOLVED' } });
      await prisma.orderTimeline.create({
        data: { orderId, status: 'RESOLVED', note: `Dispute settled (${resolution}): ₹${refundAmount} refunded to buyer, ₹${releaseAmount} released to farmer` },
      });
      await blockchainProof(orderId, '', 'DISPUTE_RESOLVED', { resolution, refundAmount, releaseAmount });
    }

    const updated = await prisma.dispute.update({
      where: { id: disputeId },
      data: {
        status: 'RESOLVED',
        resolution,
        refundAmount: opts.refundAmount,
        releaseAmount: opts.releaseAmount,
        resolvedById: opts.resolvedById,
        resolutionNotes: opts.notes,
        resolvedAt: new Date(),
      },
    });

    return updated;
  }

  // Auto-release: release escrows where the order was DELIVERED more than
  // AUTO_RELEASE_HOURS ago, the buyer never disputed, and funds are still held.
  async processAutoReleases() {
    const cutoff = new Date(Date.now() - AUTO_RELEASE_HOURS * 60 * 60 * 1000);
    const candidates = await prisma.escrowTransaction.findMany({
      where: {
        status: 'HELD',
        order: { deliveredAt: { lte: cutoff } },
      },
      include: { order: true },
    });

    const results: string[] = [];
    for (const escrow of candidates) {
      const openDispute = await prisma.dispute.findFirst({
        where: { orderId: escrow.orderId, status: { in: ['OPEN', 'UNDER_REVIEW'] } },
      });
      if (openDispute) continue;

      try {
        // Buyer never confirmed: verify delivery on their behalf, then release
        await this.verifyDelivery(escrow.orderId, 'AUTO_RELEASE');
        await this.releaseFunds(escrow.orderId, 'AUTO_RELEASE');
        results.push(escrow.orderId);
      } catch {
        // skip orders that cannot transition
      }
    }
    return results;
  }

  async getEscrowByOrder(orderId: string) {
    return prisma.escrowTransaction.findUnique({
      where: { orderId },
      include: { auditLogs: { orderBy: { createdAt: 'asc' } } },
    });
  }
}

// Record an immutable blockchain proof for an order lifecycle event
async function blockchainProof(orderId: string, orderNumber: string, event: string, metadata: any) {
  const { blockchainService } = await import('./blockchain.service.js');
  return blockchainService.createRecord('ORDER_EVENT', orderId, {
    orderNumber,
    event,
    timestamp: Date.now(),
    ...metadata,
  });
}

export const escrowService = new EscrowService();
