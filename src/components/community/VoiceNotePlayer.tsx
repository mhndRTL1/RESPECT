import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface VoiceNotePlayerProps {
  src: string;
  durationSec?: number;
  compact?: boolean;
}

function formatSeconds(sec: number): string {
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
  const [activated, setActivated] = useState(!dataSaver);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalDuration, setTotalDuration] = useState(durationSec);

  useEffect(() => {
    setTotalDuration(durationSec);
  }, [durationSec]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    const onTime = () => setCurrentTime(el.currentTime || 0);
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setTotalDuration(el.duration);
      }
    };
    const onEnd = () => {
      setPlaying(false);
      setCurrentTime(0);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('ended', onEnd);
    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('ended', onEnd);
    };
  }, [activated]);

  const togglePlay = () => {
    if (!activated) {
      setActivated(true);
      setTimeout(() => {
        if (audioRef.current) {
          audioRef.current.play().then(() => setPlaying(true)).catch(() => {});
        }
      }, 40);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
    } else {
      el.play().then(() => setPlaying(true)).catch(() => {});
    }
  };

  const pct = totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0;

  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-2xl border border-[#9730FF]/35 bg-[#120F1E]/95 ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2 w-full max-w-xs'
      }`}
    >
      {activated && <audio ref={audioRef} src={src} preload="metadata" />}
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'إيقاف المقطع الصوتي' : 'تشغيل المقطع الصوتي'}
        className="w-8 h-8 rounded-full bg-[#9730FF] hover:bg-[#8218F5] text-white flex items-center justify-center shrink-0 transition"
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ms-0.5" />}
      </button>

      <div className="flex-1 min-w-[96px]">
        <div className="flex items-center gap-1 h-4 mb-1">
          {[35, 65, 90, 50, 80, 100, 60, 75, 45, 85, 55, 70].map((bar, i) => {
            const filled = (i / 12) * 100 <= pct;
            return (
              <span
                key={i}
                style={{ height: `${Math.max(25, bar)}%` }}
                className={`flex-1 rounded-full transition-colors ${
                  filled ? 'bg-[#C084FC]' : 'bg-white/20'
                }`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] text-zinc-400">
          <span className="inline-flex items-center gap-1">
            <Volume2 className="w-3 h-3 text-[#C084FC]" />
            {dataSaver && !activated ? 'اضغط للتحميل' : 'بصمة صوتية'}
          </span>
          <span className="font-mono">
            {playing ? formatSeconds(currentTime) : formatSeconds(totalDuration)}
          </span>
        </div>
      </div>
    </div>
  );
};
