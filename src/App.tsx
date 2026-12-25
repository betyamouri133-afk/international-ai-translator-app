import { useState, useEffect, useRef } from 'react';
import {
  Volume2,
  Mic,
  MicOff,
  Copy,
  Check,
  Trash2,
  Camera,
  X,
  ArrowLeftRight,
  Menu,
  Sparkles,
  History,
  Settings,
  Globe
} from 'lucide-react';
import { CameraModal } from './CameraModal';
import { PUBLIC_HOST, fetchSpeech, requestTranslation, splitForSpeech } from './lib/api';
import { LANGUAGES, getLang } from './languages';

interface HistoryItem {
  id: string;
  sourceText: string;
  translatedText: string;
  sourceLang: string;
  targetLang: string;
  timestamp: number;
}

export function App() {
  const [sourceLang, setSourceLang] = useState('ar-MA');
  const [targetLang, setTargetLang] = useState('fr');
  const [inputText, setInputText] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  const [script, setScript] = useState<'tfng' | 'latn'>('tfng');

  const requestRef = useRef<AbortController | null>(null);
  const speechRef = useRef<AbortController | null>(null);
  // What the shown translation belongs to, so it is not requested a second time.
  const shownRef = useRef('');
  const recognitionRef = useRef<any>(null);

  const keyOf = (text: string, from: string, to: string) => [from, to, script, text.trim()].join('|');

  const showResult = (sourceText: string, result: string, from: string, to: string) => {
    shownRef.current = keyOf(sourceText, from, to);
    setTranslatedText(result);
    setHistory((prev) => [
      { id: crypto.randomUUID(), sourceText, translatedText: result, sourceLang: from, targetLang: to, timestamp: Date.now() },
      ...prev.filter((h) => h.sourceText !== sourceText || h.sourceLang !== from || h.targetLang !== to).slice(0, 29),
    ]);
  };

  const cancelTranslation = () => {
    requestRef.current?.abort();
    requestRef.current = null;
    setIsLoading(false);
  };

  const translateText = async (text: string) => {
    const clean = text.trim();
    cancelTranslation();
    shownRef.current = '';
    setStatusMsg('');
    if (!clean) {
      setTranslatedText('');
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setIsLoading(true);
    try {
      const { translation } = await requestTranslation(
        { text: clean, sourceLang, targetLang, script },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      showResult(clean, translation, sourceLang, targetLang);
    } catch (e) {
      if (controller.signal.aborted) return;
      setTranslatedText('');
      setStatusMsg((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setIsLoading(false);
    }
  };

  const translateImage = async (image: string, signal: AbortSignal) => {
    cancelTranslation();
    const { translation, sourceText } = await requestTranslation(
      { image, sourceLang: 'auto', targetLang, script },
      signal,
    );
    if (signal.aborted) return;
    const original = sourceText || '';
    setInputText(original);
    showResult(original, translation, sourceLang, targetLang);
    setStatusMsg('');
    setCameraOpen(false);
  };

  useEffect(() => {
    // Whatever is on its way answers an older text or language.
    cancelTranslation();
    if (keyOf(inputText, sourceLang, targetLang) === shownRef.current) return;
    const timer = setTimeout(() => translateText(inputText), 450);
    return () => clearTimeout(timer);
  }, [inputText, sourceLang, targetLang, script]);

  useEffect(
    () => () => {
      requestRef.current?.abort();
      speechRef.current?.abort();
      recognitionRef.current?.abort();
    },
    [],
  );

  const playBlob = (blob: Blob, signal: AbortSignal) =>
    new Promise<void>((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      const finish = (done: () => void) => {
        URL.revokeObjectURL(url);
        done();
      };
      audio.onended = () => finish(resolve);
      audio.onerror = () => finish(() => reject(new Error('audio')));
      signal.addEventListener('abort', () => {
        audio.pause();
        finish(() => reject(new Error('stopped')));
      });
      audio.play().catch((e) => finish(() => reject(e)));
    });

  const speakText = async (text: string, langCode: string) => {
    const clean = text.trim();
    speechRef.current?.abort();
    window.speechSynthesis?.cancel();
    if (!clean) return;

    const lang = getLang(langCode);
    if (!lang.tts) {
      setStatusMsg(`النطق غير متوفر لـ ${lang.name}`);
      return;
    }
    const controller = new AbortController();
    speechRef.current = controller;
    setStatusMsg('');
    let rest = splitForSpeech(clean);
    try {
      while (rest.length) {
        await playBlob(await fetchSpeech(rest[0], lang.tts, controller.signal), controller.signal);
        rest = rest.slice(1);
      }
      return;
    } catch {
      if (controller.signal.aborted) return;
    }

    // Device voice, only when it really has one for this language.
    const voice = window.speechSynthesis
      ?.getVoices()
      .find((v) => v.lang.toLowerCase().split(/[-_]/)[0] === lang.speech?.toLowerCase().split('-')[0]);
    if (!voice) {
      setStatusMsg('تعذر تشغيل الصوت لهذه اللغة');
      return;
    }
    const utterance = new SpeechSynthesisUtterance(rest.join(' '));
    utterance.voice = voice;
    utterance.lang = voice.lang;
    window.speechSynthesis.speak(utterance);
  };

  const toggleMic = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setStatusMsg('الميكروفون غير مدعوم في هذا المتصفح');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const lang = getLang(sourceLang);
    if (!lang.speech) {
      setStatusMsg(`التعرف على الصوت غير متوفر لـ ${lang.name}`);
      return;
    }

    setStatusMsg('');
    const recognition = new SpeechRecognition();
    recognition.lang = lang.speech;
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onresult = (event: any) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setInputText(transcript);
    };

    recognition.onerror = (event: any) => {
      setIsListening(false);
      if (event.error === 'aborted') return;
      const messages: Record<string, string> = {
        'not-allowed': 'الميكروفون ممنوع. عطي الإذن من المتصفح.',
        'no-speech': 'ماسمعنا والو، عاود هضر',
        'audio-capture': 'مالقيناش ميكروفون',
        network: 'التعرف على الصوت محتاج الإنترنت',
        'language-not-supported': `المتصفح ماكيعرفش ${lang.name} بالصوت`,
      };
      setStatusMsg(messages[event.error] || 'خطأ في التقاط الصوت');
    };

    recognition.onend = () => {
      setIsListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  };

  const swapLanguages = () => {
    setSourceLang(targetLang);
    setTargetLang(sourceLang);
    setInputText(translatedText);
    setTranslatedText(inputText);
  };

  const copyResult = async () => {
    if (!translatedText) return;
    try {
      await navigator.clipboard.writeText(translatedText);
    } catch {
      setStatusMsg('تعذر النسخ');
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const srcObj = getLang(sourceLang);
  const tgtObj = getLang(targetLang);

  return (
    <div className="min-h-screen bg-slate-950 text-white flex relative">
      {sidebarOpen && (
        <aside className="fixed inset-y-0 left-0 z-40 w-72 bg-slate-900 border-r border-slate-800 p-4 flex flex-col justify-between">
          <div className="space-y-4 overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 font-bold text-emerald-400">
                <Globe className="w-5 h-5" />
                <span>المترجم الذكي</span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-slate-400">
                <History className="w-4 h-4" />
                <span>السجل الأخير</span>
              </div>

              {history.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  لا توجد ترجمات محفوظة بعد
                </p>
              ) : (
                history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      cancelTranslation();
                      shownRef.current = keyOf(item.sourceText, item.sourceLang, item.targetLang);
                      setSourceLang(item.sourceLang);
                      setTargetLang(item.targetLang);
                      setInputText(item.sourceText);
                      setTranslatedText(item.translatedText);
                      setSidebarOpen(false);
                    }}
                    className="w-full text-right p-2.5 rounded-xl bg-slate-800/70 hover:bg-slate-800 transition space-y-1"
                  >
                    <div className="text-xs text-slate-400 truncate">
                      {item.sourceText}
                    </div>
                    <div className="text-sm text-emerald-300 font-medium truncate">
                      {item.translatedText}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <Settings className="w-4 h-4 text-emerald-400" />
              {LANGUAGES.length} لغة ولهجة
            </span>
            <span className="truncate">{PUBLIC_HOST}</span>
          </div>
        </aside>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-4 border-b border-slate-800/80 flex items-center justify-between bg-slate-950/90 backdrop-blur">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800"
              aria-label="القائمة"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="font-bold text-sm sm:text-base flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              مترجم اللغات واللهجات
            </span>
          </div>

          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-emerald-400"
            aria-label="الكاميرا"
          >
            <Camera className="w-5 h-5" />
          </button>
        </header>

        <main className="flex-1 min-w-0 w-full max-w-2xl mx-auto p-4 space-y-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 bg-slate-900 p-2 rounded-2xl border border-slate-800">
            <select
              value={sourceLang}
              onChange={(e) => setSourceLang(e.target.value)}
              className="w-full min-w-0 bg-slate-800 text-white text-sm rounded-xl px-3 py-2.5 focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.flag} {lang.name}{lang.experimental ? ' (تجريبي)' : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={swapLanguages}
              className="p-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400"
              aria-label="تبديل اللغات"
            >
              <ArrowLeftRight className="w-4 h-4" />
            </button>

            <select
              value={targetLang}
              onChange={(e) => setTargetLang(e.target.value)}
              className="w-full min-w-0 bg-slate-800 text-white text-sm rounded-xl px-3 py-2.5 focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.flag} {lang.name}{lang.experimental ? ' (تجريبي)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-slate-900 rounded-2xl border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {srcObj.flag} {srcObj.name}
              </span>
              {inputText && (
                <button
                  type="button"
                  onClick={() => {
                    shownRef.current = '';
                    setInputText('');
                    setTranslatedText('');
                  }}
                  className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  مسح
                </button>
              )}
            </div>

            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="اكتب أو تحدث للترجمة الفورية..."
              rows={4}
              maxLength={3000}
              dir={inputText ? 'auto' : 'rtl'}
              className="w-full bg-transparent text-base text-white placeholder-slate-500 resize-none focus:outline-none"
            />

            <div className="flex items-center justify-between pt-2 border-t border-slate-800/70">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMic}
                  className={`p-2.5 rounded-xl border transition ${
                    isListening
                      ? 'bg-rose-600 border-rose-500 text-white animate-pulse'
                      : 'bg-slate-800 border-slate-700 text-emerald-400 hover:bg-slate-700'
                  }`}
                  aria-label="الميكروفون"
                >
                  {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                <button
                  type="button"
                  onClick={() => speakText(inputText, sourceLang)}
                  className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-400"
                  aria-label="نطق النص الأصلي"
                >
                  <Volume2 className="w-5 h-5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => translateText(inputText)}
                disabled={isLoading}
                className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-semibold text-sm transition"
              >
                {isLoading ? 'جاري الترجمة...' : 'ترجمة'}
              </button>
            </div>
          </div>

          <div className="bg-slate-900 rounded-2xl border border-slate-800 p-4 space-y-3 min-h-40 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs text-emerald-400 font-medium">
                <span>
                  {tgtObj.flag} {tgtObj.name}
                </span>
                {tgtObj.experimental && (
                  <select
                    value={script}
                    onChange={(e) => setScript(e.target.value as 'tfng' | 'latn')}
                    aria-label="حروف الكتابة"
                    className="bg-slate-800 text-white rounded-lg px-2 py-1"
                  >
                    <option value="tfng">تيفيناغ</option>
                    <option value="latn">حروف لاتينية</option>
                  </select>
                )}
              </div>
              {tgtObj.experimental && (
                <p className="text-xs text-amber-400">ترجمة تجريبية، مازال ما راجعوها ناس كيهضرو بيها.</p>
              )}

              <div dir="auto" className="text-base text-slate-100 whitespace-pre-wrap leading-relaxed">
                {isLoading
                  ? 'جاري معالجة الترجمة...'
                  : translatedText || 'الترجمة غادي تظهر هنا...'}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-800/70">
              <button
                type="button"
                onClick={() => speakText(translatedText, targetLang)}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-400"
                aria-label="نطق الترجمة"
              >
                <Volume2 className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={copyResult}
                className="p-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-400"
                aria-label="نسخ الترجمة"
              >
                {copied ? <Check className="w-5 h-5" /> : <Copy className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {statusMsg && (
            <div role="status" className="text-center text-xs text-amber-400 bg-amber-950/40 border border-amber-800/50 rounded-xl py-2 px-3">
              {statusMsg}
            </div>
          )}
        </main>
      </div>

      {cameraOpen && <CameraModal onClose={() => setCameraOpen(false)} onTranslate={translateImage} />}
    </div>
  );
}

export default App;
