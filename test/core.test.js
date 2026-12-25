import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, createLimiter, languageName, parseAudio, parseResult, ttsLanguage } from '../lib/core.js';
import handler from '../api/translate.js';
import { readTranslation, splitForSpeech } from '../src/lib/api.ts';

const prompt = (body) => buildRequest(body).systemInstruction.parts[0].text;
const code = (c) => (e) => e.code === c;
const reply = (text, extra = {}) => ({ candidates: [{ content: { parts: [{ text }] }, ...extra }] });

test('languages: regional codes resolve, unknown ones do not', () => {
  assert.equal(languageName('fr-FR'), 'French');
  assert.equal(languageName('ar-MA'), 'Moroccan Darija');
  assert.equal(languageName('ar-SA'), 'Modern Standard Arabic');
  assert.equal(languageName('xx'), null);
  assert.equal(languageName('constructor'), null);
});

test('amazigh varieties get distinct prompts and the chosen script', () => {
  const all = ['shi', 'tzm', 'rif'].map((targetLang) => prompt({ text: 'salam', targetLang }));
  assert.equal(new Set(all).size, 3);
  assert.match(all[0], /Tifinagh/);
  assert.match(prompt({ text: 'a', targetLang: 'shi', script: 'latn' }), /Latin Amazigh/);
});

test('darija target asks for Arabic script; standard Arabic does not', () => {
  assert.match(prompt({ text: 'a', targetLang: 'ar-MA' }), /never Latin letters/);
  assert.doesNotMatch(prompt({ text: 'a', targetLang: 'ar-SA' }), /spoken dialect/);
});

test('bad input is refused', () => {
  assert.throws(() => buildRequest({ text: ' ', targetLang: 'fr' }), code('empty_text'));
  assert.throws(() => buildRequest({ text: 'a'.repeat(3001), targetLang: 'fr' }), code('text_too_long'));
  assert.throws(() => buildRequest({ text: 'a' }), code('bad_language'));
  assert.throws(() => buildRequest(undefined), code('bad_language'));
  assert.throws(() => buildRequest({ image: 'data:text/html;base64,AAAA', targetLang: 'fr' }), code('bad_image'));
  assert.throws(() => buildRequest({ image: 'data:image/jpeg;base64,' + 'A'.repeat(3_000_001), targetLang: 'fr' }), code('image_too_large'));
});

test('provider replies: empty and cut-off replies are not successes', () => {
  assert.deepEqual(parseResult(reply(' Bonjour '), false), { translation: 'Bonjour' });
  assert.equal(parseResult({}, false), null);
  assert.equal(parseResult(reply('Bonj', { finishReason: 'MAX_TOKENS' }), false), null);
  assert.deepEqual(parseResult(reply('{"sourceText":"Exit","translation":"Sortie"}'), true), { translation: 'Sortie', sourceText: 'Exit' });
  assert.throws(() => parseResult(reply('{"sourceText":"","translation":""}'), true), code('no_text_in_image'));
});

test('tts has no amazigh voice', () => {
  assert.equal(ttsLanguage('shi'), null);
  assert.equal(ttsLanguage('zh-CN'), 'zh-CN');
  assert.equal(ttsLanguage('fr-FR'), 'fr');
});

test('limiter blocks above the limit, then recovers', () => {
  const allow = createLimiter(2, 1000);
  assert.deepEqual([allow('a', 0), allow('a', 1), allow('a', 2), allow('b', 2), allow('a', 1500)], [true, true, false, true, true]);
});

test('client never accepts a reply without a translation', async () => {
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
  assert.equal((await readTranslation(json({ translation: 'ok' }))).translation, 'ok');
  await assert.rejects(readTranslation(json({ text: 'source' })));
  await assert.rejects(readTranslation(json({ error: 'busy' }, 503)), /busy/);
  await assert.rejects(readTranslation(new Response('<html>', { status: 502 })));
});

test('speech chunks stay under 200 characters and lose no words', () => {
  const text = 'Une phrase assez longue, avec des virgules. '.repeat(20).trim();
  const chunks = splitForSpeech(text);
  assert.ok(chunks.every((c) => c.length > 0 && c.length <= 200));
  assert.equal(chunks.join(' '), text);
  assert.equal(splitForSpeech('a'.repeat(450)).join(''), 'a'.repeat(450));
});

