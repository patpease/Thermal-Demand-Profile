/**
 * A number typed in display units and stored canonical SI (Thermal Network
 * Studio's NumberField). The unit is printed on the field: an entry box with
 * no unit is how Heat Balance Studio's 80 × 60 ft became 4,800 m².
 *
 * Holds its own text while typing, so a half-typed "1." is not rewritten
 * under the cursor; commits every value that parses and is in range, and
 * marks the rest `aria-invalid` rather than storing them. An emptied
 * nullable field commits null: missing, never a guess.
 */
import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';

import { fromDisplay, LABELS, toDisplay } from '../model/units';
import type { Quantity, UnitSystem } from '../model/units';

/** A conversion that is not one of units.ts's quantities: %, or R from U. */
export interface Display {
  readonly to: (si: number) => number;
  readonly from: (shown: number) => number;
  readonly unit: string;
}

export const PERCENT: Display = { to: (v) => v * 100, from: (v) => v / 100, unit: '%' };

export interface NumberFieldProps {
  readonly label: string;
  readonly note?: string | undefined;
  /** Canonical SI; null shows an empty, required field. */
  readonly value: number | null;
  readonly onChange: (si: number | null) => void;
  readonly units: UnitSystem;
  readonly quantity?: Quantity | undefined;
  readonly display?: Display | undefined;
  /** Canonical SI limits. */
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  readonly integer?: boolean | undefined;
  /** Beside the field: the source chip. */
  readonly chip?: ReactNode;
}

const toShown = (p: NumberFieldProps, si: number) => (p.display ? p.display.to(si) : p.quantity ? toDisplay(p.quantity, si, p.units) : si);
const toSi = (p: NumberFieldProps, shown: number) => (p.display ? p.display.from(shown) : p.quantity ? fromDisplay(p.quantity, shown, p.units) : shown);

/** Three significant figures, more for big numbers, no thousands separators (it is an input). */
function text(p: NumberFieldProps): string {
  if (p.value === null) return '';
  const v = toShown(p, p.value);
  if (p.integer) return String(Math.round(v));
  if (v === 0) return '0';
  const digits = Math.max(0, 2 - Math.floor(Math.log10(Math.abs(v))));
  return String(Number(v.toFixed(Math.min(digits, 6))));
}

export function NumberField(props: NumberFieldProps) {
  const id = useId();
  const noteId = useId();
  const [value, setValue] = useState(() => text(props));
  const [invalid, setInvalid] = useState(false);

  // Follow the value when it changes from outside (a unit switch, a reset) —
  // but not in answer to our own commit, which would reformat the typing.
  const external = text(props);
  useEffect(() => {
    setValue((t) => {
      if (props.value === null) return t.trim() === '' ? t : '';
      const n = Number(t);
      if (t.trim() === '' || !Number.isFinite(n)) return external;
      const same = toSi(props, n);
      return Math.abs(same - props.value) <= 1e-9 * Math.max(1, Math.abs(props.value)) ? t : external;
    });
  }, [external, props.value, props.units]);

  const commit = (t: string) => {
    setValue(t);
    if (t.trim() === '') {
      setInvalid(false);
      return props.onChange(null);
    }
    const n = Number(t);
    if (!Number.isFinite(n)) return setInvalid(true);
    const si = toSi(props, n);
    const ok =
      (props.min === undefined || si >= props.min - 1e-9) && (props.max === undefined || si <= props.max + 1e-9) && (!props.integer || Number.isInteger(n));
    setInvalid(!ok);
    if (ok) props.onChange(si);
  };

  const unit = props.display ? props.display.unit : props.quantity ? LABELS[props.units][props.quantity] : '';
  return (
    <div className="field">
      <label htmlFor={id} className="field-label">
        <span>{props.label}</span>
        {props.note && (
          <span className="field-note" id={noteId}>
            {props.note}
          </span>
        )}
      </label>
      <div className="field-control">
        <input
          id={id}
          className="field-input"
          inputMode="decimal"
          value={value}
          aria-invalid={invalid || undefined}
          aria-describedby={props.note ? noteId : undefined}
          aria-required={props.value === null || undefined}
          onChange={(e) => commit(e.target.value)}
          onBlur={() => {
            if (!invalid && props.value !== null) setValue(external);
          }}
        />
        <span className="field-unit">{unit}</span>
      </div>
      {props.chip}
    </div>
  );
}
