import { prisma } from '../lib/prisma.js';
import crypto from 'crypto';

// Blockchain Traceability Service
// Creates an immutable chain of records for produce batches, quality certs, and supply-chain events

export class BlockchainService {
  // Get the latest block hash for chaining
  private async getLastHash(): Promise<string | null> {
    const last = await prisma.blockchainRecord.findFirst({ orderBy: { blockNumber: 'desc' } });
    return last?.hash || null;
  }

  // Calculate hash for a new block
  private calculateHash(data: string, previousHash: string | null, timestamp: string): string {
    return crypto.createHash('sha256').update(`${previousHash || 'genesis'}-${data}-${timestamp}`).digest('hex');
  }

  // Create a new blockchain record
  async createRecord(entityType: string, entityId: string, data: any) {
    const previousHash = await this.getLastHash();
    const timestamp = new Date().toISOString();
    const dataStr = JSON.stringify(data);
    const hash = this.calculateHash(dataStr, previousHash, timestamp);
    
    const lastBlock = await prisma.blockchainRecord.findFirst({ orderBy: { blockNumber: 'desc' } });
    const blockNumber = (lastBlock?.blockNumber || 0) + 1;

    return prisma.blockchainRecord.create({
      data: {
        entityType,
        entityId,
        hash,
        previousHash,
        data: dataStr,
        blockNumber,
        timestamp: new Date(timestamp),
      },
    });
  }

  // Verify chain integrity
  async verifyChain(): Promise<{ valid: boolean; brokenAt?: number }> {
    const records = await prisma.blockchainRecord.findMany({ orderBy: { blockNumber: 'asc' } });
    
    for (let i = 1; i < records.length; i++) {
      const current = records[i];
      const previous = records[i - 1];
      
      if (current.previousHash !== previous.hash) {
        return { valid: false, brokenAt: current.blockNumber };
      }
      
      const expectedHash = this.calculateHash(current.data, current.previousHash, current.timestamp.toISOString());
      if (current.hash !== expectedHash) {
        return { valid: false, brokenAt: current.blockNumber };
      }
    }
    
    return { valid: true };
  }

  // Get records for an entity
  async getRecordsForEntity(entityType: string, entityId: string) {
    return prisma.blockchainRecord.findMany({
      where: { entityType, entityId },
      orderBy: { blockNumber: 'asc' },
    });
  }

  // Get all records
  async getAllRecords(take = 50) {
    return prisma.blockchainRecord.findMany({
      orderBy: { blockNumber: 'desc' },
      take,
    });
  }

  // Create traceability batch
  async createBatch(data: {
    batchCode: string;
    cropId: string;
    farmerId: string;
    quantity: number;
    unit?: string;
    origin: string;
    harvestDate: string;
    qualityGrade?: string;
  }) {
    const unit = data.unit || 'qtl';
    const batch = await prisma.traceabilityBatch.create({
      data: {
        ...data,
        unit,
        events: {
          create: {
            eventType: 'HARVESTED',
            description: `${data.quantity} ${unit} harvested at ${data.origin}`,
            location: data.origin,
            timestamp: new Date(data.harvestDate),
          },
        },
      },
      include: { events: true },
    });

    // Record on blockchain
    await this.createRecord('BATCH', batch.id, {
      batchCode: batch.batchCode,
      cropId: batch.cropId,
      quantity: batch.quantity,
      origin: batch.origin,
      harvestDate: batch.harvestDate,
    });

    return batch;
  }

  // Add event to batch
  async addEvent(batchId: string, eventType: string, description: string, location?: string, actor?: string, metadata?: any) {
    const batch = await prisma.traceabilityBatch.findUnique({ where: { id: batchId } });
    if (!batch) throw new Error('Batch not found');

    const event = await prisma.traceabilityEvent.create({
      data: {
        batchId,
        eventType,
        description,
        location,
        actor,
        metadata: metadata ? JSON.stringify(metadata) : undefined,
      },
    });

    // Record on blockchain
    const record = await this.createRecord('EVENT', event.id, {
      batchId,
      eventType,
      description,
      location,
      actor,
    });

    // Update event with blockchain hash
    await prisma.traceabilityEvent.update({
      where: { id: event.id },
      data: { blockchainHash: record.hash },
    });

    return event;
  }

  // Get batch with events
  async getBatch(batchCode: string) {
    return prisma.traceabilityBatch.findUnique({
      where: { batchCode },
      include: { events: { orderBy: { timestamp: 'asc' } } },
    });
  }

  // Get all batches for a farmer
  async getFarmerBatches(farmerId: string) {
    return prisma.traceabilityBatch.findMany({
      where: { farmerId },
      include: { events: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}

export const blockchainService = new BlockchainService();
