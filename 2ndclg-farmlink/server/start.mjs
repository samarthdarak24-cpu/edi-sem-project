import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import http from 'http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { prisma } from './src/lib/prisma.js';
import { authMiddleware, optionalAuth } from './src/middleware/auth.js';
import { statusForError, ok } from './src/config/response.js';
import { listingWithImages, listingsWithImages } from './src/lib/images.js';
import * as aiService from './src/services/ai.service.js';
import { escrowService } from './src/services/escrow.service.js';
import { gradeQualityImage, persistDetections } from './src/services/quality-vision.js';
import { blockchainService } from './src/services/blockchain.service.js';
import { weatherService } from './src/services/weather.service.js';
import { initWebSocket, notifyUser, notifyNewOrder, notifyPaymentReceived, notifyQualityComplete, notifyOrderStatusUpdate } from './src/lib/websocket.js';
import blockchainRouter from './src/routes/blockchain.js';
import qualityRouter from './src/routes/quality.js';
import roboflowRouter from './src/routes/roboflow.js';
import codeAssistantRouter from './src/routes/code-assistant.js';
import voiceAssistantRouter from './src/routes/voice-assistant.js';
import farmerProduceRouter from './src/routes/farmerProduce.js';
import adminRouter from './src/routes/admin.js';
import { farmerAnalyticsRouter, fpoAnalyticsRouter, buyerAnalyticsRouter } from './src/routes/analytics.js';
import farmerModuleRouter from './src/routes/farmerModule.js';
import fpoModuleRouter from './src/routes/fpoModule.js';
import miscRouter from './src/routes/misc.js';
import gapsRouter from './src/routes/gaps.js';
import requirementsRouter from './src/routes/requirements.js';
import logisticsRouter from './src/routes/logistics.js';

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '10mb' }));

const server = http.createServer(app);
initWebSocket(server);

const PORT = process.env.PORT || 3011;

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Simple test login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password, role } = req.body || {};
    const validRoles = ['FARMER', 'BUYER', 'FPO', 'ADMIN'];
    const requestedRole = validRoles.includes(role) ? role : null;
    const inferredRole = (() => {
      if (requestedRole) return requestedRole;
      const local = String(email ?? '').split('@')[0].toLowerCase();
      if (local.includes('admin')) return 'ADMIN';
      if (local.includes('fpo')) return 'FPO';
      if (local.includes('buyer')) return 'BUYER';
      return 'FARMER';
    })();
    const userRole = inferredRole;
    const rawEmail = typeof email === 'string' ? email : '';
    const trimmed = rawEmail.trim().replace(/\s+/g, '');
    const normalizedEmail = trimmed.toLowerCase() || 'demo@farmlink.local';

    let user = null;
    if (trimmed) {
      user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
      if (!user && trimmed !== normalizedEmail) {
        user = await prisma.user.findUnique({ where: { email: trimmed } });
      }
    }

    if (!user) {
      const displayName = trimmed
        ? (trimmed.split('@')[0].replace(/[^a-zA-Z0-9]+/g, ' ').trim() || 'Demo User')
        : 'Demo User';
      user = await prisma.user.create({
        data: { id: `user_${Date.now()}`, name: displayName, email: normalizedEmail, password: await bcrypt.hash('password123', 10), role: userRole, status: 'ACTIVE' }
      });
    }

    const token = jwt.sign({ userId: user.id, role: user.role }, 'JWT_SECRET', { expiresIn: '24h' });
    res.json({ success: true, data: { token, user: { id: user.id, name: user.name, email: user.email, role: user.role } } });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`KisanNexus API running on http://localhost:${PORT}`);
});