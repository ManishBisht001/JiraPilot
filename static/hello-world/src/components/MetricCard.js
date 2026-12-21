import React from 'react';
import Icon from './Icon';

function MetricCard({ label, value, caption, icon, accent, incomplete = false }) {
    return (
        <article className={`metric-card${incomplete ? ' metric-card--incomplete' : ''}`}>
            <div className="metric-card__topline">
                <span className="metric-card__label">{label}</span>
                <span className={`metric-icon metric-icon--${accent}`}><Icon name={icon} size={18} /></span>
            </div>
            <div className="metric-card__value">{value}</div>
            <div className="metric-card__caption">{caption}</div>
        </article>
    );
}

export default MetricCard;
