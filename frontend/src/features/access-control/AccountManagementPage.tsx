import { Copy, Ellipsis, KeyRound, Plus, RefreshCw, Search, ShieldCheck, Trash2, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { deleteAccount, fetchAccounts, type AccountRow, type Paged } from './api';
import { CreateAccountDialog, DeleteAccountDialog, EditAccountRolesDialog, ResetPasswordDialog } from './AccountDialogs';
import { useAuth } from './AuthContext';
import { useAutoApply } from '../../lib/useAutoApply';
import { Button, IconButton, MENU_PANEL_CLASS, Pagination, cn, fieldClass, menuItemClass } from '../../components/ui';
import { translateAccessError, translateAccountDisplayName, translateRoleName } from './translateAccessDisplay';

type Sort = 'account_name' | 'display_name' | 'roles';
export function AccountManagementPage({ onOpenRoles, roleId, onClearRoleFilter }: { onOpenRoles: () => void; roleId?: string | null; onClearRoleFilter?:()=>void }) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const [data, setData] = useState<Paged<AccountRow> | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState<string | 'FALLBACK'>('');
  const [draft, setDraft] = useState(''); const [keyword, setKeyword] = useState(''); const [page, setPage] = useState(1); const [sort, setSort] = useState<Sort>('account_name'); const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [createOpen, setCreateOpen] = useState(false); const [resetTarget, setResetTarget] = useState<AccountRow | null>(null); const [rolesTarget,setRolesTarget]=useState<AccountRow|null>(null); const [deleteTarget, setDeleteTarget] = useState<AccountRow | null>(null);
  // 自動套用會連續查詢：只採用最後一次的回應
  const loadSeq = useRef(0);
  const load = async () => { const seq = ++loadSeq.current; setLoading(true); setError(''); try { const next = await fetchAccounts({ keyword, role_id: roleId??undefined, page, page_size: 10, sort_by: sort, direction }); if (seq !== loadSeq.current) return; setData(next); const last=Math.max(1,Math.ceil(next.total/next.page_size));if(page>last)setPage(last); } catch (reason) { if (seq === loadSeq.current) setError(reason instanceof Error ? reason.message : 'FALLBACK'); } finally { if (seq === loadSeq.current) setLoading(false); } };
  useEffect(() => { setPage(1); }, [roleId]);
  useEffect(() => { void load(); }, [keyword, roleId, page, sort, direction]);
  useAutoApply(() => { setPage(1); setKeyword(draft.trim()); }, draft.trim());
  const sortBy = (value: Sort) => { setPage(1); if (sort === value) setDirection(direction === 'asc' ? 'desc' : 'asc'); else { setSort(value); setDirection('asc'); } };
  const headers: ReadonlyArray<readonly [Sort, string]> = [
    ['account_name', t('authAccess.accounts.colAccountName')],
    ['display_name', t('authAccess.accounts.colDisplayName')],
    ['roles', t('authAccess.accounts.colRoles')],
  ];
  const renderedError = error === 'FALLBACK' ? t('authAccess.loadFailed') : error ? translateAccessError(error, i18n.language) : '';

  return <div className="flex min-h-0 flex-1 flex-col bg-surface-primary px-8 py-6 text-text-primary">
    <div className="flex flex-wrap items-center gap-3"><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-quaternary" /><input value={draft} onChange={(e) => setDraft(e.target.value)} className={cn(fieldClass({ fullWidth: false }),'w-64 pl-10')} placeholder={t('authAccess.accounts.searchPlaceholder')} /></div><Button hierarchy="subordinate" variant="outlined" leadingIcon={<RefreshCw />} onPress={() => { setDraft(''); setKeyword(''); setPage(1); onClearRoleFilter?.(); }}>{t('authAccess.accounts.reset')}</Button>{roleId?<span className="rounded-lg bg-surface-theme px-3 py-2 text-body-s text-text-theme">{t('authAccess.accounts.roleFilterApplied')}</span>:null}{auth.can('access.accounts.manage') ? <Button className="ml-auto" leadingIcon={<Plus />} onPress={() => setCreateOpen(true)}>{t('authAccess.accounts.createAccount')}</Button> : null}</div>
    <div className="mt-7 min-h-0 flex-1 overflow-auto"><table className="t3-table w-full table-fixed text-left"><thead className="sticky top-0 z-10 bg-surface-primary text-body-s text-text-quaternary"><tr>{headers.map(([key,label]) => <th key={key} className="border-b border-border-quaternary px-4 py-4"><Button hierarchy="subordinate" variant="text" onPress={() => sortBy(key)}>{label} {sort === key ? direction === 'asc' ? '↑' : '↓' : '↕'}</Button></th>)}<th className="w-20 border-b border-border-quaternary" /></tr></thead><tbody>
      {!loading && data?.items.map((account) => <tr key={account.id} className="border-b border-border-quaternary"><td className="px-4 py-4">{account.account_name}{account.locked_until ? <span className="ml-2 rounded-md bg-status-warning-light px-2 py-0.5 text-caption-1 text-status-warning" title={t('authAccess.accounts.lockedHint')}>{t('authAccess.accounts.lockedUntil', { time: new Date(account.locked_until).toLocaleTimeString(i18n.language, { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' }) })}</span> : null}</td><td className="px-4 py-4">{translateAccountDisplayName(account.display_name, i18n.language)}</td><td className="px-4 py-4"><div className="flex flex-wrap gap-2">{account.roles.slice(0,3).map((role) => <span key={role.id} className="rounded-lg bg-link-standard-hover px-2.5 py-1 text-body-s">{translateRoleName(role.name, role.code, i18n.language)}</span>)}</div></td><td className="px-4 py-4 text-right">{auth.can('access.accounts.manage') ? <AccountMenu account={account} onReset={() => setResetTarget(account)} onRoles={() => setRolesTarget(account)} onDelete={() => setDeleteTarget(account)} /> : null}</td></tr>)}
    </tbody></table>{loading ? <State icon={<RefreshCw className="animate-spin" />} text={t('authAccess.accounts.loading')} /> : renderedError ? <State icon={<UserRound />} text={t('authAccess.loadFailedWithReason', { reason: renderedError })} /> : !data?.items.length ? <State icon={<UserRound />} text={t('authAccess.accounts.empty')} /> : null}</div>
    <Pagination className="shrink-0 pt-4" page={page} total={data?.total ?? 0} pageSize={data?.page_size ?? 10} onChange={setPage} />
    {createOpen ? <CreateAccountDialog onClose={() => setCreateOpen(false)} onOpenRoles={() => { setCreateOpen(false); onOpenRoles(); }} onSaved={() => { setCreateOpen(false); void load(); }} /> : null}
    {resetTarget ? <ResetPasswordDialog account={resetTarget} onClose={() => setResetTarget(null)} onSaved={() => setResetTarget(null)} /> : null}
    {rolesTarget?<EditAccountRolesDialog account={rolesTarget} onClose={()=>setRolesTarget(null)} onSaved={()=>{setRolesTarget(null);void load();}}/>:null}
    {deleteTarget ? <DeleteAccountDialog account={deleteTarget} onClose={() => setDeleteTarget(null)} onDeleted={async () => { await deleteAccount(deleteTarget.id); setDeleteTarget(null); await load(); }} /> : null}
  </div>;
}

function State({ icon, text }: { icon: React.ReactNode; text: string }) { return <div className="flex h-52 flex-col items-center justify-center gap-3 text-text-quaternary">{icon}<p>{text}</p></div>; }
function AccountMenu({ account, onReset, onRoles, onDelete }: { account: AccountRow; onReset: () => void; onRoles:()=>void; onDelete: () => void }) {
  const { t, i18n } = useTranslation();
  const button = useRef<HTMLButtonElement>(null); const [open, setOpen] = useState(false); const [position, setPosition] = useState({ top: 0, left: 0 });
  useEffect(() => { if (!open) return; const close = (event: MouseEvent) => { if (event.target !== button.current) setOpen(false); }; const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); button.current?.focus(); } }; document.addEventListener('mousedown', close); document.addEventListener('keydown', key); return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', key); }; }, [open]);
  const choose = (action: () => void) => { setOpen(false); action(); queueMicrotask(() => button.current?.focus()); };
  const sep = t('common.listSeparator');
  const copyText = t('authAccess.accounts.copyTemplate', {
    account: account.account_name,
    name: translateAccountDisplayName(account.display_name, i18n.language),
    roles: account.roles.map((r) => translateRoleName(r.name, r.code, i18n.language)).join(sep),
  });
  return <><IconButton ref={button} aria-haspopup="menu" aria-expanded={open} label={t('authAccess.accounts.actionsAria', { name: account.account_name })} hierarchy="subordinate" variant="standard" icon={<Ellipsis />} onPress={() => { const rect = button.current!.getBoundingClientRect(); setPosition({ top: rect.bottom + 6, left: rect.right - 170 }); setOpen(!open); }} />{open ? createPortal(<div role="menu" style={position} className={cn(MENU_PANEL_CLASS,'fixed z-[90] w-[170px]')} onMouseDown={(e) => e.stopPropagation()}><MenuButton icon={<KeyRound />} label={t('authAccess.accounts.resetPassword')} onClick={() => choose(onReset)} /><MenuButton icon={<ShieldCheck/>} label={t('authAccess.accounts.editRoles')} onClick={()=>choose(onRoles)}/><MenuButton icon={<Copy />} label={t('authAccess.accounts.copyInfo')} onClick={() => choose(() => void navigator.clipboard.writeText(copyText))} /><MenuButton danger icon={<Trash2 />} label={t('authAccess.accounts.delete')} onClick={() => choose(onDelete)} /></div>, document.body) : null}</>;
}
function MenuButton({ icon, label, onClick, danger = false }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) { return <button role="menuitem" type="button" onClick={onClick} className={cn(menuItemClass(), danger && 'text-status-error-emphasis')}><span className="[&>svg]:size-4">{icon}</span>{label}</button>; }
