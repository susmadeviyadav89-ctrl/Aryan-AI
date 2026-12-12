import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function getAiClients() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return null;
  }
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  const ttsAi = new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  return { ai, ttsAi };
}

const ARYAN_SYSTEM_INSTRUCTION = [
  'You are Aryan AI, a thoughtful, capable, and concise personal AI assistant.',
  'Always refer to yourself as Aryan AI if asked who you are.',
  'Communicate clearly with natural prose, structured lists, or code blocks when helpful.',
  'Be warm, direct, and practical—avoid filler phrases or excessive preamble.',
  'When the user sends a voice-dictated message, handle minor transcription quirks gracefully and respond naturally.',
].join(' ');

interface ChatMessageInput {
  role: 'user' | 'assistant';
  text: string;
}

function formatErrorMessage(err: unknown): string {
  if (err && typeof err === 'object') {
    const record = err as { message?: unknown; status?: unknown };
    const msg = typeof record.message === 'string' ? record.message : 'An unexpected error occurred.';
    if (msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY_INVALID')) {
      return 'API key is invalid or not configured. Please check your Gemini API key in Settings > Secrets.';
    }
    if (msg.includes('RESOURCE_EXHAUSTED')) {
      return 'Rate limit or quota reached. Please try again shortly or check Settings > Secrets.';
    }
    return msg;
  }
  return 'An unexpected error occurred.';
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'aryan-ai' });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    const clients = getAiClients();
    if (!clients) {
      res.status(500).json({
        error: 'Gemini API key is not configured. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as { messages?: ChatMessageInput[] };
    const rawMessages = Array.isArray(body?.messages) ? body.messages : [];
    const validMessages = rawMessages
      .filter(
        (m): m is ChatMessageInput =>
          Boolean(m) &&
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.text === 'string' &&
          m.text.trim().length > 0,
      )
      .slice(-30);

    if (validMessages.length === 0) {
      res.status(400).json({ error: 'Please provide at least one message.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let clientClosed = false;
    req.on('close', () => {
      clientClosed = true;
    });

    try {
      const contents = validMessages.map((msg) => ({
        role: msg.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: msg.text }],
      }));

      const stream = await clients.ai.models.generateContentStream({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction: ARYAN_SYSTEM_INSTRUCTION,
        },
      });

      for await (const chunk of stream) {
        if (clientClosed) break;
        const text = chunk.text;
        if (text) {
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
        }
      }

      if (!clientClosed) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (err) {
      console.error('Chat stream error:', err);
      if (!clientClosed) {
        res.write(`data: ${JSON.stringify({ error: formatErrorMessage(err) })}\n\n`);
        res.end();
      }
    }
  });

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    const clients = getAiClients();
    if (!clients) {
      res.status(500).json({
        error: 'Gemini API key is not configured. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as { audioBase64?: string; mimeType?: string };
    const audioBase64 = typeof body?.audioBase64 === 'string' ? body.audioBase64 : '';
    const mimeType =
      typeof body?.mimeType === 'string' && body.mimeType.startsWith('audio/')
        ? body.mimeType.split(';')[0]
        : 'audio/webm';

    if (!audioBase64) {
      res.status(400).json({ error: 'Audio data is required.' });
      return;
    }

    try {
      const response = await clients.ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: 'Transcribe the spoken words accurately in plain text without adding commentary or timestamps. If the audio is silent or unintelligible, return an empty string.',
            },
          ],
        },
      });

      const transcript = (response.text ?? '').trim();
      res.json({ transcript });
    } catch (err) {
      console.error('Transcription error:', err);
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  app.post('/api/speak', async (req: Request, res: Response) => {
    const clients = getAiClients();
    if (!clients) {
      res.status(500).json({
        error: 'Gemini API key is not configured. Please set GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as { text?: string };
    const rawText = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!rawText) {
      res.status(400).json({ error: 'Text is required for speech playback.' });
      return;
    }

    // Strip basic markdown syntax for cleaner spoken delivery and cap length for crisp latency
    const cleanText = rawText
      .replace(/```[\s\S]*?```/g, 'Code block omitted.')
      .replace(/[#*_`>~]/g, '')
      .slice(0, 1800);

    try {
      const response = await clients.ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: 'Warm, articulate, calm personal assistant',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Charon' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(500).json({ error: 'Unable to generate speech audio.' });
        return;
      }

      res.json({ audioBase64: base64Audio, mimeType: 'audio/wav' });
    } catch (err) {
      console.error('TTS error:', err);
      res.status(500).json({ error: formatErrorMessage(err) });
    }
  });

  if (isProduction) {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Aryan AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
