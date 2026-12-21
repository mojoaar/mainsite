import { cloneElement, Fragment, isValidElement, type ReactNode } from 'react';

type AriaFieldProps = {
  'aria-describedby'?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
};

export function FormField({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null]
    .filter(Boolean)
    .join(' ');
  const controlProps: Partial<AriaFieldProps> = {};
  if (describedBy) {
    const existing = isValidElement<AriaFieldProps>(children)
      ? children.props['aria-describedby']
      : undefined;
    controlProps['aria-describedby'] = [existing, describedBy]
      .filter(Boolean)
      .join(' ');
  }
  if (error) controlProps['aria-invalid'] = true;
  const control =
    isValidElement<AriaFieldProps>(children) &&
    children.type !== Fragment &&
    Object.keys(controlProps).length > 0
      ? cloneElement(children, controlProps)
      : children;

  return (
    <div className="admin-field">
      <label className="admin-label" htmlFor={id}>
        {label}
      </label>
      {control}
      {hint && (
        <p className="admin-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="admin-field-error" id={`${id}-error`} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
