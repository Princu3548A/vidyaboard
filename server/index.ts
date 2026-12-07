import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { PDFParse } from 'pdf-parse';
import { CBSE_CLASS_10_CURRICULUM } from './curriculum';
import {
  answerDoubtWithAI,
  extractImageWithAI,
  generateLessonWithAI,
  generateNextStepWithAI,
  testProviderConnection,
} from './aiProvider';
import {
  addHistoryItem,
  clearSessionState,
  getProviderConfigStatus,
  getStore,
  saveNoteItem,
  saveProgress,
  saveSessionState,
  updateProviderConfig,
} from './storage';
import {
  askDoubtRequestSchema,
  generateLessonRequestSchema,
  nextStepRequestSchema,
  providerConfigSchema,
} from './validators';

const app = express();
const PORT = Number(process.env.PORT || 3001);

app.use(
  helmet({
    contentSecurityPolicy: false,
  }),
);
app.use(cors({ origin: true }));
app.use(express.json({ limit: '8mb' }));

// Upload validation: memory storage, max 15MB, strict extension & MIME whitelist
const ALLOWED_EXT = new Set(['.pdf', '.txt', '.md', '.png', '.jpg', '.jpeg', '.webp']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXT.has(ext)) {
      cb(new Error('Unsupported file type. Allowed: PDF, TXT, MD, PNG, JPG, WEBP.'));
      return;
    }
    cb(null, true);
  },
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'VidyaBoard API', timestamp: new Date().toISOString() });
});

app.get('/api/curriculum', (_req, res) => {
  res.json({ subjects: CBSE_CLASS_10_CURRICULUM });
});

app.post('/api/lessons/generate', async (req, res) => {
  const parsed = generateLessonRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lesson request', details: parsed.error.flatten() });
    return;
  }
  try {
    const result = await generateLessonWithAI(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: 'Failed to generate lesson',
      message: err instanceof Error ? err.message : 'Unknown error',
    });
  }
});

app.post('/api/lessons/next-step', async (req, res) => {
  const parsed = nextStepRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid next-step request', details: parsed.error.flatten() });
    return;
  }
  try {
    const result = await generateNextStepWithAI(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(500).json({
      error: 'Failed to generate next step',
      message: err instanceof Error ? err.message : 'Unknown error',
    });
  }
});

app.post('/api/doubts/ask', async (req, res) => {
  const parsed = askDoubtRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid doubt request', details: parsed.error.flatten() });
    return;
  }
  try {
    const response = await answerDoubtWithAI(parsed.data);
    res.json(response);
  } catch (err) {
    res.status(500).json({
      error: 'Failed to answer doubt',
      message: err instanceof Error ? err.message : 'Unknown error',
    });
  }
});

app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No file uploaded' });
      return;
    }

    const safeName = path.basename(req.file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
    const ext = path.extname(safeName).toLowerCase();
    let extractedText = '';
    let extractionMethod = 'text';
    let imageDataUrl: string | undefined;
    let ocrStatus: 'text' | 'ai-vision' | 'unavailable' | 'error' = 'text';
    let ocrError: string | undefined;
    let providerUsed: string | undefined;

    if (ext === '.txt' || ext === '.md') {
      extractedText = req.file.buffer.toString('utf-8').slice(0, 20000);
      extractionMethod = 'plain-text';
    } else if (ext === '.pdf') {
      const parser = new PDFParse({ data: req.file.buffer });
      const pdfResult = await parser.getText();
      extractedText = (pdfResult.text || '').trim().slice(0, 20000);
      extractionMethod = 'pdf-parse';
      await parser.destroy();
    } else {
      const mimeMap: Record<string, string> = {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.webp': 'image/webp',
      };
      const mime = mimeMap[ext] || 'image/png';
      imageDataUrl = `data:${mime};base64,${req.file.buffer.toString('base64')}`;
      extractionMethod = 'multimodal-vision';
      const visionRes = await extractImageWithAI(imageDataUrl, safeName);
      extractedText = visionRes.extractedText;
      ocrStatus = visionRes.ocrStatus;
      providerUsed = visionRes.providerUsed;
      ocrError = visionRes.error;
    }

    res.json({
      ok: true,
      fileName: safeName,
      sizeBytes: req.file.size,
      ext,
      extractionMethod,
      extractedText,
      imageDataUrl,
      ocrStatus,
      providerUsed,
      ocrError,
    });
  } catch (err) {
    res.status(400).json({
      error: 'Failed to process uploaded file',
      message: err instanceof Error ? err.message : 'Unknown error',
    });
  }
});

app.get('/api/state', (_req, res) => {
  res.json(getStore());
});

app.post('/api/state/progress', (req, res) => {
  const { chapterId, subjectId, completedSteps, totalSteps, quizAttempts, bestScore, weakTopics } =
    req.body || {};
  if (typeof chapterId !== 'string' || typeof subjectId !== 'string') {
    res.status(400).json({ error: 'chapterId and subjectId are required' });
    return;
  }
  const store = saveProgress({
    chapterId,
    subjectId,
    completedSteps: Number(completedSteps) || 0,
    totalSteps: Number(totalSteps) || 1,
    quizAttempts: Number(quizAttempts) || 0,
    bestScore: Number(bestScore) || 0,
    weakTopics: Array.isArray(weakTopics) ? weakTopics.map(String) : [],
    lastStudiedAt: new Date().toISOString(),
  });
  res.json(store);
});

app.post('/api/state/history', (req, res) => {
  const item = req.body;
  if (!item || typeof item.id !== 'string') {
    res.status(400).json({ error: 'Valid history item required' });
    return;
  }
  const store = addHistoryItem(item);
  res.json(store);
});

app.post('/api/state/notes', (req, res) => {
  const { id, title, subject, content } = req.body || {};
  if (typeof title !== 'string' || typeof content !== 'string') {
    res.status(400).json({ error: 'title and content are required' });
    return;
  }
  const store = saveNoteItem({
    id: typeof id === 'string' ? id : `note-${Date.now()}`,
    title: title.slice(0, 160),
    subject: typeof subject === 'string' ? subject.slice(0, 80) : 'General',
    content: content.slice(0, 10000),
    createdAt: new Date().toISOString(),
  });
  res.json(store);
});

app.post('/api/state/session', (req, res) => {
  const session = req.body;
  if (!session || !session.lesson || typeof session.stepIndex !== 'number') {
    res.status(400).json({ error: 'Valid session object required' });
    return;
  }
  const store = saveSessionState({
    ...session,
    updatedAt: new Date().toISOString(),
  });
  res.json({ ok: true, updatedAt: store.activeSession?.updatedAt });
});

app.delete('/api/state/session', (_req, res) => {
  clearSessionState();
  res.json({ ok: true });
});

app.get('/api/settings/provider', (_req, res) => {
  res.json(getProviderConfigStatus());
});

app.post('/api/settings/provider', (req, res) => {
  const parsed = providerConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid provider configuration', details: parsed.error.flatten() });
    return;
  }
  const status = updateProviderConfig(parsed.data);
  res.json(status);
});

app.post('/api/settings/test', async (_req, res) => {
  const result = await testProviderConnection();
  res.json(result);
});

// Serve production build if present
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ error: err.message || 'Request failed' });
});

app.listen(PORT, () => {
  console.log(`VidyaBoard backend running on http://localhost:${PORT}`);
});
