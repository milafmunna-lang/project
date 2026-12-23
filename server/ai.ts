import { GoogleGenAI } from '@google/genai';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'GEMINI_API_KEY is not configured yet. Please add your API key in Settings > Secrets to enable AI features.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function generateAiText(
  prompt: string,
  systemInstruction: string
): Promise<string> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: 'low',
    },
    store: false,
  });
  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('The AI service returned an empty response. Please try again.');
  }
  return text;
}

export async function generateAiJson<T>(
  prompt: string,
  systemInstruction: string,
  schema: Record<string, unknown>
): Promise<T> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction: systemInstruction,
    generation_config: {
      thinking_level: 'low',
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema,
    },
    store: false,
  });
  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('The AI service returned an empty structured response.');
  }
  return JSON.parse(raw) as T;
}

export function formatAiError(error: unknown): { status: number; message: string } {
  const err = error as { status?: number; message?: string };
  const msg = String(err?.message || 'Unexpected AI service error.');
  if (err?.status === 503 || msg.includes('GEMINI_API_KEY')) {
    return { status: 503, message: msg };
  }
  if (msg.includes('API_KEY_INVALID') || msg.includes('403') || msg.includes('PERMISSION_DENIED')) {
    return {
      status: 403,
      message: 'Gemini API key was rejected. Please verify GEMINI_API_KEY in Settings > Secrets.',
    };
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return {
      status: 429,
      message: 'AI usage limit reached temporarily. Please wait a moment and try again.',
    };
  }
  return { status: 500, message: msg };
}
