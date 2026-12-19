import { Check, Minus } from 'lucide-react';

export type WizardStepNumber = 1 | 2 | 3 | 4 | 5 | 6;
export type StepVisualState = 'done' | 'current' | 'locked';

export interface StepBarItem {
  step: WizardStepNumber;
  label: string;
  state: StepVisualState;
  /** 走過但沒有執行（同版本不更新、不同步直接完成） */
  skipped?: boolean;
}

export function StepBar({
  items,
  viewingStep,
  targetUploadPercent,
  onSelectDoneStep,
}: {
  items: StepBarItem[];
  viewingStep: WizardStepNumber;
  targetUploadPercent?: number | null;
  onSelectDoneStep: (step: WizardStepNumber) => void;
}) {
  return (
    <nav
      aria-label="Steps"
      className="installer-step-bar"
      role="tablist"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item, index) => {
        const isViewing = viewingStep === item.step;
        const canClick = item.state === 'done' || item.state === 'current';
        const visualState: StepVisualState = isViewing
          ? 'current'
          : item.state === 'current'
            ? 'done'
            : item.state;
        const isLast = index === items.length - 1;
        const showThinUpload =
          item.step === 1 &&
          typeof targetUploadPercent === 'number' &&
          targetUploadPercent >= 0 &&
          targetUploadPercent < 100;
        return (
          <div
            key={item.step}
            role="tab"
            aria-selected={isViewing}
            aria-disabled={!canClick}
            data-state={visualState}
            data-complete={item.state === 'done' ? 'true' : undefined}
            tabIndex={canClick ? 0 : -1}
            className="installer-step"
            onClick={() => {
              if (canClick) {
                onSelectDoneStep(item.step);
              }
            }}
            onKeyDown={(ev) => {
              if ((ev.key === 'Enter' || ev.key === ' ') && canClick) {
                ev.preventDefault();
                onSelectDoneStep(item.step);
              }
            }}
          >
            <span className="installer-step-badge" aria-hidden>
              {item.state === 'done' && !isViewing ? (
                item.skipped ? (
                  <Minus className="size-4" />
                ) : (
                  <Check className="size-4" />
                )
              ) : (
                item.step
              )}
            </span>
            <span className="installer-step-label">{item.label}</span>
            {!isLast ? (
              <span className="installer-step-link" aria-hidden>
                <span />
              </span>
            ) : null}
            {showThinUpload ? (
              <span className="installer-step-upload-track" aria-hidden>
                <span
                  className="installer-step-upload-fill"
                  style={{
                    width: `${Math.max(2, Math.min(100, targetUploadPercent!))}%`,
                  }}
                />
              </span>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
