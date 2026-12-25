const MIC_ERRORS: Record<string, string> = {
  'not-allowed': 'الميكروفون ممنوع. عطي الإذن من المتصفح.',
  NotAllowedError: 'الميكروفون ممنوع. عطي الإذن من المتصفح.',
  'no-speech': 'ماسمعنا والو، عاود هضر',
  'audio-capture': 'مالقيناش ميكروفون',
  NotFoundError: 'مالقيناش ميكروفون',
  network: 'التعرف على الصوت محتاج الإنترنت',
};

export const micError = (code: string, language: string) =>
  code === 'language-not-supported'
    ? `المتصفح ماكيعرفش ${language} بالصوت`
    : MIC_ERRORS[code] || 'خطأ في التقاط الصوت';

export function playBlob(blob: Blob, signal: AbortSignal, audio = new Audio()): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const stop = () => {
      audio.pause();
      finish(() => reject(new Error('stopped')));
    };
    const finish = (done: () => void) => {
      signal.removeEventListener('abort', stop);
      URL.revokeObjectURL(url);
      done();
    };
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop);
    audio.onended = () => finish(resolve);
    audio.onerror = () => finish(() => reject(new Error('audio')));
    audio.src = url;
    audio.play().catch((e) => finish(() => reject(e)));
  });
}

export interface Listening {
  stop: () => void; // finish the sentence and use it
  cancel: () => void; // throw it away
}

interface Handlers<T> {
  onDone: (result: T) => void;
  onError: (message: string) => void;
}

// Languages the browser recognises by itself.
export function listen(speech: string, language: string, { onDone, onError }: Handlers<string>): Listening {
  const Recognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!Recognition) throw new Error('هاد المتصفح ماكيفهمش الصوت. جرب Chrome.');
  const recognition = new Recognition();
  let text = '';
  let over = false;
  recognition.lang = speech;
  recognition.onresult = (event: any) => {
    text = Array.from(event.results as ArrayLike<any>, (r) => r[0].transcript).join(' ').trim();
  };
  recognition.onerror = (event: any) => {
    if (over) return;
    over = true;
    onError(micError(event.error, language));
  };
  recognition.onend = () => {
    if (over) return;
    over = true;
    if (text) onDone(text);
    else onError(micError('no-speech', language));
  };
  recognition.start();
  return {
    stop: () => recognition.stop(),
    cancel: () => {
      over = true;
      recognition.abort();
    },
  };
}

const MAX_RECORDING_MS = 30_000;

// Languages the server has to recognise: hands back the recording as a data URL.
export async function record({ onDone, onError }: Handlers<string>): Promise<Listening> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error('هاد المتصفح ماكيسجلش الصوت');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    throw new Error(micError((e as Error).name, ''));
  }
  const release = () => stream.getTracks().forEach((track) => track.stop());
  let recorder: MediaRecorder;
  try {
    const mimeType = ['audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
  } catch {
    release();
    throw new Error('هاد المتصفح ماكيسجلش الصوت');
  }
  const parts: Blob[] = [];
  let cancelled = false;
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop();
  };
  const timer = setTimeout(stop, MAX_RECORDING_MS);
  recorder.ondataavailable = (e) => parts.push(e.data);
  recorder.onstop = () => {
    clearTimeout(timer);
    release();
    if (cancelled) return;
    const blob = new Blob(parts, { type: recorder.mimeType });
    if (!blob.size) return onError(micError('no-speech', ''));
    const reader = new FileReader();
    reader.onload = () => {
      // Safari and Chrome put spaces in the codec list; the server expects none.
      if (!cancelled) onDone((reader.result as string).replace(/ /g, ''));
    };
    reader.onerror = () => onError(micError('', ''));
    reader.readAsDataURL(blob);
  };
  recorder.start();
  return {
    stop,
    cancel: () => {
      cancelled = true;
      stop();
    },
  };
}
