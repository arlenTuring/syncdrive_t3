import { Badge } from '@ui';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { InstalledCredentials } from '../../core/online-check';
import { fetchInstalledCredentials } from '../api/client';
import { CopyButton, DeliveryBlock } from '../components/OnlineCheck';
import { PageHeader, PageSection } from './shared';

type Row = { id: string; value: string; link?: boolean };

/** 每一列「項目：內容」，整區複製就是這幾行，貼到信件或文件裡直接能用 */
function asText(title: string, rows: Row[], label: (id: string) => string): string {
  return [title, ...rows.map((r) => `${label(r.id)}：${r.value}`)].join('\n');
}

function InfoTable({ rows, label }: { rows: Row[]; label: (id: string) => string }) {
  return (
    <table className="t3-table w-full">
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="w-56 whitespace-nowrap text-body-s text-text-tertiary">{label(r.id)}</td>
            <td className="installer-data text-body-s text-text-primary">
              {r.link ? (
                <a className="installer-link" href={r.value} target="_blank" rel="noreferrer">
                  {r.value}
                  <ExternalLink className="size-3.5" aria-hidden />
                </a>
              ) : (
                r.value
              )}
            </td>
            <td className="w-28 text-right">
              <CopyButton value={r.value} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 交接資料：對外（給協力廠商、車端廠商）與內部（自己人）分開，各自可以整區複製 */
export function GuidePage({ publicHost, simulatorUrl }: { publicHost: string; simulatorUrl: string | null }) {
  const { t } = useTranslation();
  const [creds, setCreds] = useState<InstalledCredentials | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void fetchInstalledCredentials('').then((r) => (r.ok ? setCreds(r.data) : setError(r.error.message)));
  }, []);

  const base = `http://${publicHost}`;
  const cred = (id: string) => creds?.rows.find((r) => r.id === id);
  const account = (id: string): Row[] => {
    const c = cred(id);
    return c ? [{ id: `${id}User`, value: c.user }, { id: `${id}Password`, value: c.password }] : [];
  };
  const label = (id: string) => t(`guide.row.${id}`);

  const external: Row[] = [
    { id: 'partnerPortal', value: `${base}:3100/`, link: true },
    { id: 'partnerDocs', value: `${base}:3100/docs/`, link: true },
    { id: 'partnerSwagger', value: `${base}:3100/api/docs/public`, link: true },
    ...account('partner'),
    ...(cred('apiKey') ? [{ id: 'apiKey', value: cred('apiKey')!.password }] : []),
    ...(creds ? [{ id: 'mqtt', value: `${creds.mqttEndpoint}（TLS）` }] : []),
  ];
  const internal: Row[] = [
    { id: 'login', value: `${base}/`, link: true },
    ...account('admin'),
    ...account('vendor'),
    { id: 'docs', value: `${base}/docs/`, link: true },
    { id: 'swagger', value: `${base}/api/docs`, link: true },
    ...account('docs'),
    ...(simulatorUrl
      ? [
          { id: 'simulator', value: simulatorUrl, link: true },
          { id: 'simulatorUser', value: 'sim' },
          { id: 'simulatorPassword', value: t('guide.sameAsUpdater') },
        ]
      : []),
  ];
  const certs: Array<{ id: string; tone: 'success' | 'neutral' }> = [
    { id: 'mqtt', tone: 'success' },
    { id: 'agent', tone: 'success' },
    { id: 'https', tone: 'neutral' },
  ];

  const loading = !creds && !error;
  const status = error ? (
    <p className="text-body-s text-status-error-emphasis">{error}</p>
  ) : loading ? (
    <span className="flex items-center gap-2 text-body-s text-text-tertiary">
      <Loader2 className="size-4 animate-spin" />
      {t('host.loading')}
    </span>
  ) : null;

  return (
    <div className="installer-page">
      <PageHeader title={t('nav.guide')} status={<span className="installer-data">{base}/</span>} />
      <div className="installer-page-body">
        <PageSection
          title={t('guide.external')}
          actions={<CopyButton label={t('guide.copyAll')} value={asText(t('guide.externalCopyTitle'), external, label)} />}
        >
          {status}
          <InfoTable rows={external} label={label} />
          {creds ? <DeliveryBlock creds={creds} /> : null}
        </PageSection>

        <PageSection
          title={t('guide.internal')}
          actions={<CopyButton label={t('guide.copyAll')} value={asText(t('guide.internalCopyTitle'), internal, label)} />}
        >
          {status}
          <InfoTable rows={internal} label={label} />
        </PageSection>

        <PageSection title={t('guide.certs')}>
          <table className="t3-table w-full">
            <thead>
              <tr>
                <th>{t('guide.colCert')}</th>
                <th>{t('guide.colPurpose')}</th>
                <th>{t('guide.colWhere')}</th>
                <th className="text-right">{t('guide.colState')}</th>
              </tr>
            </thead>
            <tbody>
              {certs.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap text-body-s text-text-primary">{t(`guide.cert.${c.id}.name`)}</td>
                  <td className="text-body-s text-text-secondary">{t(`guide.cert.${c.id}.purpose`)}</td>
                  <td className="text-body-s text-text-tertiary">{t(`guide.cert.${c.id}.where`)}</td>
                  <td className="text-right">
                    <Badge tone={c.tone} size="md" dot>{t(`guide.cert.${c.id}.state`)}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </PageSection>
      </div>
    </div>
  );
}
