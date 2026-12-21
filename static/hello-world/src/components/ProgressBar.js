import React from 'react';

function ProgressBar({ value, tone = 'blue', label }) {
    const safeValue = Math.max(0, Math.min(100, Number(value) || 0));

    return (
        <div
            className={`progress-track progress-track--${tone}`}
            role="progressbar"
            aria-label={label}
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={safeValue}
        >
            <span className="progress-fill" style={{ width: `${safeValue}%` }} />
        </div>
    );
}

export default ProgressBar;
