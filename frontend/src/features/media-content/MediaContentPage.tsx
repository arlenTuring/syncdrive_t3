import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { AlertTriangle, ArrowDownUp, FileAudio, FileImage, FileText, FileVideo, Pencil, Plus, RefreshCw, Search, Trash2, Upload, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../access-control/AuthContext';
import { deleteMedia, getDeleteImpact, getMedia, listMedia, mediaContentUrl, saveMedia, type DeleteImpact, type MediaItem, type MediaType } from './api';
import { useAutoApply } from '../../lib/useAutoApply';
import { Button, Dialog as UiDialog, IconButton, Pagination, RadioGroup, cn, fieldClass } from '../../components/ui';

const ACCEPT: Record<Exclude<MediaType, 'text'>, string> = { audio: '.mp3,.wav,.m4a,.mp4,audio/*', image: '.png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp', video: '.mp4,video/mp4' };
const PAGE_SIZE = 10;
type NoticeKey = 'createdNotice' | 'updatedNotice' | 'deletedCleanupPendingNotice' | 'deletedNotice';

export function MediaContentPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [draft, setDraft] = useState(''), [keyword, setKeyword] = useState(''), [page, setPage] = useState(1);
  const [sortBy, setSortBy] = useState('name'), [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [data, setData] = useState<Awaited<ReturnType<typeof listMedia>> | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [editor, setEditor] = useState<'new' | string | null>(null), [removing, setRemoving] = useState<string | null>(null), [noticeKey, setNoticeKey] = useState<NoticeKey | null>(null);
  // 自動套用會連續查詢：只採用最後一次的回應
  const loadSeq = useRef(0);
  const load = useCallback(async () => { const seq = ++loadSeq.current; setLoading(true); setError(''); try { const next = await listMedia({ keyword, page, sortBy, direction }); if (seq !== loadSeq.current) return; if (page > 1 && next.total <= (page - 1) * PAGE_SIZE) setPage(Math.max(1, Math.ceil(next.total / PAGE_SIZE))); else setData(next); } catch (e) { if (seq === loadSeq.current) setError(e instanceof Error ? e.message : t('mediaContent.loadFailed')); } finally { if (seq === loadSeq.current) setLoading(false); } }, [keyword, page, sortBy, direction, t]);
  useEffect(() => { void load(); }, [load]);
  useAutoApply(() => { setPage(1); setKeyword(draft.trim()); }, draft.trim());
  useEffect(() => { if (!noticeKey) return; const timer = window.setTimeout(() => setNoticeKey(null), 2600); return () => clearTimeout(timer); }, [noticeKey]);
  const sort = (field: string) => { setPage(1); if (sortBy === field) setDirection((old) => old === 'asc' ? 'desc' : 'asc'); else { setSortBy(field); setDirection('asc'); } };
  return <div className="flex h-full min-h-0 flex-col text-text-primary">
    <div className="flex flex-wrap items-center gap-3">
      <div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-text-quaternary"/><input value={draft} maxLength={120} onChange={(e)=>setDraft(e.target.value)} placeholder={t('mediaContent.searchPlaceholder')} aria-label={t('mediaContent.searchPlaceholder')} className={cn(fieldClass({fullWidth:false}),'w-72 pl-10')}/></div>
      <Button hierarchy="subordinate" variant="outlined" leadingIcon={<RefreshCw/>} onPress={()=>{setDraft('');setKeyword('');setPage(1);setSortBy('name');setDirection('asc');}}>{t('mediaContent.reset')}</Button>
      {auth.can('media.content.create')?<Button className="ml-auto" leadingIcon={<Plus/>} onPress={()=>setEditor('new')}>{t('mediaContent.createMedia')}</Button>:null}
    </div>
    <div className="mt-6 min-h-0 flex-1 overflow-auto"><table className="t3-table w-full min-w-[820px] table-fixed text-left text-body-s"><thead className="sticky top-0 z-10 bg-surface-primary text-text-quaternary"><tr className="border-b border-border-quaternary"><Sort label={t('mediaContent.columns.name')} field="name" {...{sortBy,direction,sort}}/><Sort label={t('mediaContent.columns.mediaType')} field="mediaType" {...{sortBy,direction,sort}}/><Sort label={t('mediaContent.columns.description')} field="description" {...{sortBy,direction,sort}}/><th className="w-20 px-4 py-4">{t('mediaContent.columns.edit')}</th><th className="w-20 px-4 py-4">{t('mediaContent.columns.delete')}</th></tr></thead><tbody>{data?.items.map((item)=><tr key={item.id} className="border-b border-border-quaternary"><td className="px-4 py-4 font-medium"><div className="truncate">{item.name}</div>{item.file_status==='missing'&&item.media_type!=='text'?<span className="text-body-xs text-status-warning">{t('mediaContent.missingFile')}</span>:null}</td><td className="px-4 py-4"><TypeBadge type={item.media_type}/></td><td className="px-4 py-4 text-text-secondary"><div className="line-clamp-2">{item.description||'—'}</div></td><td className="px-4 py-4">{auth.can('media.content.edit')?<IconButton label={t('mediaContent.editItem', { name: item.name })} hierarchy="subordinate" variant="standard" icon={<Pencil/>} onPress={()=>setEditor(item.id)}/>:null}</td><td className="px-4 py-4">{auth.can('media.content.delete')?<IconButton label={t('mediaContent.deleteItem', { name: item.name })} hierarchy="danger" variant="standard" icon={<Trash2/>} onPress={()=>setRemoving(item.id)}/>:null}</td></tr>)}</tbody></table>
      {loading?<State text={t('mediaContent.loading')}/>:error?<State text={t('mediaContent.loadFailedWithReason', { error })}/>:!data?.items.length?<State text={t('mediaContent.empty')}/>:null}
    </div>
    {data&&data.total>PAGE_SIZE?<Pagination className="pt-4" page={page} total={data.total} pageSize={PAGE_SIZE} onChange={setPage}/>:null}
    {editor?<MediaEditor id={editor==='new'?undefined:editor} onClose={()=>setEditor(null)} onSaved={()=>{setEditor(null);setNoticeKey(editor==='new'?'createdNotice':'updatedNotice');void load();}}/>:null}
    {removing?<DeleteDialog id={removing} onClose={()=>setRemoving(null)} onDeleted={(cleanupPending)=>{setRemoving(null);setNoticeKey(cleanupPending?'deletedCleanupPendingNotice':'deletedNotice');void load();}}/>:null}
    {noticeKey?<div role="status" className="fixed bottom-8 left-1/2 z-[250] -translate-x-1/2 rounded-xl bg-status-success-emphasis px-5 py-3 text-body-s text-text-primary shadow-2xl">{t(`mediaContent.${noticeKey}`)}</div>:null}
  </div>;
}

function Sort({label,field,sortBy,direction,sort}:{label:string;field:string;sortBy:string;direction:'asc'|'desc';sort:(field:string)=>void}) {
  const { t } = useTranslation();
  const active = sortBy === field;
  const ariaLabel = active
    ? t('mediaContent.sortByCurrent', { field: label, direction: direction === 'asc' ? t('mediaContent.sortAsc') : t('mediaContent.sortDesc') })
    : t('mediaContent.sortBy', { field: label });
  return <th className="px-4 py-4" aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}><Button hierarchy="subordinate" variant="text" aria-label={ariaLabel} onPress={()=>sort(field)} trailingIcon={<ArrowDownUp className={active?'text-text-theme':undefined}/>}>{label}</Button></th>;
}
function TypeBadge({type}:{type:MediaType|null}) {
  const { t } = useTranslation();
  const Icon=type==='audio'?FileAudio:type==='image'?FileImage:type==='video'?FileVideo:FileText;
  return <span className="inline-flex items-center gap-1.5 rounded-lg bg-link-standard-hover px-2.5 py-1"><Icon className="size-4"/>{type?t(`mediaContent.types.${type}`):t('mediaContent.types.unset')}</span>;
}
function State({text}:{text:string}) { return <div className="py-16 text-center text-text-quaternary">{text}</div>; }

