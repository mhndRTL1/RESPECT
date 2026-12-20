import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, FileText, Loader2, Pause, Play, RotateCcw, Volume2 } from 'lucide-react';
import { auth } from '../../lib/firebase';
import { useAuth } from '../../context/AuthContext';

interface VoiceNotePlayerProps {
  src: string;
  durationSec?: number;
  compact?: boolean;
}

const WAVE_BARS = [35, 65, 90, 50, 80, 100, 60, 75, 45, 85, 55, 70, 48, 82];

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const clean = Math.max(0, Math.round(sec));
  const m = Math.floor(clean / 60);
  const s = clean % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const VoiceNotePlayer: React.FC<VoiceNotePlayerProps> = ({
  src,
  durationSec = 0,
  compact = false,
}) => {
  const { dataSaver } = useAuth();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(durationSec);
  const [playbackRate, setPlaybackRate] = useState<1 | 1.5 | 2>(1);
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [transcriptErr, setTranscriptErr] = useState('');
  const [copiedTranscript, setCopiedTranscript] = useState(false);

  useEffect(() => {
    setTotalDuration(durationSec);
  }, [durationSec]);

  useEffect(() => {
    setErrorMsg('');
    setPlaying(false);
    setLoading(false);
    setCurrentTime(0);
    setTranscript('');
    setTranscriptErr('');
  }, [src]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onTime = () => setCurrentTime(el.currentTime || 0);
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setTotalDuration(el.duration);
      }
    };
    const onWaiting = () => setLoading(true);
    const onCanPlay = () => setLoading(false);
    const onPlaying = () => {
      setLoading(false);
      setErrorMsg('');
      setPlaying(true);
    };
    const onPause = () => {
      setPlaying(false);
      setLoading(false);
    };
    const onEnd = () => {
      setPlaying(false);
      setLoading(false);
      setCurrentTime(0);
    };
    const onError = () => {
      setPlaying(false);
      setLoading(false);
      setErrorMsg('تعذر تشغيل البصمة');
    };

    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('durationchange', onMeta);
    el.addEventListener('waiting', onWaiting);
    el.addEventListener('canplay', onCanPlay);
    el.addEventListener('playing', onPlaying);
    el.addEventListener('pause', onPause);
    el.addEventListener('ended', onEnd);
    el.addEventListener('error', onError);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('durationchange', onMeta);
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('canplay', onCanPlay);
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('ended', onEnd);
      el.removeEventListener('error', onError);
    };
  }, [src]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;

    if (playing) {
      el.pause();
      return;
    }

    // Always invoke load()/play() synchronously within the user gesture
    // so iOS Safari and Android Chrome unlock audio playback immediately.
    if (errorMsg) {
      setErrorMsg('');
      el.load();
    }
    el.playbackRate = playbackRate;
    setLoading(true);
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch((err) => {
        setPlaying(false);
        setLoading(false);
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError') {
          setErrorMsg('اضغط مجدداً لتفعيل الصوت');
        } else {
          setErrorMsg('تعذر تشغيل البصمة');
        }
      });
    }
  };

  const handleSeek = (ratio: number) => {
    const el = audioRef.current;
    const dur = Number.isFinite(el?.duration) && (el?.duration ?? 0) > 0 ? (el!.duration) : totalDuration;
    if (!el || dur <= 0) return;
    const target = Math.max(0, Math.min(dur, ratio * dur));
    el.currentTime = target;
    setCurrentTime(target);
  };

  const cycleSpeed = () => {
    const next: 1 | 1.5 | 2 = playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1;
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const pct = totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0;
  const canTranscribe = !compact && src.startsWith('/api/media/');

  const handleTranscribe = async () => {
    if (transcribing || !canTranscribe) return;
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setTranscriptErr('سجّل الدخول أولاً لتحويل البصمة لنص');
      return;
    }
    setTranscribing(true);
    setTranscriptErr('');
    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/ai/transcribe-voice', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ mediaUrl: src }),
      });
      const data = (await res.json().catch(() => ({}))) as { transcript?: string; error?: string };
      if (!res.ok || !data.transcript) {
        setTranscriptErr(data.error || 'تعذر تحويل البصمة لنص حالياً');
        return;
      }
      setTranscript(data.transcript);
    } catch {
      setTranscriptErr('تعذر الاتصال بخدمة تحويل الصوت');
    } finally {
      setTranscribing(false);
    }
  };

  const handleCopyTranscript = async () => {
    if (!transcript) return;
    try {
      await navigator.clipboard.writeText(transcript);
      setCopiedTranscript(true);
      window.setTimeout(() => setCopiedTranscript(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className={compact ? 'inline-block' : 'space-y-1.5 w-full max-w-xs'}>
    <div
      className={`inline-flex items-center gap-2.5 rounded-2xl border ${
        errorMsg
          ? 'border-red-500/45 bg-red-950/35'
          : 'border-[#9730FF]/35 bg-[#120F1E]/95'
      } ${compact ? 'px-2.5 py-1.5' : 'px-3 py-2 w-full'}`}
    >
      <audio
        ref={audioRef}
        src={src}
        preload={dataSaver ? 'none' : 'metadata'}
        playsInline
      />

      <button
        type="button"
        onClick={togglePlay}
        aria-label={errorMsg ? 'إعادة محاولة تشغيل البصمة' : playing ? 'إيقاف المقطع الصوتي' : 'تشغيل المقطع الصوتي'}
        className={`w-9 h-9 rounded-full text-white flex items-center justify-center shrink-0 transition cursor-pointer ${
          errorMsg ? 'bg-red-600 hover:bg-red-500' : 'bg-[#9730FF] hover:bg-[#8218F5]'
        }`}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : errorMsg ? (
          <RotateCcw className="w-3.5 h-3.5" />
        ) : playing ? (
          <Pause className="w-3.5 h-3.5" />
        ) : (
          <Play className="w-3.5 h-3.5 ms-0.5" />
        )}
      </button>

      <div className="flex-1 min-w-[110px]">
        <div
          className="relative flex items-center gap-0.5 h-5 mb-1 cursor-pointer select-none"
          role="slider"
          aria-label="تقديم أو إرجاع البصمة الصوتية"
          aria-valuemin={0}
          aria-valuemax={Math.round(totalDuration || 100)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const isRtl = getComputedStyle(e.currentTarget).direction === 'rtl';
            const raw = isRtl
              ? (rect.right - e.clientX) / rect.width
              : (e.clientX - rect.left) / rect.width;
            handleSeek(raw);
          }}
        >
          {WAVE_BARS.map((bar, i) => {
            const filled = (i / WAVE_BARS.length) * 100 < pct;
            return (
              <span
                key={i}
                style={{ height: `${Math.max(24, bar)}%` }}
                className={`flex-1 rounded-full transition-colors ${
                  errorMsg ? 'bg-red-400/30' : filled ? 'bg-[#C084FC]' : 'bg-white/20'
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
          <span className={`inline-flex items-center gap-1 truncate ${errorMsg ? 'text-red-300' : ''}`}>
            <Volume2 className={`w-3 h-3 shrink-0 ${errorMsg ? 'text-red-400' : 'text-[#C084FC]'}`} />
            {errorMsg ? errorMsg : 'بصمة صوتية'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {!errorMsg && !compact && (
              <button
                type="button"
                onClick={cycleSpeed}
                className="px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/15 text-[9px] font-mono text-zinc-200 cursor-pointer"
                title="سرعة التشغيل"
              >
                {playbackRate}x
              </button>
            )}
            <span className="font-mono tabular-nums">
              {playing || currentTime > 0 ? formatSeconds(currentTime) : formatSeconds(totalDuration)}
            </span>
          </div>
        </div>
      </div>
    </div>

    {canTranscribe && !transcript && (
      <div className="flex items-center gap-2 px-1">
        <button
          type="button"
          onClick={handleTranscribe}
          disabled={transcribing}
          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#C9A8FF] hover:text-white transition-colors cursor-pointer disabled:opacity-50"
        >
          {transcribing ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <FileText className="w-3 h-3" />
          )}
          <span>{transcribing ? 'جاري التحويل...' : 'تحويل لنص'}</span>
        </button>
        {transcriptErr && <span className="text-[10px] text-rose-300 truncate">{transcriptErr}</span>}
      </div>
    )}

    {transcript && (
      <div className="rounded-xl bg-[#0C0A14] border border-[#9730FF]/30 px-2.5 py-2 text-[11px] text-zinc-200 leading-relaxed space-y-1">
        <div className="flex items-center justify-between gap-2 text-[10px] text-[#C9A8FF] font-semibold">
          <span>نص البصمة</span>
          <button
            type="button"
            onClick={handleCopyTranscript}
            className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
          >
            {copiedTranscript ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copiedTranscript ? 'تم النسخ' : 'نسخ'}</span>
          </button>
        </div>
        <p className="whitespace-pre-wrap break-words">{transcript}</p>
      </div>
    )}
    </div>
  );
};
