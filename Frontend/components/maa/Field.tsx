import * as React from 'react';

/**
 * MaaField — a real <label> + <input> pair.
 *
 * SCREEN_EXTRACTION.md §11 is unambiguous about this: the login, payment and
 * settings "fields" in the prototype are styled placeholder-text <div>s, not
 * form controls, and must be rebuilt as real inputs "regardless of visual
 * fidelity". So this component always renders a genuine labelled control.
 *
 * The label is visible by default because a placeholder is not a label — it
 * disappears on input and is skipped by some screen readers. `labelHidden`
 * exists for the few places the design truly has no visible label, and even
 * then the label element is still rendered for assistive tech.
 */
let autoId = 0;
function useFieldId(explicit?: string) {
  const reactId = React.useId();
  return explicit ?? `maa-field-${reactId || ++autoId}`;
}

export interface MaaFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'className' | 'id'> {
  label: string;
  labelHidden?: boolean;
  /** Validation/help text rendered under the control and wired via aria-describedby. */
  hint?: string;
  error?: string;
  id?: string;
  className?: string;
  inputClassName?: string;
}

export function MaaField({
  label,
  labelHidden = false,
  hint,
  error,
  id,
  className = '',
  inputClassName = '',
  required,
  ...rest
}: MaaFieldProps) {
  const fieldId = useFieldId(id);
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <label
        htmlFor={fieldId}
        className={
          labelHidden
            ? 'sr-only'
            : 'font-mono text-[10px] uppercase tracking-[0.16em] text-maa-55'
        }
      >
        {label}
        {required ? (
          <span className="text-maa-accent-label" aria-hidden="true">
            {' '}
            *
          </span>
        ) : null}
      </label>

      <input
        id={fieldId}
        required={required}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
        className={`maa-field px-3.5 py-3 text-sm outline-none ${inputClassName}`}
        {...rest}
      />

      {hint && !error ? (
        <p id={hintId} className="text-[11px] text-maa-45">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-[11px] text-maa-warning">
          {error}
        </p>
      ) : null}
    </div>
  );
}