async function call(req) {
  const out = { headers: {} };
  const res = {
    setHeader: (k, v) => { out.headers[k] = v; },
    status(s) { out.status = s; return this; },
    json(b) { out.body = b; return this; },
    send(b) { out.body = b; return this; },
    end() { return this; },
  };
  await handler({ headers: {}, query: {}, ...req }, res);
  return out;
}

test('handler: falls back to the second model, and hides provider errors', async (t) => {
  process.env.GEMINI_API_KEY = 'test-value';
  t.mock.method(console, 'error', () => {});
  const urls = [];
  let answers = [new Response('{"error":{"message":"secret detail"}}', { status: 429 }), Response.json(reply('Salut'))];
  t.mock.method(globalThis, 'fetch', async (url) => { urls.push(url); return answers.shift(); });
  const body = { text: 'hi', sourceLang: 'en-GB', targetLang: 'fr-FR' };

  const ok = await call({ method: 'POST', body });
  assert.deepEqual([ok.status, ok.body], [200, { translation: 'Salut' }]);
  assert.equal(urls.length, 2);
  assert.ok(urls.every((u) => !u.includes('test-value')));

  answers = [new Response('{"error":{"message":"secret detail"}}', { status: 403 })];
  const bad = await call({ method: 'POST', body });
  assert.equal(bad.status, 503);
  assert.doesNotMatch(JSON.stringify(bad.body), /secret/);
  assert.equal((await call({ method: 'PUT' })).status, 405);
});

const speech = (extra) => ({ audio: 'data:audio/webm;codecs=opus;base64,AAAA', sourceLang: 'shi', targetLang: 'fr', ...extra });

test('recorded speech: amazigh only, known formats, limited size', () => {
  assert.equal(parseAudio(speech()).type, 'audio/webm');
  assert.equal(parseAudio(speech({ audio: 'data:audio/mp4;base64,AAAA' })).name, 'speech.m4a');
  assert.throws(() => parseAudio(speech({ sourceLang: 'fr' })), code('bad_language'));
  assert.throws(() => parseAudio(speech({ audio: 'data:text/html;base64,AAAA' })), code('bad_audio'));
  assert.throws(() => parseAudio(speech({ audio: 'data:audio/webm;base64,' + 'A'.repeat(3_000_001) })), code('audio_too_large'));
});

test('amazigh for the arabic voice is written in arabic letters', () => {
  assert.match(prompt({ text: 'a', targetLang: 'shi', script: 'arab' }), /Arabic letters/);
});

test('handler: amazigh speech is transcribed, then translated', async (t) => {
  process.env.GEMINI_API_KEY = 'gemini-value';
  delete process.env.ATLANTICA_API_KEY;
  t.mock.method(console, 'error', () => {});
  const calls = [];
  let answers = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => { calls.push({ url, init }); return answers.shift(); });

  const off = await call({ method: 'POST', body: speech() });
  assert.deepEqual([off.status, off.body.code, calls.length], [503, 'voice_not_configured', 0]);

  process.env.ATLANTICA_API_KEY = 'voice-value';
  t.after(() => { delete process.env.ATLANTICA_API_KEY; });
  const wrong = await call({ method: 'POST', body: speech({ targetLang: 'xx' }) });
  assert.deepEqual([wrong.status, calls.length], [400, 0]);

  answers = [Response.json({ text: ' azul fellawen ' }), Response.json(reply('Bonjour à vous'))];
  const ok = await call({ method: 'POST', body: speech() });
  assert.deepEqual([ok.status, ok.body], [200, { translation: 'Bonjour à vous', sourceText: 'azul fellawen' }]);
  assert.equal(calls[0].init.body.get('language'), 'shi');
  assert.equal(calls[0].init.body.get('file').size, 3);
  const sent = JSON.parse(calls[1].init.body);
  assert.equal(sent.contents[0].parts[0].text, 'azul fellawen');
  assert.match(sent.systemInstruction.parts[0].text, /recognition errors/);

  answers = [Response.json({ text: '' })];
  assert.equal((await call({ method: 'POST', body: speech() })).body.code, 'no_speech');
  answers = [new Response('secret detail', { status: 500 })];
  const down = await call({ method: 'POST', body: speech() });
  assert.equal(down.status, 503);
  assert.doesNotMatch(JSON.stringify(down.body), /secret/);
});
