import React from 'react';
import StatePanel from './StatePanel';
import useElementWidth from '../hooks/useElementWidth';

const CHART_WIDTH = 720;
const CHART_HEIGHT = 300;
const PADDING = { top: 24, right: 22, bottom: 44, left: 48 };

function formatDate(value, includeTime = false) {
    return new Intl.DateTimeFormat(undefined, {
        month: 'short',
        day: 'numeric',
        ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {})
    }).format(new Date(value));
}

function getChartGeometry(points, sprintStart, asOf, chartWidth) {
    const plotWidth = chartWidth - PADDING.left - PADDING.right;
    const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;
    const timeRange = Math.max(1, asOf - sprintStart);
    const maxRemaining = Math.max(0, ...points.map((point) => point.remaining));
    const yDomain = Math.max(1, maxRemaining);
    const x = (timestamp) => PADDING.left + ((timestamp - sprintStart) / timeRange) * plotWidth;
    const y = (remaining) => PADDING.top + ((yDomain - remaining) / yDomain) * plotHeight;
    const path = points.reduce((value, point, index) => {
        const pointX = x(point.timestamp);
        const pointY = y(point.remaining);
        if (index === 0) return `M ${pointX} ${pointY}`;
        const previous = points[index - 1];
        return `${value} L ${pointX} ${y(previous.remaining)} L ${pointX} ${pointY}`;
    }, '');

    return {
        plotWidth,
        plotHeight,
        maxRemaining,
        x,
        y,
        path,
        xTicks: [sprintStart, sprintStart + (asOf - sprintStart) / 2, asOf]
    };
}

function SprintBurndownChart({ status, data, error, boardName, sprintName, onRetry }) {
    const [chartRef, measuredWidth] = useElementWidth(CHART_WIDTH);
    const chartWidth = Math.max(280, measuredWidth);
    return (
        <section className="panel burndown-panel">
            <div className="panel-heading">
                <div>
                    <p className="eyebrow">{boardName || 'SCRUM BOARD'}{sprintName ? ` · ${sprintName}` : ''}</p>
                    <h2>Sprint burndown</h2>
                </div>
                {status === 'ready' && <span className="burndown-badge">Jira history</span>}
            </div>

            {(status === 'idle' || status === 'loading') && (
                <StatePanel variant="loading" title="Loading sprint history" message="Reading visible issue changelogs and status categories." />
            )}
            {status === 'partial' && (
                <StatePanel
                    variant="error"
                    title="Partial sprint history"
                    message={error || 'Jira did not return the complete issue history needed for a reliable burndown.'}
                    actionLabel="Retry"
                    onAction={onRetry}
                />
            )}
            {status === 'error' && (
                <StatePanel
                    variant="error"
                    title="Sprint history could not be loaded"
                    message={error || 'Jira did not return the required history.'}
                    actionLabel="Retry"
                    onAction={onRetry}
                />
            )}
            {status === 'unavailable' && (
                <StatePanel
                    variant="empty"
                    title="Burndown unavailable"
                    message={error || 'The available Jira history is not enough to verify a burndown.'}
                />
            )}
            {status === 'not-started' && (
                <StatePanel variant="empty" title="Sprint has not started" message="JiraPilot will show verified remaining-issue values after the sprint begins." />
            )}
            {status === 'empty' && (
                <StatePanel variant="empty" title="No visible issues" message="Jira returned no visible issues for this sprint, so there is no burndown to plot." />
            )}

            {status === 'ready' && data && (
                <>
                    <p className="burndown-caption">
                        Remaining visible issues, reconstructed from complete Jira status and sprint membership history.
                    </p>
                    <div className="burndown-chart-wrap" ref={chartRef}>
                        <svg
                            className="burndown-chart"
                            viewBox={`0 0 ${chartWidth} ${CHART_HEIGHT}`}
                            role="img"
                            aria-label={`Sprint burndown for ${sprintName || 'selected sprint'} with ${data.points.length} verified points`}
                        >
                            <title>{`Sprint burndown: ${data.points.length} verified points`}</title>
                            {(() => {
                                const geometry = getChartGeometry(data.points, data.sprintStart, data.asOf, chartWidth);
                                const yTicks = geometry.maxRemaining === 0
                                    ? [0]
                                    : [...new Set([geometry.maxRemaining, Math.floor(geometry.maxRemaining / 2), 0])];

                                return (
                                    <>
                                        {yTicks.map((tick) => (
                                            <g key={`y-${tick}`}>
                                                <line
                                                    className="burndown-gridline"
                                                    x1={PADDING.left}
                                                    x2={chartWidth - PADDING.right}
                                                    y1={geometry.y(tick)}
                                                    y2={geometry.y(tick)}
                                                />
                                                <text className="burndown-axis-label" x={PADDING.left - 10} y={geometry.y(tick) + 3} textAnchor="end">{tick}</text>
                                            </g>
                                        ))}
                                        <line
                                            className="burndown-axis"
                                            x1={PADDING.left}
                                            x2={PADDING.left}
                                            y1={PADDING.top}
                                            y2={PADDING.top + geometry.plotHeight}
                                        />
                                        <line
                                            className="burndown-axis"
                                            x1={PADDING.left}
                                            x2={chartWidth - PADDING.right}
                                            y1={PADDING.top + geometry.plotHeight}
                                            y2={PADDING.top + geometry.plotHeight}
                                        />
                                        <text className="burndown-axis-title" x={PADDING.left} y={13}>Remaining issues</text>
                                        <path className="burndown-line" d={geometry.path} />
                                        {data.points.map((point) => (
                                            <circle
                                                className="burndown-point"
                                                cx={geometry.x(point.timestamp)}
                                                cy={geometry.y(point.remaining)}
                                                r="4"
                                                key={`${point.timestamp}-${point.remaining}`}
                                            >
                                                <title>{`${formatDate(point.timestamp, true)} · ${point.remaining} remaining issues`}</title>
                                            </circle>
                                        ))}
                                        {geometry.xTicks.map((tick, index) => (
                                            <text
                                                className="burndown-axis-label"
                                                x={geometry.x(tick)}
                                                y={CHART_HEIGHT - 15}
                                                textAnchor={index === 0 ? 'start' : index === geometry.xTicks.length - 1 ? 'end' : 'middle'}
                                                key={`${tick}-${index}`}
                                            >
                                                {formatDate(tick)}
                                            </text>
                                        ))}
                                    </>
                                );
                            })()}
                        </svg>
                    </div>
                    <p className="burndown-summary">
                        {data.issueCount} visible issues · {data.remaining} remaining as of {formatDate(data.asOf, true)}
                    </p>
                    <details className="burndown-point-details">
                        <summary>View verified dates and values</summary>
                        <ul>
                            {data.points.map((point) => (
                                <li key={`${point.timestamp}-${point.remaining}`}>
                                    <time dateTime={new Date(point.timestamp).toISOString()}>{formatDate(point.timestamp, true)}</time>
                                    <strong>{point.remaining} remaining</strong>
                                </li>
                            ))}
                        </ul>
                    </details>
                </>
            )}
        </section>
    );
}

export default SprintBurndownChart;