function MediaEditor({id,onClose,onSaved}:{id?:string;onClose:()=>void;onSaved:()=>void}) {
  const { t } = useTranslation();
  const [item,setItem]=useState<MediaItem|null>(null),[name,setName]=useState(''),[description,setDescription]=useState(''),[type,setType]=useState<MediaType>('audio'),[text,setText]=useState(''),[file,setFile]=useState<File|null>(null),[progress,setProgress]=useState(0),[saving,setSaving]=useState(false),[error,setError]=useState(''),[loading,setLoading]=useState(Boolean(id));
  const input=useRef<HTMLInputElement>(null); const objectUrl=useMemo(()=>file?URL.createObjectURL(file):'',[file]);
  useEffect(()=>()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);},[objectUrl]);
  useEffect(()=>{if(!id)return; void getMedia(id).then((row)=>{setItem(row);setName(row.name);setDescription(row.description);setType(row.media_type??'audio');setText(row.text_content??'');}).catch((e)=>setError(e.message)).finally(()=>setLoading(false));},[id]);
  const chooseType=(next:MediaType)=>{if(next===type)return;setType(next);setFile(null);setText('');setError('');if(input.current)input.current.value='';};
  const valid=name.trim()&&description.trim()&&(type==='text'?text.trim():Boolean(file||item?.file&&item.media_type===type));
  const accept=type==='text'?undefined:ACCEPT[type];
  const choose=(candidate?:File)=>{if(!candidate)return;if(candidate.size>20*1024*1024){setError(t('mediaContent.fileTooLarge'));return;}setFile(candidate);setError('');};
  const submit=async()=>{if(!valid||saving)return;setSaving(true);setError('');setProgress(0);try{await saveMedia({id,name:name.trim(),description:description.trim(),mediaType:type,textContent:text,file,expectedUpdatedAt:item?.updated_at,onProgress:setProgress});onSaved();}catch(e){setError(e instanceof Error?e.message:t('mediaContent.saveFailed'));}finally{setSaving(false);}};
  const formatHint = type==='audio'?t('mediaContent.formatHintAudio'):type==='image'?t('mediaContent.formatHintImage'):t('mediaContent.formatHintVideo');
  return <Modal title={id?t('mediaContent.editMedia'):t('mediaContent.createMedia')} onClose={saving?undefined:onClose}><div className="space-y-5 px-7 py-6">{loading?<State text={t('mediaContent.loading')}/>:<>
    <Field label={t('mediaContent.columns.name')} count={`${name.length}/120`}><input value={name} maxLength={120} onChange={(e)=>setName(e.target.value)} className={fieldClass({ size: 'md', fullWidth: true })} placeholder={t('mediaContent.inputPlaceholder')}/></Field>
    <Field label={t('mediaContent.columns.description')} count={`${description.length}/500`}><textarea value={description} maxLength={500} onChange={(e)=>setDescription(e.target.value)} rows={2} className="w-full resize-none rounded-xl bg-surface-secondary px-4 py-3 outline-none focus:ring-1 focus:ring-border-theme" placeholder={t('mediaContent.inputPlaceholder')}/></Field>
    <RadioGroup legend={<><b className="text-status-error-emphasis">*</b> {t('mediaContent.columns.mediaType')}</>} value={type} onValueChange={(value)=>chooseType(value as MediaType)} options={(['audio','text','image','video'] as MediaType[]).map((value)=>({value,label:t(`mediaContent.types.${value}`)}))}/>
    {type==='text'?<Field label={t('mediaContent.mediaTextLabel')} count={`${text.length}/10000`}><textarea value={text} maxLength={10000} onChange={(e)=>setText(e.target.value)} rows={7} className="w-full resize-y rounded-xl bg-surface-secondary px-4 py-3 outline-none focus:ring-1 focus:ring-border-theme" placeholder={t('mediaContent.mediaTextPlaceholder')}/></Field>:<Field label={t('mediaContent.fileUploadLabel')}><input ref={input} type="file" accept={accept} className="hidden" onChange={(e)=>choose(e.target.files?.[0])}/>{file||item?.file&&item.media_type===type?<Attachment file={file} item={item} onRemove={()=>{setFile(null);if(input.current)input.current.value='';}} onChoose={()=>input.current?.click()} objectUrl={objectUrl}/>:<button type="button" onClick={()=>input.current?.click()} onDragOver={(e)=>e.preventDefault()} onDrop={(e:DragEvent)=>{e.preventDefault();choose(e.dataTransfer.files[0]);}} className="flex h-40 w-full flex-col items-center justify-center rounded-xl border border-dashed border-border-tertiary bg-surface-secondary text-text-secondary hover:border-border-theme"><Upload className="mb-3 size-10 text-text-theme"/>{t('mediaContent.dropzonePrompt')}<span className="mt-2 text-body-xs text-text-quaternary">{t('mediaContent.maxSizeHint', { formats: formatHint })}</span></button>}</Field>}
    {saving?<div><div className="mb-1 flex justify-between text-body-xs text-text-tertiary"><span>{t('mediaContent.uploading')}</span><span>{progress}%</span></div><div className="h-2 overflow-hidden rounded bg-surface-secondary"><div className="h-full bg-link-theme-filled transition-all" style={{width:`${progress}%`}}/></div></div>:null}
    {error?<div role="alert" className="flex items-center gap-2 rounded-xl bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis"><AlertTriangle className="size-4"/>{error}</div>:null}</>}</div><div className="sticky bottom-0 flex justify-end gap-3 border-t border-border-quaternary bg-surface-popup px-7 py-5"><Button hierarchy="subordinate" variant="tonal" disabled={saving} onPress={onClose}>{t('mediaContent.cancel')}</Button><Button disabled={!valid||saving||loading} onPress={()=>void submit()}>{id?t('mediaContent.save'):t('mediaContent.create')}</Button></div></Modal>;
}

