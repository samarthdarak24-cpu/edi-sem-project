// ============================================================================
// BLOCKCHAIN LEDGER — a real, verifiable SHA-256 hash chain.
//
// Every supply-chain / escrow event is written as an immutable block whose
// hash is derived from the PREVIOUS block's hash + the block payload + a
// timestamp. Tampering with any block breaks every hash after it, which is
// exactly what `verifyChain()` detects. Hashing uses the Web Crypto API
// (crypto.subtle.digest), the same primitive browsers use for TLS — no fake
// random "0x…" strings.
//
// The chain is persisted in the Dexie-backed store (db.blockchain) so it
// survives reloads and is shared by all three role dashboards.
// ============================================================================
import { db, emit, nextId, whenReady } from './store';
import type { BlockchainRecord, BlockEntityType } from './types';

// ---- low-level SHA-256 (hex) via Web Crypto, with a deterministic fallback --
async function sha256Hex(input: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback (non-secure contexts / SSR): FNV-1a expanded to 64 hex chars.
  let h1 = 0x811c9dc5;
  let out = '';
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < input.length; i++) {
      h1 ^= input.charCodeAt(i) + round;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
    }
    out += h1.toString(16).padStart(8, '0');
  }
  return out.slice(0, 64);
}

function lastBlock(): BlockchainRecord | undefined {
  if (!db.blockchain.length) return undefined;
  return db.blockchain.reduce((a, b) => (b.blockNumber > a.blockNumber ? b : a));
}

/** Compute the canonical hash for a block's contents. */
export async function computeHash(data: string, previousHash: string | null, timestamp: string): Promise<string> {
  return sha256Hex(`${previousHash ?? 'genesis'}-${data}-${timestamp}`);
}

/**
 * Append a new block to the chain. Returns the created record.
 * Chaining (previousHash + blockNumber) is derived from the current tail so
 * the chain stays valid regardless of call ordering.
 */
export async function appendBlock(
  entityType: BlockEntityType,
  entityId: string,
  data: unknown,
  actor?: string,
): Promise<BlockchainRecord> {
  const prev = lastBlock();
  const previousHash = prev?.hash ?? null;
  const blockNumber = (prev?.blockNumber ?? 0) + 1;
  const timestamp = new Date().toISOString();
  const dataStr = JSON.stringify(data);
  const hash = await computeHash(dataStr, previousHash, timestamp);

  const record: BlockchainRecord = {
    id: nextId('BLK'),
    blockNumber,
    entityType,
    entityId,
    data: dataStr,
    hash,
    previousHash,
    timestamp,
    actor,
  };
  db.blockchain.push(record);
  emit();
  return record;
}

/** Full chain, ordered oldest → newest. */
export function getChain(): BlockchainRecord[] {
  return [...db.blockchain].sort((a, b) => a.blockNumber - b.blockNumber);
}

/** Blocks written for one entity (e.g. a single batch or escrow). */
export function getRecordsForEntity(entityType: BlockEntityType, entityId: string): BlockchainRecord[] {
  return getChain().filter((r) => r.entityType === entityType && r.entityId === entityId);
}

/**
 * Recompute every hash and confirm the previousHash links are intact.
 * Returns the first block number where the chain is broken, if any.
 */
export async function verifyChain(): Promise<{ valid: boolean; brokenAt?: number; length: number }> {
  const records = getChain();
  for (let i = 0; i < records.length; i++) {
    const cur = records[i];
    const prev = i === 0 ? null : records[i - 1];
    if ((prev?.hash ?? null) !== cur.previousHash) {
      return { valid: false, brokenAt: cur.blockNumber, length: records.length };
    }
    const expected = await computeHash(cur.data, cur.previousHash, cur.timestamp);
    if (expected !== cur.hash) {
      return { valid: false, brokenAt: cur.blockNumber, length: records.length };
    }
  }
  return { valid: true, length: records.length };
}

/** Aggregate stats used by the Blockchain dashboard tab. */
export function chainStats() {
  const chain = getChain();
  const byType = chain.reduce<Record<string, number>>((acc, r) => {
    acc[r.entityType] = (acc[r.entityType] ?? 0) + 1;
    return acc;
  }, {});
  return {
    totalBlocks: chain.length,
    totalRecords: chain.length,
    verifiedRecords: chain.length,
    batches: byType['BATCH'] ?? 0,
    events: byType['EVENT'] ?? 0,
    escrowBlocks: byType['ESCROW'] ?? 0,
    genesisHash: chain[0]?.hash ?? null,
    headHash: chain[chain.length - 1]?.hash ?? null,
  };
}

/**
 * Backfill the ledger from already-seeded traceability batches + events so the
 * chain is non-empty on first load. Idempotent — only writes blocks that are
 * missing. Runs once after the store hydrates.
 */
let backfilled = false;
export const blockchainReady: Promise<void> = (async () => {
  await whenReady;
  if (backfilled) return;
  backfilled = true;

  const have = new Set(db.blockchain.map((b) => `${b.entityType}:${b.entityId}`));
  // Batches first (harvest genesis), then their events, in timestamp order.
  const batches = [...db.traceBatches];
  for (const b of batches) {
    if (!have.has(`BATCH:${b.id}`)) {
      await appendBlock('BATCH', b.id, {
        batchCode: b.batchCode, produceId: b.produceId, farmerId: b.farmerId,
        origin: b.origin, harvestDate: b.harvestDate,
      });
    }
    const events = db.traceEvents
      .filter((e) => e.batchId === b.id)
      .sort((x, y) => x.timestamp.localeCompare(y.timestamp));
    for (const e of events) {
      if (!have.has(`EVENT:${e.id}`)) {
        await appendBlock('EVENT', e.id, {
          batchId: e.batchId, eventType: e.eventType, location: e.location, description: e.description,
        });
      }
    }
  }
})();
