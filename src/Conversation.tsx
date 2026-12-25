import { useEffect, useRef, useState } from 'react';
import { Mic, Square, Volume2, X } from 'lucide-react';
import { fetchSpeech, requestTranslation, splitForSpeech } from './lib/api';
import { listen, playBlob, record, type Listening } from './lib/audio';
import { LANGUAGES, getLang } from './languages';

type Side = 'amazigh' | 'other';
type Phase = 'idle' | 'starting' | 'listening' | 'translating' | 'speaking';
interface Turn {
  id: number;
  side: Side;
  heard: string;
  translation: string;
  to: string;
}

const AMAZIGH = LANGUAGES.filter((l) => l.experimental);
const OTHERS = LANGUAGES.filter((l) => !l.experimental);
// A few milliseconds of silence. Phones only allow sound later if some was started by the tap itself.
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';

export function Conversation({ onClose }: { onClose: () => void }) {
  const [amazigh, setAmazigh] = useState('shi');
  const [other, setOther] = useState('ar-MA');
  const [phase, setPhase] = useState<Phase>('idle');
  const [active, setActive] = useState<Side>('amazigh');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');

  const audioRef = useRef<HTMLAudioElement>(new Audio());
  const micRef = useRef<Listening | null>(null);
  // One controller per turn: whatever belongs to an older turn is dropped.
  const turnRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const reset = () => {
    turnRef.current?.abort();
    micRef.current?.cancel();
    micRef.current = null;
    const controller = new AbortController();
    turnRef.current = controller;
    setError('');
    return controller.signal;
  };

  useEffect(
    () => () => {
      turnRef.current?.abort();
      micRef.current?.cancel();
    },
    [],
  );

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [turns, phase]);

  const speak = async (text: string, to: string, signal: AbortSignal) => {
    setPhase('speaking');
    try {
      // No Amazigh voice exists here yet: an Arabic one reads the Arabic letters.
      for (const part of splitForSpeech(text)) {
        await playBlob(await fetchSpeech(part, getLang(to).tts || 'ar', signal), signal, audioRef.current);
      }
    } catch {
      if (!signal.aborted) setError('الصوت ما خدمش. كليكي على 🔊 حدا الترجمة.');
    }
    if (!signal.aborted) setPhase('idle');
  };

  const start = async (side: Side) => {
    const signal = reset();
    const from = getLang(side === 'amazigh' ? amazigh : other);
    const to = side === 'amazigh' ? other : amazigh;
    setActive(side);
    setPhase('starting');
    audioRef.current.src = SILENCE;
    audioRef.current.play().catch(() => {});

    const fail = (message: string) => {
      if (signal.aborted) return;
      setError(message);
      setPhase('idle');
    };
    const onDone = async (said: string) => {
      if (signal.aborted) return;
      setPhase('translating');
      try {
        const input = side === 'amazigh' ? { audio: said } : { text: said };
        const result = await requestTranslation(
          { ...input, sourceLang: from.code, targetLang: to, script: 'arab' },
          signal,
        );
        if (signal.aborted) return;
        const heard = side === 'amazigh' ? result.sourceText || '' : said;
        setTurns((prev) => [...prev.slice(-29), { id: Date.now(), side, heard, translation: result.translation, to }]);
        await speak(result.translation, to, signal);
      } catch (e) {
        fail((e as Error).message);
      }
    };

    try {
      const handlers = { onDone, onError: fail };
      const mic = side === 'amazigh' ? await record(handlers) : listen(from.speech!, from.name, handlers);
      if (signal.aborted) return mic.cancel();
      micRef.current = mic;
      setPhase('listening');
    } catch (e) {
      fail((e as Error).message);
    }
  };

  const press = (side: Side) => {
    if (phase === 'listening' && side === active) micRef.current?.stop();
    else start(side);
  };

  const changeLanguage = (apply: () => void) => {
    reset();
    setPhase('idle');
    apply();
  };

  const status = {
    idle: 'كليكي على الميكرو ديالك وهضر',
    starting: 'كنوجدو الميكرو...',
    listening: 'كنسمعو... كليكي مرة أخرى ملي تسالي',
    translating: 'كنترجمو...',
    speaking: 'كننطقو الترجمة...',
  }[phase];

  const panel = (side: Side) => {
    const code = side === 'amazigh' ? amazigh : other;
    const on = phase === 'listening' && active === side;
    return (
      <div className="flex-1 min-w-0 flex flex-col items-center gap-3">
        <select
          value={code}
          onChange={(e) => changeLanguage(() => (side === 'amazigh' ? setAmazigh : setOther)(e.target.value))}
          aria-label={side === 'amazigh' ? 'الأمازيغية' : 'اللغة الأخرى'}
          className="w-full min-w-0 bg-slate-800 text-white text-sm rounded-xl px-3 py-2.5"
        >
          {(side === 'amazigh' ? AMAZIGH : OTHERS).map((l) => (
            <option key={l.code} value={l.code}>
              {l.flag} {l.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => press(side)}
          disabled={phase === 'starting' || phase === 'translating'}
          aria-label={`${on ? 'سالي' : 'هضر'} ${getLang(code).name}`}
          className={`w-20 h-20 rounded-full flex items-center justify-center disabled:opacity-40 ${
            on ? 'bg-rose-600 animate-pulse' : side === 'amazigh' ? 'bg-emerald-600' : 'bg-sky-600'
          }`}
        >
          {on ? <Square className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
        </button>
      </div>
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="محادثة بالصوت" className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col">
      <header className="h-14 shrink-0 px-4 border-b border-slate-800 flex items-center justify-between">
        <span className="font-bold">محادثة بالصوت</span>
        <button type="button" onClick={onClose} aria-label="سد" className="p-2 rounded-xl bg-slate-900 border border-slate-800">
          <X className="w-5 h-5" />
        </button>
      </header>

      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto w-full max-w-2xl mx-auto p-4 space-y-3">
        <p className="text-sm text-amber-400">
          تجريبي: الترجمة تقدر تغلط، والنطق بالأمازيغية تقريبي بصوت عربي. ما تعتمدش عليه فالطبيب ولا القانون ولا الفلوس.
        </p>
        <p className="text-sm text-slate-400">
          الصوت الأمازيغي كيتصيفط لخدمة Atlantica باش يتفهم، واللغات الأخرى كيفهمها المتصفح.
        </p>
        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`rounded-2xl border p-3 space-y-1 ${
              turn.side === 'amazigh' ? 'border-emerald-800 bg-emerald-950/40' : 'border-sky-800 bg-sky-950/40'
            }`}
          >
            <p dir="auto" className="text-sm text-slate-400">{turn.heard}</p>
            <div className="flex items-start justify-between gap-2">
              <p dir="auto" className="flex-1 min-w-0 text-lg break-words">{turn.translation}</p>
              <button
                type="button"
                onClick={() => speak(turn.translation, turn.to, reset())}
                aria-label="عاود سمع"
                className="p-2.5 rounded-xl bg-slate-800 text-sky-400"
              >
                <Volume2 className="w-5 h-5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <footer className="shrink-0 border-t border-slate-800 w-full max-w-2xl mx-auto p-4 space-y-3">
        <p role="status" className={`text-center text-sm ${error ? 'text-rose-400' : 'text-slate-300'}`}>
          {error || status}
        </p>
        <div className="flex gap-4">
          {panel('amazigh')}
          {panel('other')}
        </div>
      </footer>
    </div>
  );
}
