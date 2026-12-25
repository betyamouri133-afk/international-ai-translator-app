export const PUBLIC_HOST = 'international-ai-translator-app-ash.vercel.app';

// On the web the API is on the same site. Inside the Android app, files come from https://localhost.
const API_BASE =
  typeof location !== 'undefined' && location.origin === 'https://localhost' ? `https://${PUBLIC_HOST}` : '';

export interface Translation {
  translation: string;
  sourceText?: string;
}

export async function readTranslation(res: Response): Promise<Translation> {
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || 'تعذرت الترجمة من الخادم');
  if (typeof data?.translation !== 'string' || !data.translation.trim()) {
    throw new Error('الخادم ما رجع حتى ترجمة');
  }
  return data;
}

export async function requestTranslation(body: object, signal: AbortSignal): Promise<Translation> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new Error('تحقق من الاتصال بالإنترنت');
  }
  return readTranslation(res);
}

// The voice service takes 200 characters at a time.
export function splitForSpeech(text: string, max = 200): string[] {
  const chunks: string[] = [];
  let rest = text.trim();
  while (rest.length > max) {
    const head = rest.slice(0, max);
    const stop = Math.max(...['.', '!', '?', '؟', '،', ',', '。', '\n'].map((c) => head.lastIndexOf(c)));
    const cut = stop > max / 3 ? stop + 1 : head.lastIndexOf(' ') > 0 ? head.lastIndexOf(' ') : max;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

export async function fetchSpeech(text: string, lang: string, signal: AbortSignal): Promise<Blob> {
  const query = new URLSearchParams({ tts: '1', text, lang });
  const res = await fetch(`${API_BASE}/api/translate?${query}`, { signal });
  if (!res.ok || !res.headers.get('content-type')?.startsWith('audio/')) throw new Error('tts');
  return res.blob();
}
