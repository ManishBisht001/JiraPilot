import React from 'react';
import MetricCard from './MetricCard';
import StatePanel from './StatePanel';
import useElementWidth from '../hooks/useElementWidth';

const CHART_WIDTH = 720;
const CHART_HEIGHT = 270;
const PADDING = { top: 28, right: 18, bottom: 48, left: 48 };

function formatMetric(metric) {
    if (!metric || metric.value == null) return 'Unavailable';
    return metric.complete ? metric.value.toLocaleString() : `≥${metric.value.toLocaleString()}`;
}

function getChartGeometry(points, chartWidth) {
    const plotWidth = chartWidth - PADDING.left - PADDING.right;
    const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;
    const maximum = Math.max(1, ...points.map((point) => point.count));
    const slotWidth = plotWidth / Math.max(points.length, 1);
    const barWidth = Math.min(54, slotWidth * 0.58);
    const y = (count) => PADDING.top + ((maximum - count) / maximum) * plotHeight;

    return { plotHeight, maximum, slotWidth, barWidth, y };
}

function CompletionTrend({ trend }) {
    const [chartRef, measuredWidth] = useElementWidth(CHART_WIDTH);
    const chartWidth = Math.max(280, measuredWidth);
    if (!trend || trend.status !== 'ready') {
        const partial = trend?.status === 'partial';
        return (
            <div className="project-trend-state">
                <StatePanel
                    variant={partial ? 'error' : 'empty'}
                    title={partial ? 'Resolution date distribution is incomplete' : 'Resolution date distribution unavailable'}
                    message={trend?.message || 'Jira did not return enough verified resolution dates to build this distribution.'}
                />
            </div>
        );
    }

    const points = trend.points || [];
    const geometry = getChartGeometry(points, chartWidth);
    const ticks = [...new Set([geometry.maximum, Math.floor(geometry.maximum / 2), 0])];

    return (
        <div className="project-trend">
            <div className="project-trend__heading">
                <div>
                    <h3>Resolution dates for current Done issues</h3>
                    <p>Current Done issues grouped by Jira resolution month over the last six calendar months. Reopened issues are not included.</p>
                </div>
                <span className="trend-badge">Verified cohort</span>
            </div>
            <div className="project-trend__chart-wrap" ref={chartRef}>
                <svg
                    className="project-trend__chart"
                    viewBox={`0 0 ${chartWidth} ${CHART_HEIGHT}`}
                    role="img"
                    aria-label={`Resolution dates for current Done issues across six calendar months: ${points.map((point) => `${point.label} ${point.count}`).join(', ')}`}
                >
                    {ticks.map((tick) => (
                        <g key={`completion-tick-${tick}`}>
                            <line className="project-trend__gridline" x1={PADDING.left} x2={chartWidth - PADDING.right} y1={geometry.y(tick)} y2={geometry.y(tick)} />
                            <text className="project-trend__axis-label" x={PADDING.left - 9} y={geometry.y(tick) + 3} textAnchor="end">{tick}</text>
                        </g>
                    ))}
                    <line className="project-trend__axis" x1={PADDING.left} x2={PADDING.left} y1={PADDING.top} y2={PADDING.top + geometry.plotHeight} />
                    <line className="project-trend__axis" x1={PADDING.left} x2={chartWidth - PADDING.right} y1={PADDING.top + geometry.plotHeight} y2={PADDING.top + geometry.plotHeight} />
                    <text className="project-trend__axis-title" x={PADDING.left} y={15}>Current Done issues resolved</text>
                    {points.map((point, index) => {
                        const x = PADDING.left + index * geometry.slotWidth + (geometry.slotWidth - geometry.barWidth) / 2;
                        const top = geometry.y(point.count);
                        const baseline = PADDING.top + geometry.plotHeight;
                        return (
                            <g key={point.key}>
                                <rect className="project-trend__bar" x={x} y={top} width={geometry.barWidth} height={Math.max(0, baseline - top)} rx="4" style={{ '--bar-delay': `${index * 55}ms` }}>
                                    <title>{`${point.label}: ${point.count} current Done issues resolved`}</title>
                                </rect>
                                <text className="project-trend__value" x={x + geometry.barWidth / 2} y={top - 7} textAnchor="middle">{point.count}</text>
                                <text className="project-trend__axis-label" x={x + geometry.barWidth / 2} y={CHART_HEIGHT - 21} textAnchor="middle">{point.label}</text>
                            </g>
                        );
                    })}
                </svg>
            </div>
            <table className="visually-hidden">
                <caption>Verified monthly resolution dates for issues currently in Done</caption>
                <thead><tr><th scope="col">Month</th><th scope="col">Issues resolved</th></tr></thead>
                <tbody>{points.map((point) => <tr key={point.key}><th scope="row">{point.label}</th><td>{point.count}</td></tr>)}</tbody>
            </table>
        </div>
    );
}

function ProjectAnalytics({ metrics, completionTrend, projectName }) {
    return (
        <section className="panel project-analytics">
            <div className="panel-heading">
                <div>
                    <p className="eyebrow">{projectName || 'ALL PROJECTS'}</p>
                    <h2>Project analytics</h2>
                </div>
                <span className="analytics-scope-note">Visible Jira issues</span>
            </div>

            <div className="analytics-metric-grid" aria-label={`${projectName || 'All projects'} metrics`}>
                <MetricCard label="Total issues" value={formatMetric(metrics.total)} caption={metrics.total.complete ? 'All visible issues in scope' : 'Visible total; partial results are marked'} icon="layers" accent="blue" incomplete={!metrics.total.complete} />
                <MetricCard label="Unresolved issues" value={formatMetric(metrics.open)} caption="Issues with no Jira resolution; may overlap with Done-category issues" icon="layers" accent="violet" incomplete={!metrics.open.complete} />
                <MetricCard label="Completed issues" value={formatMetric(metrics.completed)} caption="Current Done status category" icon="check" accent="green" incomplete={!metrics.completed.complete} />
                <MetricCard label="Overdue issues" value={formatMetric(metrics.overdue)} caption="Unresolved; due before today" icon="alert" accent="rose" incomplete={!metrics.overdue.complete} />
                <MetricCard label="Due soon" value={formatMetric(metrics.dueSoon)} caption="Unresolved; due today through 7 days" icon="calendar" accent="amber" incomplete={!metrics.dueSoon.complete} />
            </div>

            <CompletionTrend trend={completionTrend} />
        </section>
    );
}

export default ProjectAnalytics;