function Attachment({file,item,onRemove,onChoose,objectUrl}:{file:File|null;item:MediaItem|null;onRemove:()=>void;onChoose:()=>void;objectUrl:string}) {
  const { t } = useTranslation();
  const name=file?.name??item?.file?.original_name??''; const size=file?.size??item?.file?.size_bytes??0; const src=file?objectUrl:item?.file?mediaContentUrl(item):''; const visual=file?.type.startsWith('image/')?'image':file?.type.startsWith('video/')?'video':item?.media_type;
  return <div className="space-y-3"><div className="flex items-center gap-3 rounded-xl bg-surface-secondary px-4 py-3"><span className="min-w-0 flex-1 truncate text-text-theme">{name}</span><span className="text-body-xs text-text-quaternary">{(size/1024/1024).toFixed(2)} MiB</span><Button variant="text" onPress={onChoose}>{t('mediaContent.reselect')}</Button>{file?<IconButton label={t('mediaContent.removeAttachment')} size="small" hierarchy="subordinate" variant="standard" icon={<X/>} onPress={onRemove}/>:null}</div>{src&&visual==='image'?<img src={src} alt={t('mediaContent.previewAlt')} className="max-h-44 rounded-lg object-contain"/>:src&&visual==='video'?<video src={src} controls className="max-h-48 w-full"/>:src?<audio src={src} controls className="w-full"/>:null}</div>;
}
function Field({label,count,children}:{label:string;count?:string;children:ReactNode}) { return <label className="block"><span className="mb-2 flex justify-between text-text-tertiary"><span><b className="text-status-error-emphasis">*</b> {label}</span>{count?<small>{count}</small>:null}</span>{children}</label>; }
function Modal({title,onClose,children}:{title:string;onClose?:()=>void;children:ReactNode}) { return <UiDialog title={title} onClose={onClose??(()=>{})} busy={!onClose} hideClose={!onClose} padded={false} widthClassName="max-w-3xl">{children}</UiDialog>; }

