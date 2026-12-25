import { ApiError, MAX_TTS, buildRequest, createLimiter, parseAudio, parseResult, ttsLanguage } from '../lib/core.js';

export const config = { maxDuration: 60 };

const MODELS = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
// The Android app may load its files from the device, which makes these its origins.
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];
const allow = createLimiter(60, 60_000);

async function speak(req, res) {
  const text = String(req.query.text || '').trim();
  const lang = ttsLanguage(req.query.lang || 'en');
  if (!text) throw new ApiError(400, 'empty_text', 'النص فارغ');
  if (text.length > MAX_TTS) throw new ApiError(413, 'text_too_long', 'النص طويل بزاف للنطق');
  if (!lang) throw new ApiError(400, 'tts_unsupported', 'النطق غير متوفر لهذه اللغة');

  const url = `https://translate.googleapis.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=${lang}&client=gtx`;
  const audio = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Referer: 'https://translate.google.com/',
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!audio.ok || !audio.headers.get('content-type')?.startsWith('audio/')) {
    throw new ApiError(502, 'tts_failed', 'تعذر توليد الصوت');
  }
  res.setHeader('Content-Type', 'audio/mpeg');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.status(200).send(Buffer.from(await audio.arrayBuffer()));
}

async function transcribe(body) {
  const audio = parseAudio(body);
  const apiKey = process.env.ATLANTICA_API_KEY;
  if (!apiKey) throw new ApiError(503, 'voice_not_configured', 'فهم الصوت الأمازيغي مازال ما تفعلش فالخادم');
  const form = new FormData();
  form.append('file', new Blob([audio.bytes], { type: audio.type }), audio.name);
  form.append('model', 'atlantica-asr-1.0');
  form.append('language', body.sourceLang);
  form.append('script', 'latin');
  let response, data;
  try {
    response = await fetch('https://api.atlantica.ma/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(25_000),
    });
    data = await response.json();
  } catch (error) {
    console.error('atlantica', error.name);
  }
  if (!response?.ok || typeof data?.text !== 'string') {
    if (response) console.error('atlantica', response.status);
    throw new ApiError(503, 'provider_unavailable', 'خدمة الصوت مشغولة، أعد المحاولة');
  }
  const text = data.text.trim();
  if (!text) throw new ApiError(422, 'no_speech', 'ماسمعنا والو، عاود هضر');
  return text;
}

async function translate(req, res) {
  const spoken = Boolean(req.body?.audio);
  // Check the target language before paying for a transcription.
  if (spoken) buildRequest({ ...req.body, image: undefined, text: '-' });
  const heard = spoken ? await transcribe(req.body) : null;
  const request = spoken ? buildRequest({ ...req.body, image: undefined, text: heard }, true) : buildRequest(req.body);
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new ApiError(500, 'not_configured', 'الخادم غير مهيأ (GEMINI_API_KEY)');

  for (const model of MODELS) {
    let response, data;
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(12_000),
      });
      data = await response.json();
    } catch (error) {
      console.error('gemini', model, error.name);
      continue;
    }
    if (response.ok) {
      const result = parseResult(data, !spoken && Boolean(req.body.image));
      if (result) return res.status(200).json(spoken ? { ...result, sourceText: heard } : result);
      console.error('gemini', model, 'empty', data.candidates?.[0]?.finishReason);
    } else {
      // Status only: provider messages can carry request details.
      console.error('gemini', model, response.status, data.error?.status);
      if (response.status === 400 || response.status === 403) break;
    }
  }
  throw new ApiError(503, 'provider_unavailable', 'خدمة الترجمة مشغولة، أعد المحاولة');
}

export default async function handler(req, res) {
  const origin = req.headers.origin;
  res.setHeader('Vary', 'Origin');
  if (APP_ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();

  try {
    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
    if (!allow(ip)) throw new ApiError(429, 'rate_limited', 'طلبات كثيرة، تسنى شوية');
    if (req.method === 'GET' && req.query.tts === '1') return await speak(req, res);
    if (req.method === 'POST') return await translate(req, res);
    throw new ApiError(405, 'method_not_allowed', 'Method not allowed');
  } catch (error) {
    if (error instanceof ApiError) {
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    console.error('api', error.name);
    return res.status(500).json({ error: 'خطأ في الخادم', code: 'server_error' });
  }
}
