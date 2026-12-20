import { Badge, Button } from '@ui';
import { Check, Copy, Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CheckItem, InstalledCredentials } from '../../core/online-check';
import { downloadDeliveryPackage } from '../api/client';
import { serverText } from '../i18n/serverText';

/** 檢查中、等待中的項目（畫面先列出上次的項目，做完再換成結果） */
export type LiveCheckItem = CheckItem & { pending?: 'running' | 'waiting' };

export function CheckStatusBadge({ ok, pending }: { ok: boolean | null; pending?: LiveCheckItem['pending'] }) {
  const { t } = useTranslation();
  if (pending === 'running') {
    return (
      <Badge tone="info" size="md">
        <span className="inline-flex items-center gap-1">
          <Loader2 className="size-3.5 animate-spin" />
          {t('check.checking')}
        </span>
      </Badge>
    );
  }
  if (pending === 'waiting') return <Badge tone="neutral" size="md">{t('check.waiting')}</Badge>;
  if (ok === true) return <Badge tone="success" size="md" dot>{t('online.pass')}</Badge>;
  if (ok === false) return <Badge tone="error" size="md" dot>{t('online.fail')}</Badge>;
  return <Badge tone="neutral" size="md" dot>{t('online.unknown')}</Badge>;
}

export function CheckItemTable({ items }: { items: LiveCheckItem[] }) {
  const { i18n } = useTranslation();
  return (
    <table className="t3-table w-full">
      <tbody>
        {items.map((item, index) => (
          <tr key={`${index}-${item.label}`}>
            <td className={`w-2/5 text-body-s ${item.pending ? 'text-text-tertiary' : 'text-text-primary'}`}>
              {serverText(item.label, i18n.language)}
            </td>
            <td className="installer-data text-body-s text-text-tertiary">{serverText(item.detail, i18n.language)}</td>
            <td className="w-28 text-right">
              <CheckStatusBadge ok={item.ok} pending={item.pending} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function CopyButton({ value, label }: { value: string; label?: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <Button
      hierarchy="subordinate"
      variant="tonal"
      leadingIcon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      onClick={() => {
        void navigator.clipboard?.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? t('actions.copied') : (label ?? t('actions.copy'))}
    </Button>
  );
}

/** 交給協力廠商／車端廠商：怎麼連、去哪拿憑證，加上一鍵下載連線資料包 */
export function DeliveryBlock({ creds }: { creds: InstalledCredentials }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className="flex flex-col gap-3 border-t border-border-quaternary pt-5">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-body-m-bold text-text-primary">{t('online.deliveryTitle')}</h3>
        <Button
          disabled={busy}
          leadingIcon={busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
          onClick={() => {
            setBusy(true);
            setError('');
            void downloadDeliveryPackage('')
              .then((r) => (r.ok ? undefined : setError(r.message ?? '')))
              .finally(() => setBusy(false));
          }}
        >
          {t('online.deliveryDownload')}
        </Button>
      </div>
      <ol className="flex list-decimal flex-col gap-1 pl-5 text-body-s text-text-secondary">
        <li>{t('online.deliveryStep1')}</li>
        <li>{t('online.deliveryStep2', { mqtt: creds.mqttEndpoint })}</li>
        <li>{t('online.deliveryStep3', { docs: creds.partnerDocsUrl })}</li>
        <li>{t('online.deliveryStep4')}</li>
      </ol>
      {error ? <p className="text-body-s text-status-error-emphasis">{error}</p> : null}
    </section>
  );
}

