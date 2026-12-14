import { Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../i18n';
import { Button } from '../../../components/ui';

/** 複製到剪貼簿；Clipboard API 不能用（非安全來源等）時退回選取複製 */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 改用下面的退路
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

/**
 * 班次唯一碼（訂單號＠建立時刻）：顯示完整值（太長時視覺截斷，滑過可看全文），
 * 複製的一定是完整值；貼到「運行管理紀錄」可找到同一次執行。
 */
export function RunCodeRow({ code }: { code: string }) {
  const { t } = useTranslation();
  const [toast, setToast] = useState<{ ok: boolean; id: number } | null>(null);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const onCopy = async () => {
    const ok = await copyText(code);
    setToast({ ok, id: Date.now() });
  };
  const toastMessage = toast ? (toast.ok ? t('shiftRecordsExt.runCode.copied') : t('shiftRecordsExt.runCode.copyFailed')) : '';
  return (
    <div className="inline-flex min-w-0 items-center gap-2 text-body-s text-text-tertiary">
      <span className="shrink-0">{t('shiftRecordsExt.runCode.label')}</span>
      <span aria-hidden className="h-3.5 w-px shrink-0 bg-border-quaternary" />
      <span className="max-w-[300px] truncate font-mono text-text-primary select-all" title={code}>
        {code}
      </span>
      <Button hierarchy="subordinate" variant="outlined" className="shrink-0" onPress={() => void onCopy()} aria-label={t('shiftRecordsExt.runCode.copyAria', { code })} leadingIcon={<Copy />}>{t('shiftRecordsExt.runCode.copy')}</Button>
      <div aria-live="polite" role="status" className="sr-only">
        {toastMessage}
      </div>
      {toast ? (
        <div
          key={toast.id}
          className={`fixed bottom-8 left-1/2 z-[60] -translate-x-1/2 rounded-lg px-4 py-2 text-body-s shadow-xl ${
            toast.ok ? 'bg-status-success-emphasis text-text-primary' : 'bg-status-error text-text-primary'
          }`}
        >
          {toastMessage}
        </div>
      ) : null}
    </div>
  );
}
