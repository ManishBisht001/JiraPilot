import React from 'react';
import StatePanel from './StatePanel';
import useElementWidth from '../hooks/useElementWidth';

const CHART_WIDTH = 760;
const CHART_HEIGHT = 292;
const PADDING = { top: 26, right: 20, bottom: 58, left: 48 };

function formatDate(value) {
    if (!value || !Number.isFinite(Date.parse(value))) return 'Unavailable';
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value));
}

function formatCount(row) {
    if (row.completedCount == null) return 'Unavailable';
    if (row.countComplete) return row.completedCount.toLocaleString();
    return row.countPartial ? `≥${row.completedCount.toLocaleString()}` : 'Unavailable';
}

function getChartGeometry(rows, average, chartWidth) {
    const plotWidth = chartWidth - PADDING.left - PADDING.right;
    const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;
    const maximum = Math.max(1, average || 0, ...rows.map((row) => row.completedCount));
    const y = (value) => PADDING.top + ((maximum - value) / maximum) * plotHeight;
    const slotWidth = rows.length ? plotWidth / rows.length : plotWidth;
    const barWidth = Math.min(38, slotWidth * 0.58);

    return { plotWidth, plotHeight, maximum, y, slotWidth, barWidth };
}

function TeamVelocity({ status, data, boardName, onRetry }) {
    const [chartRef, measuredWidth] = useElementWidth(CHART_WIDTH);
    const chartWidth = Math.max(280, measuredWidth);
    return (
        <section className="panel team-velocity-panel">
            <div className="panel-heading">
                <div>
                    <p className="eyebrow">{boardName || 'SELECTED SCRUM BOARD'}</p>
                    <h2>Team velocity</h2>
                </div>
                {data && <span className="panel-count">{data.rows.length} closed {data.rows.length === 1 ? 'sprint' : 'sprints'}</span>}
            </div>

            {(status === 'idle' || status === 'loading') && (
                <StatePanel variant="loading" title="Loading closed sprints" message="Reading visible issues from each closed sprint on this board." />
            )}
            {status === 'error' && (
                <StatePanel variant="error" title="Team velocity could not be loaded" message="Jira did not return the closed sprint data needed for this board." actionLabel="Retry" onAction={onRetry} />
            )}
            {status === 'empty' && (
                <StatePanel variant="empty" title="No closed sprints" message="This Scrum board has no closed sprints available to calculate velocity." />
            )}

            {data && !['idle', 'loading', 'empty'].includes(status) && (
                <>
                    <div className="velocity-summary">
                        <div className="velocity-average">
                            <span>Average completed issues</span>
                            <strong>{data.average == null ? 'Unavailable' : data.average.toFixed(1)}</strong>
                            <small>
                                {data.averageSampleCount === data.averageRequestedCount
                                    ? 'Six most recent verified closed sprints'
                                    : `${data.averageSampleCount} of ${data.averageRequestedCount} verified sprints`}
                            </small>
                        </div>
                        <p className="velocity-definition">
                            Counted as visible sprint issues whose current Jira status category is Done. The average uses only sprints with complete issue pages and verifiable close dates.
                        </p>
                    </div>

                    {data.message && (
                        <p className={`velocity-notice${!data.sprintListComplete ? ' velocity-notice--attention' : ''}`} role="status">
                            {data.message}
                        </p>
                    )}

                    {status === 'partial' && !data.rows.length && (
                        <StatePanel variant="error" title="Closed sprint history is incomplete" message="No sprint counts are available from the partial board history." actionLabel="Retry" onAction={onRetry} />
                    )}

                    {data.rows.some((row) => row.countComplete && row.dateComplete) && (
                        <div className="velocity-chart-wrap" ref={chartRef}>
                            <h3>Verified completed issues by sprint</h3>
                            <p className="velocity-chart-caption">Most recent verified sprints, ordered by close date.</p>
                            <svg
                                className={`velocity-chart${chartWidth < 520 ? ' velocity-chart--compact' : ''}`}
                                viewBox={`0 0 ${chartWidth} ${CHART_HEIGHT}`}
                                role="img"
                                aria-label={`Completed visible issues for ${Math.min(12, data.rows.filter((row) => row.countComplete && row.dateComplete).length)} recent verified closed sprints`}
                            >
                                {(() => {
                                    const rows = data.rows.filter((row) => row.countComplete && row.dateComplete).slice(0, 12).reverse();
                                    const geometry = getChartGeometry(rows, data.average, chartWidth);
                                    const ticks = [...new Set([geometry.maximum, Math.floor(geometry.maximum / 2), 0])];
                                    const labelLength = chartWidth < 360 ? 3 : chartWidth < 520 ? 5 : 11;

                                    return (
                                        <>
                                            {ticks.map((tick) => (
                                                <g key={`velocity-tick-${tick}`}>
                                                    <line className="velocity-gridline" x1={PADDING.left} x2={chartWidth - PADDING.right} y1={geometry.y(tick)} y2={geometry.y(tick)} />
                                                    <text className="velocity-axis-label" x={PADDING.left - 9} y={geometry.y(tick) + 3} textAnchor="end">{tick}</text>
                                                </g>
                                            ))}
                                            <line className="velocity-axis" x1={PADDING.left} x2={PADDING.left} y1={PADDING.top} y2={PADDING.top + geometry.plotHeight} />
                                            <line className="velocity-axis" x1={PADDING.left} x2={chartWidth - PADDING.right} y1={PADDING.top + geometry.plotHeight} y2={PADDING.top + geometry.plotHeight} />
                                            <text className="velocity-axis-title" x={PADDING.left} y={14}>Completed visible issues</text>
                                            {rows.map((row, index) => {
                                                const x = PADDING.left + index * geometry.slotWidth + (geometry.slotWidth - geometry.barWidth) / 2;
                                                const top = geometry.y(row.completedCount);
                                                const baseline = PADDING.top + geometry.plotHeight;
                                                return (
                                                    <g key={row.sprintId}>
                                                        <rect className="velocity-bar" x={x} y={top} width={geometry.barWidth} height={Math.max(0, baseline - top)} rx="3" style={{ '--bar-delay': `${index * 55}ms` }}>
                                                            <title>{`${row.name}: ${row.completedCount} completed visible issues`}</title>
                                                        </rect>
                                                        <text className="velocity-value-label" x={x + geometry.barWidth / 2} y={top - 7} textAnchor="middle">{row.completedCount}</text>
                                                        <text className="velocity-axis-label" x={x + geometry.barWidth / 2} y={CHART_HEIGHT - 28} textAnchor="middle">{row.name.length > labelLength ? `${row.name.slice(0, labelLength)}…` : row.name}</text>
                                                        <title>{`${row.name}, closed ${formatDate(row.completeDate)}`}</title>
                                                    </g>
                                                );
                                            })}
                                            {data.average != null && (
                                                <line className="velocity-average-line" x1={PADDING.left} x2={chartWidth - PADDING.right} y1={geometry.y(data.average)} y2={geometry.y(data.average)}>
                                                    <title>{`Average: ${data.average.toFixed(1)} completed issues`}</title>
                                                </line>
                                            )}
                                        </>
                                    );
                                })()}
                            </svg>
                            {data.average != null && <p className="velocity-legend"><span aria-hidden="true" />Average across {data.averageSampleCount} verified closed sprints</p>}
                        </div>
                    )}

                    {data.rows.length > 0 && (
                        <div className="velocity-table-wrap">
                            <table className="velocity-table">
                                <caption className="visually-hidden">Completed visible issue counts for each closed sprint on the selected board</caption>
                                <thead>
                                    <tr>
                                        <th scope="col">Sprint</th>
                                        <th scope="col">Completed visible issues</th>
                                        <th scope="col">Close date</th>
                                        <th scope="col">Data status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {data.rows.map((row) => (
                                        <tr key={row.sprintId}>
                                            <th scope="row">{row.name}</th>
                                            <td>{formatCount(row)}</td>
                                            <td>{formatDate(row.completeDate)}</td>
                                            <td>{row.countComplete && row.dateComplete
                                                ? 'Verified'
                                                : row.countComplete
                                                    ? row.dateReason
                                                    : row.issueReason || row.dateReason}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </>
            )}
        </section>
    );
}

export default TeamVelocity;
