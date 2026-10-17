/**
 * The phone's inputs (PLAN §9, docs/mockups/png/phone-inputs.png): a bottom
 * sheet over the results, one group per step, the steps as pills that tick
 * when a group is complete, Back and Next at the foot, "See results" at the
 * top. A modal dialog: Escape closes it, focus goes in and comes back.
 */
import { useEffect, useRef, useState } from 'react';

import { ACTIONS as A } from '../config/copy';
import type { UnitSystem } from '../model/units';
import { InputRail, STEPS, stepDone } from './InputRail';
import type { Workspace } from './useWorkspace';

export function InputSheet({ w, units, onClose }: { w: Workspace; units: UnitSystem; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    heading.current?.focus();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    // The page behind does not scroll while the sheet is up (CSSOM, not a style attribute).
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = before;
      opener?.focus?.();
    };
  }, [onClose]);
  useEffect(() => {
    body.current?.scrollTo?.({ top: 0 });
  }, [step]);
  const prev = step > 0 ? STEPS[step - 1]! : null;
  const next = step < STEPS.length - 1 ? STEPS[step + 1]! : null;
  return (
    <div className="sheet-backdrop">
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
        <div className="sheet-grip" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id="sheet-title" className="display" tabIndex={-1} ref={heading}>
            {A.inputs}
          </h2>
          <button type="button" className="btn btn-dark" onClick={onClose}>
            {A.seeResults}
          </button>
        </div>
        <nav className="sheet-steps" aria-label={A.inputs}>
          {STEPS.map((s, i) => (
            <button key={s.id} type="button" className="step-pill" aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}>
              {s.label}
              {stepDone(w, i) ? ' ✓' : ''}
            </button>
          ))}
        </nav>
        <p className="visually-hidden" aria-live="polite">
          {A.step(step + 1, STEPS.length)}
        </p>
        <div className="sheet-body" ref={body}>
          <InputRail w={w} units={units} step={step} />
        </div>
        <div className="sheet-foot">
          {prev ? (
            <button type="button" className="btn" onClick={() => setStep(step - 1)}>
              {A.back(prev.label)}
            </button>
          ) : (
            <span />
          )}
          {next ? (
            <button type="button" className="btn btn-primary" onClick={() => setStep(step + 1)}>
              {A.next(next.label)}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={onClose}>
              {A.seeResults}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
