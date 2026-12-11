import { Router } from 'express';
import { asyncHandler, ok, fail } from '../config/response.js';
import * as aiService from '../services/ai.service.js';

const router = Router();

// POST /api/code/generate - Generate code
router.post('/generate', asyncHandler(async (req, res) => {
  const { language, description, context, framework } = req.body;

  if (!language || !description) {
    return res.status(400).json(fail('Language and description are required', 'INVALID_INPUT'));
  }

  const code = await aiService.generateCode({
    language,
    description,
    context,
    framework,
  });

  res.json(ok({ code, language, description }));
}));

// POST /api/code/debug - Debug and fix code
router.post('/debug', asyncHandler(async (req, res) => {
  const { language, code, error, description } = req.body;

  if (!language || !code || !description) {
    return res.status(400).json(fail('Language, code, and description are required', 'INVALID_INPUT'));
  }

  const solution = await aiService.debugCode({
    language,
    code,
    error,
    description,
  });

  res.json(ok({ solution, originalCode: code }));
}));

// POST /api/code/explain - Explain code
router.post('/explain', asyncHandler(async (req, res) => {
  const { language, code, focus } = req.body;

  if (!language || !code) {
    return res.status(400).json(fail('Language and code are required', 'INVALID_INPUT'));
  }

  const explanation = await aiService.explainCode({
    language,
    code,
    focus,
  });

  res.json(ok({ explanation, code }));
}));

// POST /api/code/refactor - Refactor code
router.post('/refactor', asyncHandler(async (req, res) => {
  const { language, code, goals, framework } = req.body;

  if (!language || !code || !goals || !Array.isArray(goals)) {
    return res.status(400).json(fail('Language, code, and goals array are required', 'INVALID_INPUT'));
  }

  const result = await aiService.refactorCode({
    language,
    code,
    goals,
    framework,
  });

  res.json(ok({ result, originalCode: code, goals }));
}));

// POST /api/code/chat - General code chat
router.post('/chat', asyncHandler(async (req, res) => {
  const { message, language, context } = req.body;

  if (!message) {
    return res.status(400).json(fail('Message is required', 'INVALID_INPUT'));
  }

  const systemPrompt = `You are an expert coding assistant powered by ox-alpha model. 
You help developers write better code, debug issues, and learn programming concepts.
${language ? `Focus on ${language} development.` : ''}
${context ? `Context: ${context}` : ''}`;

  const response = await aiService.generateChatCompletion({
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: message },
    ],
  });

  res.json(ok({ response, message }));
}));

export default router;
