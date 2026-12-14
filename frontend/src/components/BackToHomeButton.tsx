import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import './ensureAuthLogsI18n'
import { Button } from './ui'

type BackToHomeButtonProps = {
  onClick: () => void
  className?: string
}

/** 從各圖台返回首頁（模式選擇） */
export function BackToHomeButton({ onClick, className }: BackToHomeButtonProps) {
  const { t } = useTranslation()
  return (
    <Button
      hierarchy="subordinate"
      variant="outlined"
      leadingIcon={<ArrowLeft />}
      onPress={onClick}
      title={t('datePicker.ui.backToHome')}
      aria-label={t('datePicker.ui.backToHome')}
      className={className}
    >
      {t('datePicker.ui.home')}
    </Button>
  )
}
