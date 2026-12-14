import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import './ensureAuthLogsI18n';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowRightToLine,
  ArrowUp,
  Crosshair,
  WrapText,
} from 'lucide-react';
import type { TextWrapMode } from '../lib/textLayout';
import type { LabelPlacement } from '../features/map-editor/utils/facilityLabelStyle';
import { Button, IconButton, fieldClass, cn } from './ui';

type Props = {
  textWrap: TextWrapMode;
  onTextWrapChange: (value: TextWrapMode) => void;
  labelBoxWidthPx?: number;
  labelBoxHeightPx?: number;
  onLabelBoxWidthChange: (value: number | undefined) => void;
  onLabelBoxHeightChange: (value: number | undefined) => void;
  labelPlacement?: LabelPlacement;
  onLabelPlacementChange?: (value: LabelPlacement) => void;
  showPlacement?: boolean;
  disabled?: boolean;
};

function LayoutButton({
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

const PLACEMENT_ORDER: LabelPlacement[] = ['above', 'below', 'left', 'right', 'center'];

const PLACEMENT_ICONS: Record<LabelPlacement, ReactNode> = {
  above: <ArrowUp size={15} strokeWidth={2} />,
  below: <ArrowDown size={15} strokeWidth={2} />,
  left: <ArrowLeft size={15} strokeWidth={2} />,
  right: <ArrowRight size={15} strokeWidth={2} />,
  center: <Crosshair size={15} strokeWidth={2} />,
};

const PLACEMENT_LABEL_KEY: Record<LabelPlacement, string> = {
  above: 'datePicker.ui.placementAbove',
  below: 'datePicker.ui.placementBelow',
  left: 'datePicker.ui.placementLeft',
  right: 'datePicker.ui.placementRight',
  center: 'datePicker.ui.placementCenter',
};

export function TextLayoutControls({
  textWrap,
  onTextWrapChange,
  labelBoxWidthPx,
  labelBoxHeightPx,
  onLabelBoxWidthChange,
  onLabelBoxHeightChange,
  labelPlacement = 'center',
  onLabelPlacementChange,
  showPlacement = false,
  disabled = false,
}: Props) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <div>
        <p className="mb-1.5 text-caption-2 text-text-quaternary">{t('datePicker.ui.textArrangement')}</p>
        <div className="flex gap-1">
          <LayoutButton
            active={textWrap === 'single'}
            disabled={disabled}
            title={t('datePicker.ui.singleLineNoWrap')}
            onClick={() => onTextWrapChange('single')}
          >
            <ArrowRightToLine size={15} strokeWidth={2} />
          </LayoutButton>
          <LayoutButton
            active={textWrap === 'wrap'}
            disabled={disabled}
            title={t('datePicker.ui.autoWrap')}
            onClick={() => onTextWrapChange('wrap')}
          >
            <WrapText size={15} strokeWidth={2} />
          </LayoutButton>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="mb-1 block text-caption-2 text-text-quaternary">{t('datePicker.ui.labelWidthPx')}</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              min={16}
              max={960}
              step={1}
              disabled={disabled}
              value={labelBoxWidthPx ?? ''}
              placeholder={t('datePicker.ui.auto')}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (!raw) {
                  onLabelBoxWidthChange(undefined);
                  return;
                }
                const n = Number(raw);
                if (Number.isFinite(n)) onLabelBoxWidthChange(n);
              }}
              className={cn(fieldClass({ size: 'sm', fullWidth: true }), 'font-mono')}
            />
            <Button hierarchy="subordinate" variant="outlined" className="shrink-0" disabled={disabled} onPress={() => onLabelBoxWidthChange(undefined)}>{t('datePicker.ui.auto')}</Button>
          </div>
        </div>
        <div>
          <label className="mb-1 block text-caption-2 text-text-quaternary">{t('datePicker.ui.labelHeightPx')}</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              min={12}
              max={240}
              step={1}
              disabled={disabled}
              value={labelBoxHeightPx ?? ''}
              placeholder={t('datePicker.ui.auto')}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (!raw) {
                  onLabelBoxHeightChange(undefined);
                  return;
                }
                const n = Number(raw);
                if (Number.isFinite(n)) onLabelBoxHeightChange(n);
              }}
              className={cn(fieldClass({ size: 'sm', fullWidth: true }), 'font-mono')}
            />
            <Button hierarchy="subordinate" variant="outlined" className="shrink-0" disabled={disabled} onPress={() => onLabelBoxHeightChange(undefined)}>{t('datePicker.ui.auto')}</Button>
          </div>
        </div>
      </div>

      {showPlacement && onLabelPlacementChange ? (
        <div>
          <p className="mb-1.5 text-caption-2 text-text-quaternary">{t('datePicker.ui.namePlacement')}</p>
          <div className="flex flex-wrap gap-1">
            {PLACEMENT_ORDER.map((placement) => (
              <LayoutButton
                key={placement}
                active={labelPlacement === placement}
                disabled={disabled}
                title={t(PLACEMENT_LABEL_KEY[placement])}
                onClick={() => onLabelPlacementChange(placement)}
              >
                {PLACEMENT_ICONS[placement]}
              </LayoutButton>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
