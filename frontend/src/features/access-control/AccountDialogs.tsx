import { AlertCircle, Eye, EyeOff, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { createAccount, fetchRoleOptions, resetPassword, updateAccountRoles, type AccountRow, type RoleSummary } from './api';
import { fieldClass, Modal, passwordValid } from './Modal';
import { Button, Checkbox, IconButton } from '../../components/ui';
import { translateAccessError, translateRoleName } from './translateAccessDisplay';

export function CreateAccountDialog({ onClose, onSaved, onOpenRoles }: { onClose: () => void; onSaved: () => void; onOpenRoles: () => void }) {
  const { t, i18n } = useTranslation();
  const [accountName, setAccountName] = useState(''); const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState(''); const [show, setShow] = useState(false);
  const [roles, setRoles] = useState<RoleSummary[]>([]); const [selected, setSelected] = useState<string[]>([]);
  const [loadingRoles, setLoadingRoles] = useState(true); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | 'FALLBACK'>('');
  useEffect(() => { void fetchRoleOptions().then(setRoles).catch((e: Error) => setError(e.message)).finally(() => setLoadingRoles(false)); }, []);
  const toggle = (id: string) => setSelected((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length < 3 ? [...current, id] : current);
  const valid = /^[A-Za-z0-9._-]{3,64}$/.test(accountName.trim()) && Boolean(displayName.trim()) && passwordValid(password) && selected.length >= 1 && selected.length <= 3;
  // 「建立」按不下去時直接說缺哪一欄（BUG-055）
  const missing = !accountName.trim() ? t('authAccess.accounts.missingAccountName')
    : !/^[A-Za-z0-9._-]{3,64}$/.test(accountName.trim()) ? t('authAccess.accounts.invalidAccountName')
    : !displayName.trim() ? t('authAccess.accounts.missingDisplayName')
    : !password ? t('authAccess.accounts.missingPassword')
    : !passwordValid(password) ? t('authAccess.accounts.invalidPassword')
    : selected.length < 1 ? t('authAccess.accounts.missingRoles')
    : '';
  const submit = async (event: React.FormEvent) => { event.preventDefault(); if (!valid) return; setBusy(true); setError(''); try { await createAccount({ account_name: accountName.trim(), display_name: displayName.trim(), password, role_ids: selected }); onSaved(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'FALLBACK'); setBusy(false); } };
  const renderedError = error === 'FALLBACK' ? t('authAccess.accounts.createFailed') : error ? translateAccessError(error, i18n.language) : '';
  return <Modal title={t('authAccess.accounts.createTitle')} onClose={onClose} busy={busy}>
    <form onSubmit={submit} className="flex min-h-0 flex-col overflow-hidden"><div className="space-y-4 overflow-y-auto px-6 pb-6">
      <label className="block text-text-secondary"><b className="text-status-error-emphasis">*</b>{t('authAccess.accounts.colAccountName')}<input className={fieldClass} value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder={t('authAccess.accounts.accountNamePlaceholder')} /></label>
      <label className="block text-text-secondary"><b className="text-status-error-emphasis">*</b>{t('authAccess.accounts.colDisplayName')}<input className={fieldClass} value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></label>
      <label className="block text-text-secondary"><b className="text-status-error-emphasis">*</b>{t('authAccess.login.passwordLabel')}<span className="relative block"><input className={`${fieldClass} pr-12`} type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder={t('authAccess.accounts.passwordRulePlaceholder')} /><IconButton size="small" hierarchy="subordinate" variant="standard" className="absolute right-0 top-1/2 mt-1 -translate-y-1/2" label={show ? t('authAccess.login.hidePassword') : t('authAccess.login.showPassword')} icon={show ? <EyeOff /> : <Eye />} onPress={() => setShow(!show)} /></span></label>
      <fieldset><legend className="text-text-secondary"><b className="text-status-error-emphasis">*</b>{t('authAccess.accounts.colRoles')} <span className="text-body-xs text-text-quaternary">{t('authAccess.accounts.rolesCountHint')}</span></legend>
        <div className="mt-2 rounded-xl bg-surface-secondary p-3">{loadingRoles ? <p className="text-body-s text-text-quaternary">{t('authAccess.accounts.loadingRoles')}</p> : roles.length ? <div className="space-y-2">{roles.map((role) => <label key={role.id} className={`flex items-center gap-3 rounded-lg px-3 py-2 ${!selected.includes(role.id) && selected.length >= 3 ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:bg-link-standard'}`}><Checkbox checked={selected.includes(role.id)} disabled={!selected.includes(role.id) && selected.length >= 3} onCheckedChange={() => toggle(role.id)} /><span>{translateRoleName(role.name, role.code, i18n.language)}</span></label>)}</div> : <div className="text-body-s text-text-tertiary">{t('authAccess.accounts.noRolesAvailable')}<Button variant="text" className="ml-2" onPress={onOpenRoles}>{t('authAccess.accounts.goToRoleSettings')}</Button></div>}</div>
        {selected.length ? <div className="mt-2 flex flex-wrap gap-2">{selected.map((id) => { const role = roles.find((item) => item.id === id); return role ? <button type="button" key={id} onClick={() => toggle(id)} className="inline-flex items-center gap-1 rounded-lg bg-link-standard-hover px-2.5 py-1 text-body-s text-text-primary">{translateRoleName(role.name, role.code, i18n.language)}<X className="size-3" /></button> : null; })}</div> : null}
      </fieldset>
      {renderedError ? <p role="alert" className="rounded-lg bg-status-error-light p-3 text-body-s text-status-error-emphasis">{renderedError}</p> : null}
    </div><footer className="flex items-center justify-end gap-3 border-t border-border-quaternary px-6 py-4">{missing ? <p className="mr-auto text-body-xs text-status-warning">{missing}</p> : null}<Button hierarchy="subordinate" variant="tonal" disabled={busy} onClick={onClose}>{t('authAccess.accounts.cancel')}</Button><Button type="submit" hierarchy="superior" variant="filled" disabled={!valid || busy}>{busy ? t('authAccess.accounts.creating') : t('authAccess.accounts.createSubmit')}</Button></footer></form>
  </Modal>;
}

export function ResetPasswordDialog({ account, onClose, onSaved }: { account: AccountRow; onClose: () => void; onSaved: () => void }) {
  const { t, i18n } = useTranslation();
  const [password, setPasswordValue] = useState(''); const [confirm, setConfirm] = useState(''); const [show, setShow] = useState(false); const [busy, setBusy] = useState(false); const [error, setError] = useState<string | 'FALLBACK'>('');
  const valid = passwordValid(password) && password === confirm;
  const submit = async (event: React.FormEvent) => { event.preventDefault(); setBusy(true); setError(''); try { await resetPassword(account.id, password); setPasswordValue(''); setConfirm(''); onSaved(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'FALLBACK'); setBusy(false); } };
  const renderedError = error === 'FALLBACK' ? t('authAccess.accounts.resetFailed') : error ? translateAccessError(error, i18n.language) : '';
  const labels = [t('authAccess.accounts.newPassword'), t('authAccess.accounts.confirmNewPassword')];
  return <Modal title={t('authAccess.accounts.resetTitle', { name: account.account_name })} onClose={onClose} busy={busy}><form onSubmit={submit} className="flex flex-col"><div className="space-y-4 px-6 pb-6">
    {labels.map((label, index) => <label key={index} className="block text-text-secondary"><b className="text-status-error-emphasis">*</b>{label}<span className="relative block"><input className={`${fieldClass} pr-12`} type={show ? 'text' : 'password'} value={index ? confirm : password} onChange={(e) => index ? setConfirm(e.target.value) : setPasswordValue(e.target.value)} autoComplete="new-password" placeholder={t('authAccess.accounts.passwordRulePlaceholder')} />{index === 0 ? <IconButton size="small" hierarchy="subordinate" variant="standard" className="absolute right-0 top-1/2 mt-1 -translate-y-1/2" label={show ? t('authAccess.login.hidePassword') : t('authAccess.login.showPassword')} icon={show ? <EyeOff /> : <Eye />} onPress={() => setShow(!show)} /> : null}</span></label>)}
    {confirm && password !== confirm ? <p className="text-body-s text-status-error-emphasis">{t('authAccess.accounts.passwordMismatch')}</p> : null}{renderedError ? <p role="alert" className="rounded-lg bg-status-error-light p-3 text-body-s text-status-error-emphasis">{renderedError}</p> : null}
  </div><footer className="flex justify-end gap-3 border-t border-border-quaternary px-6 py-4"><Button hierarchy="subordinate" variant="tonal" onClick={onClose}>{t('authAccess.accounts.cancel')}</Button><Button type="submit" hierarchy="superior" variant="filled" disabled={!valid || busy}>{busy ? t('authAccess.accounts.saving') : t('authAccess.accounts.save')}</Button></footer></form></Modal>;
}

export function EditAccountRolesDialog({ account, onClose, onSaved }: { account: AccountRow; onClose: () => void; onSaved: () => void }) {
  const { t, i18n } = useTranslation();
  const [roles,setRoles]=useState<RoleSummary[]>([]); const [selected,setSelected]=useState(account.roles.map((role)=>role.id)); const [loading,setLoading]=useState(true); const [busy,setBusy]=useState(false); const [error,setError]=useState<string | 'FALLBACK'>('');
  useEffect(()=>{void fetchRoleOptions().then(setRoles).catch((reason:Error)=>setError(reason.message)).finally(()=>setLoading(false));},[]);
  const toggle=(id:string)=>setSelected((current)=>current.includes(id)?current.filter((item)=>item!==id):current.length<3?[...current,id]:current);
  const submit=async(event:React.FormEvent)=>{event.preventDefault();if(selected.length<1||selected.length>3)return;setBusy(true);setError('');try{await updateAccountRoles(account.id,selected,account.roles.map((role)=>role.id));onSaved();}catch(reason){setError(reason instanceof Error?reason.message:'FALLBACK');setBusy(false);}};
  const renderedError = error === 'FALLBACK' ? t('authAccess.saveFailed') : error ? translateAccessError(error, i18n.language) : '';
  return <Modal title={t('authAccess.accounts.editRolesTitle', { name: account.account_name })} onClose={onClose} busy={busy}><form onSubmit={submit}><div className="px-6 pb-6"><p className="mb-3 text-body-s text-text-tertiary">{t('authAccess.accounts.selectRolesHint')}</p><div className="space-y-2 rounded-xl bg-surface-secondary p-3">{loading?<p className="text-text-quaternary">{t('authAccess.accounts.loading')}</p>:roles.map((role)=><label key={role.id} className={`flex items-center gap-3 rounded-lg px-3 py-2 ${!selected.includes(role.id)&&selected.length>=3?'cursor-not-allowed opacity-40':'cursor-pointer hover:bg-link-standard'}`}><Checkbox checked={selected.includes(role.id)} disabled={!selected.includes(role.id)&&selected.length>=3} onCheckedChange={()=>toggle(role.id)}/>{translateRoleName(role.name, role.code, i18n.language)}</label>)}</div>{renderedError?<p role="alert" className="mt-4 rounded-lg bg-status-error-light p-3 text-body-s text-status-error-emphasis">{renderedError}</p>:null}</div><footer className="flex justify-end gap-3 border-t border-border-quaternary px-6 py-4"><Button hierarchy="subordinate" variant="tonal" onClick={onClose}>{t('authAccess.accounts.cancel')}</Button><Button type="submit" hierarchy="superior" variant="filled" disabled={loading||busy||selected.length<1}>{busy?t('authAccess.accounts.saving'):t('authAccess.accounts.save')}</Button></footer></form></Modal>;
}

export function DeleteAccountDialog({ account, onClose, onDeleted }: { account: AccountRow; onClose: () => void; onDeleted: () => Promise<void> }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | 'FALLBACK'>('');
  const renderedError = error === 'FALLBACK' ? t('authAccess.deleteFailed') : error ? translateAccessError(error, i18n.language) : '';
  return <Modal title={t('authAccess.accounts.deleteTitle')} onClose={onClose} busy={busy}><div className="px-6 pb-6"><AlertCircle className="mb-5 size-12 rounded-full bg-status-error-light p-2 text-status-error" /><p className="text-headline-5 text-text-primary">{t('authAccess.accounts.deleteConfirm', { name: account.account_name })}</p><p className="mt-3 text-text-tertiary">{t('authAccess.accounts.deleteWarning')}</p>{renderedError ? <p role="alert" className="mt-4 rounded-lg bg-status-error-light p-3 text-body-s text-status-error-emphasis">{renderedError}</p> : null}</div><footer className="flex justify-end gap-3 border-t border-border-quaternary px-6 py-4"><Button hierarchy="subordinate" variant="tonal" onClick={onClose}>{t('authAccess.accounts.cancel')}</Button><Button hierarchy="danger" variant="filled" disabled={busy} onClick={() => { setBusy(true); setError(''); void onDeleted().catch((reason) => { setError(reason instanceof Error ? reason.message : 'FALLBACK'); setBusy(false); }); }}>{busy ? t('authAccess.accounts.deleting') : t('authAccess.accounts.delete')}</Button></footer></Modal>;
}
