import React from 'react';
import Icon from './Icon';
import ProgressBar from './ProgressBar';
import StatePanel from './StatePanel';
import { summarizeSprintProgress } from '../data/sprintMetrics';

function formatDate(value) {
    if (!value) return 'Not set';
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? 'Not set'
        : new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function getStateLabel(state) {
    if (state === 'active') return 'Active';
    if (state === 'future') return 'Upcoming';
    if (state === 'closed') return 'Closed';
    return state ? state.charAt(0).toUpperCase() + state.slice(1) : 'Sprint';
}

function SprintProgress({ sprint, issues = [], issuesComplete = false, boardName, expanded = false, unavailable = false }) {
    if (!sprint) {
        return (
            <section className="panel sprint-panel">
                <div className="panel-heading"><h2>Sprint progress</h2></div>
                <StatePanel
                    variant="empty"
                    title={unavailable ? 'Sprint progress is available by board' : 'No sprint selected'}
                    message={unavailable
                        ? 'Open Sprints and select a Scrum board to see its live sprint progress.'
                        : 'Choose a sprint to see its current Jira details.'}
                />
            </section>
        );
    }

    const progress = summarizeSprintProgress(issues, issuesComplete);
    const completedIssues = progress.completedCount;

    return (
        <section className={`panel sprint-panel${expanded ? ' sprint-panel--expanded' : ''}`}>
            <div className="panel-heading">
                <div>
                    <p className="eyebrow">{boardName || 'SCRUM BOARD'}</p>
                    <h2>Sprint overview</h2>
                </div>
                <span className={`sprint-status sprint-status--${sprint.state || 'unknown'}`}><span />{getStateLabel(sprint.state)}</span>
            </div>

            <div className="sprint-summary">
                <div className="sprint-name-group">
                    <div className="sprint-symbol"><Icon name="sprints" size={19} /></div>
                    <div>
                        <strong>{sprint.name || 'Unnamed sprint'}</strong>
                        <span>{formatDate(sprint.startDate)} – {formatDate(sprint.endDate)}</span>
                    </div>
                </div>
            </div>

            {progress.completion !== null && (
                <>
                    <div className="sprint-progress-heading">
                        <span>Issues completed</span>
                        <strong>{completedIssues} / {issues.length} · {progress.completion}%</strong>
                    </div>
                    <ProgressBar value={progress.completion} label={`${sprint.name || 'Sprint'} issue completion`} />
                    <div className="sprint-stats">
                        <div><strong>{completedIssues}<span>/{issues.length}</span></strong><small>Issues complete</small></div>
                        <div><strong>{issues.length}</strong><small>Visible sprint issues</small></div>
                    </div>
                </>
            )}

            {issuesComplete && issues.length === 0 && (
                <p className="sprint-data-note">No visible issues were returned for this sprint.</p>
            )}
            {!issuesComplete && issues.length > 0 && (
                <p className="sprint-data-note">{issues.length} issues loaded. Progress is unavailable until Jira issue pagination finishes.</p>
            )}
            {issues.length > 0 && !progress.statusDataComplete && (
                <p className="sprint-data-note">Jira omitted a status category for one or more visible issues. Sprint progress counts are unavailable.</p>
            )}

            <div className="sprint-goal">
                <span className="sprint-goal__label">SPRINT GOAL</span>
                <p>{sprint.goal || 'No sprint goal set.'}</p>
            </div>
        </section>
    );
}

export default SprintProgress;
