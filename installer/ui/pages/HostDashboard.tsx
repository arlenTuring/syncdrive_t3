import { Badge } from '@ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { HostInfo } from '../../core/host-info';
import { fetchHostInfo } from '../api/client';
import { formatBytes } from '../components/FileBrowserDialog';
import { PageHeader, PageSection } from './shared';

const REFRESH_MS = 5000;

/** 用量顏色：70% 以下正常、90% 以下警告、再上去是錯誤 */
function levelOf(percent: number): 'ok' | 'warn' | 'high' {
  return percent >= 90 ? 'high' : percent >= 70 ? 'warn' : 'ok';
}

function Meter({ label, percent, value, detail }: { label: string; percent: number; value: string; detail?: string }) {
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className="installer-meter">
      <span className="text-body-s text-text-secondary">{label}</span>
      <div className="installer-meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p)}>
        <span data-level={levelOf(p)} style={{ width: `${Math.max(p, 0.8)}%` }} />
      </div>
      <span className="installer-data text-body-s text-text-primary">{value}</span>
      <span className="installer-data text-body-s text-text-tertiary">{detail ?? ''}</span>
    </div>
  );
}

function formatUptime(sec: number, t: (k: string, o?: Record<string, unknown>) => string): string {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d > 0 ? t('host.uptimeDays', { d, h }) : t('host.uptimeHours', { h, m });
}

export function HostDashboard() {
  const { t, i18n } = useTranslation();
  const [info, setInfo] = useState<HostInfo | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    let timer = 0;
    const tick = () => {
      fetchHostInfo()
        .then((d) => {
          if (!alive) return;
          setInfo(d);
          setError('');
        })
        .catch((err: Error) => alive && setError(err.message))
        .finally(() => {
          if (alive) timer = window.setTimeout(tick, REFRESH_MS);
        });
    };
    tick();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);

  const mem = info?.memory;
  const memUsed = mem ? mem.totalBytes - mem.availableBytes : 0;

  return (
    <div className="installer-page">
      <PageHeader
        title={t('nav.host')}
        status={
          info ? (
            <span className="installer-data">
              {t('host.sampled', { time: new Date(info.sampledAt).toLocaleTimeString(i18n.language), sec: REFRESH_MS / 1000 })}
            </span>
          ) : error ? (
            <span className="text-status-error-emphasis">{error}</span>
          ) : (
            t('host.loading')
          )
        }
      />

      {info ? (
        <div className="installer-page-body">
          <dl className="installer-facts">
            <div><dt>{t('host.hostname')}</dt><dd className="installer-data">{info.hostname}</dd></div>
            <div><dt>{t('host.os')}</dt><dd>{info.osName}</dd></div>
            <div><dt>{t('host.kernel')}</dt><dd className="installer-data">{info.kernel} · {info.arch}</dd></div>
            <div><dt>{t('host.uptime')}</dt><dd>{formatUptime(info.uptimeSec, t)}</dd></div>
            <div><dt>{t('host.addresses')}</dt><dd className="installer-data">{info.addresses.join('、') || '—'}</dd></div>
          </dl>

          <PageSection title={t('host.resources')}>
            <div className="installer-meters">
              <Meter
                label={t('host.cpu')}
                percent={info.cpu.usagePercent}
                value={`${info.cpu.usagePercent.toFixed(1)}%`}
                detail={t('host.cpuDetail', { cores: info.cpu.cores, load: info.cpu.load.join(' / ') })}
              />
              {mem ? (
                <Meter
                  label={t('host.memory')}
                  percent={(memUsed / mem.totalBytes) * 100}
                  value={`${formatBytes(memUsed)} / ${formatBytes(mem.totalBytes)}`}
                  detail={t('host.available', { size: formatBytes(mem.availableBytes) })}
                />
              ) : null}
              {mem && mem.swapTotalBytes > 0 ? (
                <Meter
                  label={t('host.swap')}
                  percent={(mem.swapUsedBytes / mem.swapTotalBytes) * 100}
                  value={`${formatBytes(mem.swapUsedBytes)} / ${formatBytes(mem.swapTotalBytes)}`}
                />
              ) : null}
            </div>
            <p className="installer-data text-body-xs text-text-quaternary">{info.cpu.model}</p>
          </PageSection>

          <PageSection title={t('host.disks')}>
            <div className="installer-meters">
              {info.disks.map((d) => (
                <Meter
                  key={d.mount}
                  label={d.mount}
                  percent={(d.usedBytes / d.totalBytes) * 100}
                  value={t('host.diskFree', { free: formatBytes(d.freeBytes), total: formatBytes(d.totalBytes) })}
                  detail={d.holds.join('、')}
                />
              ))}
            </div>
            {info.docker.available ? (
              <dl className="installer-facts installer-facts--inline">
                <div><dt>{t('host.dockerImages')}</dt><dd className="installer-data">{formatBytes(info.docker.imagesBytes)}</dd></div>
                <div><dt>{t('host.dockerVolumes')}</dt><dd className="installer-data">{formatBytes(info.docker.volumesBytes)}</dd></div>
                <div><dt>{t('host.dockerContainers')}</dt><dd className="installer-data">{formatBytes(info.docker.containersBytes)}</dd></div>
                <div><dt>{t('host.dockerCache')}</dt><dd className="installer-data">{formatBytes(info.docker.cacheBytes)}</dd></div>
              </dl>
            ) : null}
          </PageSection>

          <PageSection title={t('host.services')}>
            {info.containers.length ? (
              <table className="t3-table w-full">
                <thead>
                  <tr>
                    <th>{t('host.colService')}</th>
                    <th>{t('host.colState')}</th>
                    <th className="text-right">CPU</th>
                    <th className="text-right">{t('host.colMemory')}</th>
                  </tr>
                </thead>
                <tbody>
                  {info.containers.map((c) => (
                    <tr key={c.name}>
                      <td className="installer-data text-body-s text-text-primary">{c.name.replace(/^syncdrive_/, '')}</td>
                      <td>
                        {c.state !== 'running' ? (
                          <Badge tone="error" size="md" dot>{c.state}</Badge>
                        ) : c.health === 'unhealthy' ? (
                          <Badge tone="error" size="md" dot>{t('host.unhealthy')}</Badge>
                        ) : c.health === 'health: starting' ? (
                          <Badge tone="warning" size="md" dot>{t('host.starting')}</Badge>
                        ) : (
                          <Badge tone="success" size="md" dot>{t('host.running')}</Badge>
                        )}
                      </td>
                      <td className="installer-data text-right text-body-s text-text-secondary">
                        {c.cpuPercent === null ? '—' : `${c.cpuPercent.toFixed(1)}%`}
                      </td>
                      <td className="installer-data text-right text-body-s text-text-secondary">
                        {c.memBytes === null ? '—' : formatBytes(c.memBytes)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-body-s text-text-tertiary">{t('host.noServices')}</p>
            )}
          </PageSection>
        </div>
      ) : null}
    </div>
  );
}