function DeleteDialog({id,onClose,onDeleted}:{id:string;onClose:()=>void;onDeleted:(cleanupPending:boolean)=>void}) {
  const { t } = useTranslation();
  const [impact,setImpact]=useState<DeleteImpact|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{void getDeleteImpact(id).then(setImpact).catch((e)=>setError(e.message));},[id]);
  const remove=async()=>{if(!impact?.allowed||busy)return;setBusy(true);try{const result=await deleteMedia(id,impact.updated_at);window.dispatchEvent(new Event('media-library:changed'));onDeleted(result.file_cleanup_pending);}catch(e){setError(e instanceof Error?e.message:t('mediaContent.deleteFailed'));setBusy(false);}};
  return <Modal title={t('mediaContent.deleteConfirmTitle')} onClose={busy?undefined:onClose}><div className="px-7 py-6"><Trash2 className="mb-5 size-10 text-status-error"/><p className="mb-4 text-headline-5">{impact?t('mediaContent.deleteConfirmHeading', { name: impact.name }):t('mediaContent.loadingImpact')}</p><ul className="list-disc space-y-2 pl-6 text-text-tertiary"><li>{t('mediaContent.deleteGroupImpactNote')}</li>{impact?.groups.map((g)=><li key={g.id}>{t('mediaContent.impactGroupItem', { name: g.name })}</li>)}{impact?.schedules.map((s)=><li key={s.id} className="text-status-error-emphasis">{t('mediaContent.impactScheduleBlocking', { name: s.name })}</li>)}</ul>{error?<p role="alert" className="mt-4 text-status-error-emphasis">{error}</p>:null}</div><div className="flex justify-end gap-3 border-t border-border-quaternary px-7 py-5"><Button hierarchy="subordinate" variant="tonal" disabled={busy} onPress={onClose}>{t('mediaContent.cancel')}</Button><Button hierarchy="danger" disabled={!impact?.allowed||busy} onPress={()=>void remove()}>{t('mediaContent.columns.delete')}</Button></div></Modal>;
}

export default MediaContentPage;
