import { useEffect, useEffectEvent, useRef } from 'react';

const TYPING_PAUSE_MS = 400;

// 注音、拼音還在組字時的半成品不能拿去查；組字狀態只有 document 事件看得到
let composing = false;
if (typeof document !== 'undefined') {
  document.addEventListener('compositionstart', () => { composing = true; });
  document.addEventListener('compositionend', () => { composing = false; });
}

/**
 * 篩選列沒有搜尋鈕：條件一變就套用。
 * typed（文字、日期時間）停手 0.4 秒才套用；picked（下拉、重置次數）一變就連同 typed 一起馬上套用。
 */
export function useAutoApply(apply: () => void, typed: string, picked = '') {
  const applied = useRef({ typed, picked });
  const run = useEffectEvent(apply);
  useEffect(() => {
    const last = applied.current;
    if (last.typed === typed && last.picked === picked) return undefined;
    const fire = () => {
      applied.current = { typed, picked };
      run();
    };
    const timer = window.setTimeout(() => {
      if (composing) document.addEventListener('compositionend', fire, { once: true });
      else fire();
    }, last.picked === picked ? TYPING_PAUSE_MS : 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('compositionend', fire);
    };
  }, [typed, picked]);
}
