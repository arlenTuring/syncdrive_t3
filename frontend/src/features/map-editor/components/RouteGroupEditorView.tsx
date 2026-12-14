import { ChevronLeft, Save } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '../../../components/ui';

export type RouteGroupDraft = {
  groupId: string | null
  displayName: string
}

type Props = {
  draft: RouteGroupDraft
  editMode: boolean
  onBack: () => void
  onSave: () => void
  onNameChange: (name: string) => void
}

export function RouteGroupEditorView({
  draft,
  editMode,
  onBack,
  onSave,
  onNameChange,
}: Props) {
  const { t } = useTranslation()
  const canSave = draft.displayName.trim().length > 0

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Button hierarchy="subordinate" variant="outlined" className="shrink-0" leadingIcon={<ChevronLeft />} onPress={onBack}>{t('mapFenceExt.routeGroupEditor.backToList')}</Button>

      <p className="text-body-xs-bold text-text-primary">
        {draft.groupId ? t('mapFenceExt.routeGroupEditor.editGroup') : t('mapFenceExt.routeGroupEditor.addGroup')}
      </p>

      <div>
        <label className="mb-1 block text-caption-2 text-text-tertiary">
          {t('mapFenceExt.routeGroupEditor.groupName')} <span className="text-status-error-emphasis">*</span>
        </label>
        <input
          type="text"
          value={draft.displayName}
          onChange={(e) => onNameChange(e.target.value)}
          disabled={!editMode}
          placeholder={t('mapFenceExt.routeGroupEditor.placeholder')}
          className="w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1.5 text-body-xs text-text-primary placeholder:text-text-quaternary focus:border-border-theme-light focus:outline-none disabled:opacity-60"
        />
      </div>

      {editMode ? (
        <div className="mt-auto flex shrink-0 flex-wrap gap-1.5 border-t border-border-quaternary pt-2">
          <Button hierarchy="subordinate" variant="outlined" className="w-full" leadingIcon={<Save />} onPress={onSave} disabled={!canSave}>{t('mapFenceExt.routeGroupEditor.saveGroup')}</Button>
        </div>
      ) : null}
    </div>
  )
}
