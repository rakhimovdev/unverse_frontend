import React from 'react';
import './forms.css';

/**
 * Shared form field: label + control + optional hint/error text.
 *
 * Usage:
 *   <FormField id="title" label="Vazifa nomi" required>
 *       <input id="title" className="form-control" />
 *   </FormField>
 */
function FormField({ id, label, hint, error, required = false, className = '', children }) {
    const hintId = hint && id ? `${id}-hint` : undefined;
    const errorId = error && id ? `${id}-error` : undefined;

    return (
        <div className={`form-field${className ? ` ${className}` : ''}`}>
            {label ? (
                <label className="form-field__label" htmlFor={id}>
                    {label}
                    {required ? (
                        <span className="form-field__required" aria-hidden="true">*</span>
                    ) : null}
                </label>
            ) : null}
            <div className="form-field__control">{children}</div>
            {error ? (
                <p className="form-field__hint form-field__hint--error" id={errorId}>{error}</p>
            ) : hint ? (
                <p className="form-field__hint" id={hintId}>{hint}</p>
            ) : null}
        </div>
    );
}

export default FormField;
