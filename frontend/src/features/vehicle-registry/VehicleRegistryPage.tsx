import { SiteSelect } from '../../components/SiteSelect';
import { AlertTriangle, ChevronDown, ChevronUp, Copy, Ellipsis, Pencil, Plus, RefreshCw, Search, Settings2, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../access-control/AuthContext';
import {
  checkVehicleIdentity,
  createVehicleRegistration,
  fetchRegistry,
  fetchVehicleRegistration,
  integrationText,
  removeVehicleRegistration,
  updateVehicleRegistration,
  updateVehicleService,
  type IntegrationInfo,
  type RegistryQuery,
  type VehicleRegistration,
} from './api';
import { formatDateTime } from '../event-log-shared/time';
import { getSystemTimeZone } from '../../i18n/LocaleBootstrap';
import { Button, Dialog as UiDialog, IconButton, MENU_PANEL_CLASS, Pagination, cn, menuItemClass, fieldClass } from '../../components/ui';

const PAGE_SIZE = 10;
const VEHICLE_IDENTITY_PATTERN = /^(?!all$)[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/i;

export function VehicleRegistryPage() {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState<RegistryQuery['sortBy']>('createdAt');
  const [sortDirection, setDirection] = useState<'asc' | 'desc'>('desc');
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchRegistry>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [serviceId, setServiceId] = useState<string | null>(null);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const query = useMemo(
    () => ({ keyword, page, pageSize: PAGE_SIZE, sortBy, sortDirection }),
    [keyword, page, sortBy, sortDirection],
  );
  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const next = await fetchRegistry(query);
      setData(next);
      if (page > next.pagination.totalPages) setPage(next.pagination.totalPages);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('vehicleRegistry.loadFailed'));
    } finally {
      setLoading(false);
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [query]);
  const sort = (key: RegistryQuery['sortBy']) => {
    setPage(1);
    if (sortBy === key) setDirection((value) => (value === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(key);
      setDirection('asc');
    }
  };
  const numLocale = i18n.language.startsWith('en') ? 'en-US' : 'zh-TW';
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-surface-primary px-7 py-6 text-text-primary">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-quaternary" />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                setKeyword(draft.trim());
                setPage(1);
              }
            }}
            placeholder={t('vehicleRegistry.searchPlaceholder')}
            className={cn(fieldClass({ size: 'md', fullWidth: false }), 'w-64 pl-10 pr-3')}
          />
        </div>
        <IconButton
          label={t('common.search')}
          hierarchy="subordinate"
          variant="tonal"
          icon={<Search />}
          onPress={() => {
            setKeyword(draft.trim());
            setPage(1);
          }}
        />
        <Button
          hierarchy="subordinate"
          variant="outlined"
          leadingIcon={<RefreshCw />}
          onPress={() => {
            setDraft('');
            setKeyword('');
            setPage(1);
            setSortBy('createdAt');
            setDirection('desc');
          }}
        >
          {t('vehicleRegistry.reset')}
        </Button>
        {auth.can('vehicle.registry.create') ? (
          <Button
            className="ml-auto"
            leadingIcon={<Plus />}
            onPress={() => {
              if (auth.require('vehicle.registry.create')) setCreateOpen(true);
            }}
          >
            {t('vehicleRegistry.create')}
          </Button>
        ) : null}
      </div>
      {error ? (
        <div className="mt-5 rounded-xl border border-border-danger-light bg-status-error-light p-3 text-status-error-emphasis">
          {error}
        </div>
      ) : null}
      <div className="mt-6 min-h-0 flex-1 overflow-auto">
        <table className="t3-table w-full min-w-[900px] table-fixed text-left text-body-s">
          <thead className="sticky top-0 z-10 bg-surface-primary text-text-quaternary">
            <tr className="border-b border-border-quaternary">
              <Sort label={t('vehicleRegistry.columns.name')} active={sortBy === 'name'} direction={sortDirection} onClick={() => sort('name')} />
              <Sort label={t('vehicleRegistry.columns.initialMileage')} active={sortBy === 'mileage'} direction={sortDirection} onClick={() => sort('mileage')} />
              <Sort label={t('vehicleRegistry.columns.connection')} active={sortBy === 'connection'} direction={sortDirection} onClick={() => sort('connection')} />
              <Sort label={t('vehicleRegistry.columns.service')} active={sortBy === 'service'} direction={sortDirection} onClick={() => sort('service')} />
              <Sort label={t('vehicleRegistry.columns.createdAt')} active={sortBy === 'createdAt'} direction={sortDirection} onClick={() => sort('createdAt')} />
              <th className="w-20" />
            </tr>
          </thead>
          <tbody>
            {data?.items.map((item) => (
              <tr key={item.id} className="border-b border-border-quaternary">
                <td className="px-4 py-4 font-medium">{item.displayName}</td>
                <td className="px-4 py-4">{item.initialMileageKm.toLocaleString(numLocale, { maximumFractionDigits: 3 })}</td>
                <td className="px-4 py-4">
                  <Badge
                    value={
                      item.connectionStatus === 'ONLINE'
                        ? t('vehicleRegistry.connection.online')
                        : item.connectionStatus === 'OFFLINE'
                          ? t('vehicleRegistry.connection.offline')
                          : t('vehicleRegistry.connection.noData')
                    }
                    good={item.connectionStatus === 'ONLINE'}
                  />
                </td>
                <td className="px-4 py-4">
                  <Badge
                    value={item.serviceEnabled ? t('vehicleRegistry.service.enabled') : t('vehicleRegistry.service.disabled')}
                    good={item.serviceEnabled}
                  />
                </td>
                <td className="px-4 py-4">{formatDateTime(Number(item.createdAt), getSystemTimeZone()).slice(0, 16)}</td>
                <td className="px-4 py-4 text-right">
                  <RowMenu
                    name={item.displayName}
                    onEdit={auth.can('vehicle.registry.edit') ? () => setEditId(item.id) : undefined}
                    onService={auth.can('vehicle.registry.service-scope') ? () => setServiceId(item.id) : undefined}
                    onRemove={auth.can('vehicle.registry.delete') ? () => setRemoveId(item.id) : undefined}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {loading && !data ? (
          <State text={t('vehicleRegistry.loading')} />
        ) : !loading && !error && !data?.items.length ? (
          <State text={t('vehicleRegistry.empty')} />
        ) : null}
      </div>
      {data ? (
        <div className="flex items-center justify-center gap-3 border-t border-border-quaternary pt-4 text-body-s">
          <Pagination page={data.pagination.page} total={data.pagination.total} pageSize={PAGE_SIZE} onChange={setPage} />
          <span className="text-text-quaternary">{t('vehicleRegistry.totalCount', { count: data.pagination.total })}</span>
        </div>
      ) : null}
      {createOpen ? <CreateDialog onClose={() => setCreateOpen(false)} onSaved={() => void load()} /> : null}
      {editId ? <EditDialog id={editId} onClose={() => setEditId(null)} onSaved={() => { setEditId(null); void load(); }} /> : null}
      {serviceId ? <ServiceDialog id={serviceId} onClose={() => setServiceId(null)} onSaved={() => { setServiceId(null); void load(); }} /> : null}
      {removeId ? <RemoveDialog id={removeId} onClose={() => setRemoveId(null)} onSaved={() => { setRemoveId(null); void load(); }} /> : null}
    </div>
  );
}

function Sort({ label, active, direction, onClick }: { label: string; active: boolean; direction: 'asc' | 'desc'; onClick: () => void }) {
  return (
    <th className="px-4 py-4 font-normal">
      <Button
        hierarchy="subordinate"
        variant="text"
        onPress={onClick}
        trailingIcon={active ? (direction === 'asc' ? <ChevronUp /> : <ChevronDown />) : undefined}
      >
        {label}
      </Button>
    </th>
  );
}

function Badge({ value, good }: { value: string; good: boolean }) {
  return (
    <span className={`inline-flex rounded-lg px-3 py-1.5 ${good ? 'bg-status-success-light text-status-success' : 'bg-surface-secondary text-text-tertiary'}`}>
      {value}
    </span>
  );
}

function State({ text }: { text: string }) {
  return <div className="flex h-48 items-center justify-center text-text-quaternary">{text}</div>;
}

/** 沒有權限的項目不傳、不顯示；一項都沒有就不顯示選單鈕（BUG-083） */
function RowMenu({
  name,
  onEdit,
  onService,
  onRemove,
}: {
  name: string;
  onEdit?: () => void;
  onService?: () => void;
  onRemove?: () => void;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);
  if (!onEdit && !onService && !onRemove) return null;
  return (
    <>
      <IconButton
        ref={ref}
        label={t('vehicleRegistry.rowActionsAria', { name })}
        hierarchy="subordinate"
        variant="standard"
        icon={<Ellipsis />}
        onPress={() => {
          const rect = ref.current!.getBoundingClientRect();
          setPos({ top: rect.bottom + 6, left: rect.right - 170 });
          setOpen((v) => !v);
        }}
      />
      {open
        ? createPortal(
            <div style={pos} className={cn(MENU_PANEL_CLASS, 'fixed z-[120] w-[170px]')}>
              {onEdit ? (
                <Menu
                  icon={<Pencil />}
                  text={t('vehicleRegistry.menu.edit')}
                  onClick={() => {
                    setOpen(false);
                    onEdit();
                  }}
                />
              ) : null}
              {onService ? (
                <Menu
                  icon={<Settings2 />}
                  text={t('vehicleRegistry.menu.serviceScope')}
                  onClick={() => {
                    setOpen(false);
                    onService();
                  }}
                />
              ) : null}
              {onRemove ? (
                <Menu
                  icon={<Trash2 />}
                  text={t('vehicleRegistry.menu.remove')}
                  onClick={() => {
                    setOpen(false);
                    onRemove();
                  }}
                  danger
                />
              ) : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function Menu({ icon, text, onClick, danger = false }: { icon: ReactNode; text: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} type="button" role="menuitem" className={cn(menuItemClass(), danger && 'text-status-error-emphasis')}>
      <span className="[&>svg]:size-4">{icon}</span>
      {text}
    </button>
  );
}

function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer: ReactNode }) {
  return (
    <UiDialog title={title} onClose={onClose} footer={footer} widthClassName="max-w-[min(760px,96vw)]">
      {children}
    </UiDialog>
  );
}

const Input = ({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) => (
  <label className="block">
    <span className="mb-2 block text-text-tertiary">
      <b className="text-status-error-emphasis">*</b>
      {label}
    </span>
    <input {...props} className={fieldClass({ size: 'md', fullWidth: true })} />
  </label>
);

function ErrorText({ value }: { value: string }) {
  return value ? <p className="mt-3 text-body-s text-status-error-emphasis">{value}</p> : null;
}

function CreateDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const [stage, setStage] = useState<'name' | 'details' | 'done'>('name');
  const [name, setName] = useState('');
  const [mileage, setMileage] = useState('0');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<VehicleRegistration | null>(null);
  const identity = name.trim();

  const next = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await checkVehicleIdentity(identity);
      if (!result.available) {
        setError(t('vehicleRegistry.createDialog.nameExists', { name: identity }));
        return;
      }
      setStage('details');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('vehicleRegistry.createDialog.checkNameFailed'));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    const value = Number(mileage);
    if (!Number.isFinite(value) || value < 0) {
      setError(t('vehicleRegistry.createDialog.mileageInvalid'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const result = await createVehicleRegistration({ displayName: identity, initialMileageKm: value });
      setCreated(result);
      setStage('done');
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('vehicleRegistry.createDialog.createFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t('vehicleRegistry.createDialog.title')}
      onClose={onClose}
      footer={
        stage === 'done' ? (
          <Button onPress={onClose}>{t('vehicleRegistry.createDialog.done')}</Button>
        ) : (
          <>
            <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>
              {t('common.cancel')}
            </Button>
            {stage === 'name' ? (
              <Button disabled={!VEHICLE_IDENTITY_PATTERN.test(identity) || busy} onPress={() => void next()}>
                {busy ? t('vehicleRegistry.createDialog.checking') : t('vehicleRegistry.createDialog.register')}
              </Button>
            ) : (
              <Button disabled={busy} onPress={finish}>
                {busy ? t('vehicleRegistry.createDialog.creating') : t('vehicleRegistry.createDialog.createBtn')}
              </Button>
            )}
          </>
        )
      }
    >
      {stage === 'name' ? (
        <>
          <Input
            label={t('vehicleRegistry.createDialog.nameLabel')}
            value={name}
            maxLength={40}
            autoFocus
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
            placeholder={t('vehicleRegistry.createDialog.inputPlaceholder')}
          />
          <p className="mt-2 text-body-s text-text-quaternary">{t('vehicleRegistry.createDialog.nameHint')}</p>
        </>
      ) : stage === 'details' ? (
        <div className="space-y-5">
          <Input label={t('vehicleRegistry.createDialog.nameIdentityLabel')} value={name} readOnly />
          <Input
            label={t('vehicleRegistry.createDialog.initialMileageLabel')}
            type="number"
            min="0"
            step="0.001"
            value={mileage}
            onChange={(e) => setMileage(e.target.value)}
          />
          <p className="text-body-s text-text-quaternary">{t('vehicleRegistry.createDialog.mileageHint')}</p>
          <section className="rounded-xl bg-surface-secondary p-4">
            <h3 className="font-medium">{t('vehicleRegistry.createDialog.integrationTitle')}</h3>
            <p className="mt-2 text-body-s text-text-tertiary">{t('vehicleRegistry.createDialog.integrationPendingHint')}</p>
          </section>
        </div>
      ) : created?.integration ? (
        <Integration info={created.integration} />
      ) : null}
      <ErrorText value={error} />
    </Modal>
  );
}

function useDetail(id: string) {
  const { t } = useTranslation();
  const [data, setData] = useState<VehicleRegistration | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    void fetchVehicleRegistration(id)
      .then(setData)
      .catch((reason) => setError(reason instanceof Error ? reason.message : t('vehicleRegistry.loadFailed')));
  }, [id, t]);
  return { data, error, setData, setError };
}

function EditDialog({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const { data, error, setError } = useDetail(id);
  const [name, setName] = useState('');
  const [mileage, setMileage] = useState('0');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) {
      setName(data.displayName);
      setMileage(String(data.initialMileageKm));
    }
  }, [data]);
  const changed = Boolean(data && (name.trim() !== data.displayName || Number(mileage) !== data.initialMileageKm));
  const save = async () => {
    if (!data) return;
    const value = Number(mileage);
    const trimmed = name.trim();
    /* BUG-039：原本空白或負數按儲存沒反應，改成寫出原因；改名要符合建立時的規則 */
    if (!trimmed) {
      setError(t('vehicleRegistry.editDialog.nameRequired'));
      return;
    }
    if (trimmed !== data.displayName && !VEHICLE_IDENTITY_PATTERN.test(trimmed)) {
      setError(t('vehicleRegistry.editDialog.nameFormatInvalid'));
      return;
    }
    if (mileage.trim() === '' || !Number.isFinite(value) || value < 0) {
      setError(t('vehicleRegistry.editDialog.mileageBaselineInvalid'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await updateVehicleRegistration(id, {
        displayName: name.trim(),
        initialMileageKm: value,
        expectedVersion: data.version,
      });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('vehicleRegistry.editDialog.saveFailed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t('vehicleRegistry.editDialog.title')}
      onClose={onClose}
      footer={
        <>
          <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!changed || busy} onPress={save}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      {data ? (
        <div className="space-y-5">
          <Input
            label={t('vehicleRegistry.editDialog.nameLabel')}
            value={name}
            maxLength={40}
            onChange={(e) => {
              setName(e.target.value);
              setError('');
            }}
          />
          <Input
            label={t('vehicleRegistry.editDialog.mileageBaselineLabel')}
            type="number"
            min="0"
            step="0.001"
            value={mileage}
            onChange={(e) => {
              setMileage(e.target.value);
              setError('');
            }}
          />
          {data.integration ? <Integration info={data.integration} /> : null}
        </div>
      ) : (
        <State text={t('vehicleRegistry.loading')} />
      )}
      <ErrorText value={error} />
    </Modal>
  );
}

function ServiceDialog({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const { data, error, setError } = useDetail(id);
  const [value, setValue] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (data) setValue(data.serviceEnabled);
  }, [data]);
  const save = async () => {
    if (!data) return;
    setBusy(true);
    setError('');
    try {
      await updateVehicleService(id, { serviceEnabled: value, expectedVersion: data.version });
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('vehicleRegistry.serviceDialog.saveFailed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t('vehicleRegistry.serviceDialog.title')}
      onClose={onClose}
      footer={
        <>
          <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!data || value === data.serviceEnabled || busy} onPress={save}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      {data ? (
        <div className="space-y-5">
          <div>
            <span className="text-text-quaternary">{t('vehicleRegistry.serviceDialog.nameLabel')}</span>
            <p className="mt-2 text-headline-5">{data.displayName}</p>
          </div>
          <label className="block">
            <span className="mb-2 block text-text-tertiary">{t('vehicleRegistry.serviceDialog.statusLabel')}</span>
            <SiteSelect
              value={value ? 'enabled' : 'disabled'}
              onChange={(e) => setValue(e.target.value === 'enabled')}
              className="h-12 w-full rounded-xl bg-surface-secondary px-4"
            >
              <option value="enabled">{t('vehicleRegistry.service.allowOption')}</option>
              <option value="disabled">{t('vehicleRegistry.service.pauseOption')}</option>
            </SiteSelect>
          </label>
          <p className="text-body-s text-text-quaternary">{t('vehicleRegistry.serviceDialog.hint')}</p>
        </div>
      ) : (
        <State text={t('vehicleRegistry.loading')} />
      )}
      <ErrorText value={error} />
    </Modal>
  );
}

function RemoveDialog({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const { t } = useTranslation();
  const { data, error, setError } = useDetail(id);
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await removeVehicleRegistration(id);
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t('vehicleRegistry.removeDialog.removeFailed'));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={t('vehicleRegistry.removeDialog.title')}
      onClose={onClose}
      footer={
        <>
          <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>
            {t('common.cancel')}
          </Button>
          <Button hierarchy="danger" disabled={!data || busy} onPress={() => void remove()}>
            {busy ? t('vehicleRegistry.removeDialog.removing') : t('vehicleRegistry.removeDialog.confirmBtn')}
          </Button>
        </>
      }
    >
      <div className="flex gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-status-error-light text-status-error-emphasis">
          <AlertTriangle className="size-6" />
        </span>
        <div>
          <p className="text-headline-5">
            {t('vehicleRegistry.removeDialog.confirmHeading', {
              name: data?.displayName ?? t('vehicleRegistry.removeDialog.thisVehicle'),
            })}
          </p>
          <p className="mt-3 leading-7 text-text-tertiary">{t('vehicleRegistry.removeDialog.confirmBody')}</p>
        </div>
      </div>
      <ErrorText value={error} />
    </Modal>
  );
}

function Integration({ info }: { info: IntegrationInfo }) {
  const { t } = useTranslation();
  const text = integrationText(info);
  return (
    <section className="rounded-xl bg-surface-secondary p-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-medium">{t('vehicleRegistry.integration.title')}</h3>
          <p className={`mt-1 text-body-xs ${info.readiness === 'READY' ? 'text-status-success' : 'text-status-warning'}`}>
            {info.readiness === 'READY'
              ? t('vehicleRegistry.integration.readyHint')
              : t('vehicleRegistry.integration.configRequiredHint')}
          </p>
        </div>
        <Button hierarchy="subordinate" variant="outlined" leadingIcon={<Copy />} onPress={() => void navigator.clipboard.writeText(text)}>
          {t('vehicleRegistry.integration.copy')}
        </Button>
      </div>
      <pre className="mt-4 max-h-64 overflow-auto whitespace-pre-wrap break-all text-body-xs text-text-secondary">{text}</pre>
    </section>
  );
}
