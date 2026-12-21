import React from 'react';
import Icon from './Icon';

function StatePanel({ variant, title, message, actionLabel, onAction }) {
    const iconName = variant === 'error' ? 'alert' : variant === 'loading' ? 'clock' : 'projects';

    return (
        <div className={`state-panel state-panel--${variant}`} role={variant === 'error' ? 'alert' : 'status'}>
            <div className={`state-panel__icon state-panel__icon--${variant}`}>
                {variant === 'loading' ? <span className="loading-spinner" /> : <Icon name={iconName} size={20} />}
            </div>
            <div className="state-panel__copy">
                <h2>{title}</h2>
                <p>{message}</p>
                {actionLabel && onAction && (
                    <button className="state-action" type="button" onClick={onAction}>{actionLabel}</button>
                )}
            </div>
        </div>
    );
}

export default StatePanel;
