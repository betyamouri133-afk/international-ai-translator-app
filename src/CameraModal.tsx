import { useEffect, useRef, useState } from 'react';

const MAX_SIDE = 1600;

function toJpeg(source: CanvasImageSource, width: number, height: number) {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

interface Props {
  onClose: () => void;
  onTranslate: (image: string, signal: AbortSignal) => Promise<void>;
}

export function CameraModal({ onClose, onTranslate }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const [photo, setPhoto] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => () => requestRef.current?.abort(), []);

  // The camera runs only while there is no photo on screen.
  useEffect(() => {
    if (photo) return;
    let stream: MediaStream | null = null;
    let cancelled = false;
    setReady(false);
    (async () => {
      try {
        if (!navigator.mediaDevices) throw new DOMException('', 'NotFoundError');
        const opened = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (cancelled) return opened.getTracks().forEach((t) => t.stop());
        stream = opened;
        if (videoRef.current) videoRef.current.srcObject = opened;
      } catch (e) {
        if (cancelled) return;
        setError(
          (e as Error).name === 'NotAllowedError'
            ? 'الكاميرا ممنوعة. عطي الإذن من المتصفح ولا اختار صورة.'
            : 'مالقيناش كاميرا خدامة. اختار صورة من الجهاز.',
        );
      }
    })();
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [photo]);

  const capture = () => {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    setError('');
    setPhoto(toJpeg(video, video.videoWidth, video.videoHeight));
  };

  const pickFile = async (file?: File) => {
    if (!file) return;
    try {
      const bitmap = await createImageBitmap(file);
      setError('');
      setPhoto(toJpeg(bitmap, bitmap.width, bitmap.height));
      bitmap.close();
    } catch {
      setError('ماقدرناش نحلو هاد الصورة');
    }
  };

  const submit = async () => {
    const controller = new AbortController();
    requestRef.current = controller;
    setBusy(true);
    setError('');
    try {
      await onTranslate(photo, controller.signal);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  const button = 'px-5 py-2.5 rounded-xl font-semibold disabled:opacity-50';
  return (
    <div role="dialog" aria-label="ترجمة صورة" className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-4 gap-4 overflow-y-auto">
      {photo ? (
        <img src={photo} alt="الصورة الملتقطة" className="max-w-full max-h-[65vh] rounded-2xl border border-slate-700" />
      ) : (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          onLoadedMetadata={() => setReady(true)}
          className="w-full max-w-md max-h-[65vh] rounded-2xl border border-slate-700"
        />
      )}
      {error && <p role="alert" className="text-sm text-amber-400 text-center">{error}</p>}
      <div className="flex flex-wrap justify-center gap-2 text-white">
        {photo ? (
          <>
            <button type="button" onClick={submit} disabled={busy} className={`${button} bg-emerald-600 hover:bg-emerald-500`}>
              {busy ? 'جاري الترجمة...' : 'ترجم الصورة'}
            </button>
            <button type="button" onClick={() => { setError(''); setPhoto(''); }} disabled={busy} className={`${button} bg-slate-700 hover:bg-slate-600`}>
              عاود الصورة
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={capture} disabled={!ready} className={`${button} bg-emerald-600 hover:bg-emerald-500`}>
              صور
            </button>
            <label className={`${button} bg-slate-700 hover:bg-slate-600 cursor-pointer focus-within:ring-2`}>
              اختار صورة
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => pickFile(e.target.files?.[0])} />
            </label>
          </>
        )}
        <button type="button" onClick={onClose} className={`${button} bg-rose-600 hover:bg-rose-500`}>
          إغلاق
        </button>
      </div>
    </div>
  );
}
