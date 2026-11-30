import { useId } from 'react'
import type { InputHTMLAttributes } from 'react'
import './ui.css'

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  error?: string
  hint?: string
  label: string
}

export function TextField({
  className,
  error,
  hint,
  id,
  label,
  ...props
}: TextFieldProps) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const descriptionId = error || hint ? `${inputId}-description` : undefined
  const classes = ['ui-field__input', className].filter(Boolean).join(' ')

  return (
    <div className="ui-field">
      <label className="ui-field__label" htmlFor={inputId}>
        {label}
      </label>
      <input
        aria-describedby={descriptionId}
        aria-invalid={Boolean(error)}
        className={classes}
        id={inputId}
        {...props}
      />
      {error ? (
        <span className="ui-field__message ui-field__message--error" id={descriptionId}>
          {error}
        </span>
      ) : null}
      {!error && hint ? (
        <span className="ui-field__message" id={descriptionId}>
          {hint}
        </span>
      ) : null}
    </div>
  )
}
