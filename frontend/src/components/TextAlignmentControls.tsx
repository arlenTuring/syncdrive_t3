import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import './ensureAuthLogsI18n';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
} from 'lucide-react';
import type {
  TextHorizontalAlign,
  TextVerticalAlign,
} from '../lib/textAlignment';
import { IconButton } from './ui';

type Props = {
  horizontal: TextHorizontalAlign;
  vertical: TextVerticalAlign;
  onHorizontalChange: (value: TextHorizontalAlign) => void;
  onVerticalChange: (value: TextVerticalAlign) => void;
  disabled?: boolean;
  horizontalLabel?: string;
  verticalLabel?: string;
};

function AlignButton({
  active,
  disabled,
  title,
  onClick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <IconButton
      size="small"
      hierarchy="subordinate"
      variant="outlined"
      pressed={active}
      disabled={disabled}
      onPress={onClick}
      title={title}
      label={title}
      icon={children}
    />
  );
}

export function TextAlignmentControls({
  horizontal,
  vertical,
  onHorizontalChange,
  onVerticalChange,
  disabled = false,
  horizontalLabel,
  verticalLabel,
}: Props) {
  const { t } = useTranslation();
  const resolvedHorizontalLabel = horizontalLabel ?? t('datePicker.ui.horizontalAlign');
  const resolvedVerticalLabel = verticalLabel ?? t('datePicker.ui.verticalAlign');
  return (
    <div className="space-y-2">
      <div>
        <p className="mb-1.5 text-caption-2 text-text-quaternary">{resolvedHorizontalLabel}</p>
        <div className="flex gap-1">
          <AlignButton
            active={horizontal === 'left'}
            disabled={disabled}
            title={t('datePicker.ui.alignLeft')}
            onClick={() => onHorizontalChange('left')}
          >
            <AlignLeft size={15} strokeWidth={2} />
          </AlignButton>
          <AlignButton
            active={horizontal === 'center'}
            disabled={disabled}
            title={t('datePicker.ui.alignCenter')}
            onClick={() => onHorizontalChange('center')}
          >
            <AlignCenter size={15} strokeWidth={2} />
          </AlignButton>
          <AlignButton
            active={horizontal === 'right'}
            disabled={disabled}
            title={t('datePicker.ui.alignRight')}
            onClick={() => onHorizontalChange('right')}
          >
            <AlignRight size={15} strokeWidth={2} />
          </AlignButton>
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-caption-2 text-text-quaternary">{resolvedVerticalLabel}</p>
        <div className="flex gap-1">
          <AlignButton
            active={vertical === 'top'}
            disabled={disabled}
            title={t('datePicker.ui.alignTop')}
            onClick={() => onVerticalChange('top')}
          >
            <AlignVerticalJustifyStart size={15} strokeWidth={2} />
          </AlignButton>
          <AlignButton
            active={vertical === 'center'}
            disabled={disabled}
            title={t('datePicker.ui.alignCenter')}
            onClick={() => onVerticalChange('center')}
          >
            <AlignVerticalJustifyCenter size={15} strokeWidth={2} />
          </AlignButton>
          <AlignButton
            active={vertical === 'bottom'}
            disabled={disabled}
            title={t('datePicker.ui.alignBottom')}
            onClick={() => onVerticalChange('bottom')}
          >
            <AlignVerticalJustifyEnd size={15} strokeWidth={2} />
          </AlignButton>
        </div>
      </div>
    </div>
  );
}
