import React, { useEffect, useState } from 'react';
import { Archive, Loader2, RotateCcw, Trash2, X } from 'lucide-react';
import { collection, deleteDoc, doc, getDocs, limit, orderBy, query, updateDoc, where, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { GroupMessage } from '../../types/community';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const AUTO_PURGE_KEY = 'rf_archive_last_purge_v1';
const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export async function purgeExpiredArchivedMessages(force = false): Promise<number> {
  try {
    if (!force) {
      const last = Number(localStorage.getItem(AUTO_PURGE_KEY) || '0');
      if (Number.isFinite(last) && Date.now() - last < SIX_HOURS_MS) return 0;
    }
    const q = query(
      collection(db, 'groupMessages'),
      where('isHidden', '==', true),
      orderBy('createdAt', 'asc'),
      limit(40)
    );
    const snap = await getDocs(q);
    const now = Date.now();
    let deleted = 0;
    for (const d of snap.docs) {
      const data = d.data() as GroupMessage & { updatedAt?: { toMillis?: () => number } };
      const archivedAtMs =
        data.updatedAt?.toMillis?.() ||
        data.createdAt?.toMillis?.() ||
        now;
      if (now - archivedAtMs >= SEVEN_DAYS_MS) {
        try {
          await deleteDoc(doc(db, 'groupMessages', d.id));
          deleted += 1;
        } catch {
          // ignore individual failure
        }
      }
    }
    localStorage.setItem(AUTO_PURGE_KEY, String(Date.now()));
    return deleted;
  } catch {
    return 0;
  }
}

interface ArchivedMessagesModalProps {
  open: boolean;
  onClose: () => void;
  onRestored?: () => void;
}

export const ArchivedMessagesModal: React.FC<ArchivedMessagesModalProps> = ({
  open,
  onClose,
  onRestored,
}) => {
  const [items, setItems] = useState<Array<GroupMessage & { archivedAtMs: number; remainingDays: number }>>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [purgedCount, setPurgedCount] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setErrorMsg('');
    setPurgedCount(0);

    const load = async () => {
      try {
        const q = query(
          collection(db, 'groupMessages'),
          where('isHidden', '==', true),
          orderBy('createdAt', 'desc'),
          limit(60)
        );
        const snap = await getDocs(q);
        const now = Date.now();
        const kept: Array<GroupMessage & { archivedAtMs: number; remainingDays: number }> = [];
        const expiredIds: string[] = [];

        snap.docs.forEach((d) => {
          const data = d.data() as GroupMessage & { updatedAt?: { toMillis?: () => number } };
          const archivedAtMs =
            data.updatedAt?.toMillis?.() ||
            data.createdAt?.toMillis?.() ||
            now;
          const ageMs = now - archivedAtMs;
          if (ageMs >= SEVEN_DAYS_MS) {
            expiredIds.push(d.id);
          } else {
            const remainingDays = Math.max(1, Math.ceil((SEVEN_DAYS_MS - ageMs) / (24 * 60 * 60 * 1000)));
            kept.push({ ...data, id: d.id, archivedAtMs, remainingDays });
          }
        });

        // Auto-permanently delete messages archived for 7+ days (#35)
        let deleted = 0;
        for (const id of expiredIds) {
          try {
            await deleteDoc(doc(db, 'groupMessages', id));
            deleted += 1;
          } catch {
            // ignore individual delete error
          }
        }

        if (active) {
          setItems(kept);
          setPurgedCount(deleted);
        }
      } catch {
        if (active) setErrorMsg('تعذر تحميل الرسائل المؤرشفة — تحقق من الصلاحيات.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const handleRestore = async (id: string) => {
    setBusyId(id);
    setErrorMsg('');
    try {
      await updateDoc(doc(db, 'groupMessages', id), {
        isHidden: false,
        updatedAt: serverTimestamp(),
      });
      setItems((prev) => prev.filter((item) => item.id !== id));
      onRestored?.();
    } catch {
      setErrorMsg('تعذر استرجاع الرسالة.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteNow = async (id: string) => {
    setBusyId(id);
    setErrorMsg('');
    try {
      await deleteDoc(doc(db, 'groupMessages', id));
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch {
      setErrorMsg('تعذر الحذف النهائي للرسالة.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl bg-[#161420] border border-[#9730FF]/40 shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <Archive className="w-4 h-4 text-[#C9A8FF]" />
            <div>
              <h3 className="text-sm font-bold text-white">الأرشيف (للمشرفين والإدارة فقط)</h3>
              <p className="text-[11px] text-zinc-400">
                تُحذف الرسائل المؤرشفة نهائياً وتلقائياً بعد مرور 7 أيام
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-w-[34px] min-h-[34px] rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {purgedCount > 0 && (
            <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300">
              تم حذف {purgedCount} رسالة نهائياً لمرور أكثر من أسبوع على أرشفتها.
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 animate-spin text-[#9730FF]" />
              <span>جاري تحميل الأرشيف...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-xs text-zinc-400">
              لا توجد رسائل مؤرشفة حالياً.
            </div>
          ) : (
            items.map((msg) => (
              <div
                key={msg.id}
                className="rounded-xl bg-[#0D0C12] border border-white/10 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white">{msg.authorName}</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-[10px] font-semibold text-amber-300">
                      متبقي {msg.remainingDays} {msg.remainingDays === 1 ? 'يوم' : 'أيام'} للحذف النهائي
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === msg.id}
                      onClick={() => handleRestore(msg.id)}
                      className="min-h-[30px] px-2.5 rounded-lg bg-[#9730FF]/20 hover:bg-[#9730FF]/35 border border-[#9730FF]/40 text-[11px] font-semibold text-[#C9A8FF] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>استرجاع</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === msg.id}
                      onClick={() => handleDeleteNow(msg.id)}
                      className="min-h-[30px] px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/35 text-[11px] font-semibold text-rose-300 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>حذف الآن</span>
                    </button>
                  </div>
                </div>
                <p className="text-xs text-zinc-300 whitespace-pre-wrap break-words">
                  {msg.text || msg.linkTitle || (msg.mediaType === 'audio' ? '[بصمة صوتية]' : '[مرفق وسائط]')}
                </p>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
