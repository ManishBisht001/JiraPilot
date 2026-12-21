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

function getErrorMessage(error, fallback) {
    return error?.message || fallback;
}

function DashboardSprintProgress({ data, onRetry }) {
    const selectedBoard = data.boards.find((board) => String(board.id) === String(data.selectedBoardId));
    const activeSprint = data.sprints.find((sprint) => sprint.state === 'active');
    const isActiveSprintSelected = activeSprint && String(data.selectedSprintId) === String(activeSprint.id);
    const sprint = isActiveSprintSelected ? data.sprint || activeSprint : activeSprint;
    const issues = isActiveSprintSelected ? data.issues : [];
    const progress = summarizeSprintProgress(issues, isActiveSprintSelected && data.issuesComplete);
    const completedIssues = progress.completedCount;
    const remainingIssues = progress.remainingCount;
    const hasPartialIssueData = isActiveSprintSelected && data.issuesStatus === 'partial';
    const hasIncompleteStatusData = isActiveSprintSelected
        && ['ready', 'partial'].includes(data.issuesStatus)
        && !progress.statusDataComplete;
    const showIssueMetrics = isActiveSprintSelected
        && ['ready', 'partial'].includes(data.issuesStatus)
        && issues.length > 0;

    return (
        <section className="panel sprint-panel dashboard-sprint-panel">
            <div className="panel-heading">
                <div>
                    <p className="eyebrow">{selectedBoard?.name || 'SPRINT DELIVERY'}</p>
                    <h2>Active sprint progress</h2>
                </div>
                {activeSprint && <span className="sprint-status sprint-status--active"><span />Active</span>}
            </div>

            {['ready', 'partial'].includes(data.boardStatus) && data.boards.length > 1 && (
                <div className="dashboard-sprint-board-select">
                    <label htmlFor="dashboard-sprint-board">SCRUM BOARD</label>
                    <select
                        id="dashboard-sprint-board"
                        value={data.selectedBoardId}
                        onChange={(event) => data.setSelectedBoardId(event.target.value)}
                    >
                        <option value="">Select a board</option>
                        {data.boards.map((board) => (
                            <option value={String(board.id)} key={board.id}>
                                {board.name}{board.location?.projectKey ? ` · ${board.location.projectKey}` : ''}
                            </option>
                        ))}
                    </select>
                </div>
            )}

            {(data.boardStatus === 'idle' || data.boardStatus === 'loading') && (
                <StatePanel variant="loading" title="Finding Scrum boards" message="Loading boards visible to your Jira account." />
            )}
            {data.boardStatus === 'error' && (
                <StatePanel
                    variant="error"
                    title="Scrum boards could not be loaded"
                    message={getErrorMessage(data.boardError, 'Jira did not return the board list.')}
                    actionLabel="Retry"
                    onAction={onRetry}
                />
            )}
            {data.boardStatus === 'empty' && (
                <StatePanel variant="empty" title="No visible Scrum boards" message="There are no Scrum boards available in this project scope." />
            )}

            {data.boardStatus === 'partial' && (
                <p className="dashboard-sprint-note" role="status">
                    The board list is incomplete. {getErrorMessage(data.boardError, 'Some boards may be missing.')}
                </p>
            )}

            {['ready', 'partial'].includes(data.boardStatus) && !selectedBoard && (
                <StatePanel variant="empty" title="Select a Scrum board" message="Sprint progress is board-specific. Choose a board to view its active sprint." />
            )}

            {selectedBoard && (data.sprintListStatus === 'idle' || data.sprintListStatus === 'loading') && (
                <StatePanel variant="loading" title="Loading the active sprint" message="Checking this board’s sprint list." />
            )}
            {selectedBoard && data.sprintListStatus === 'error' && (
                <StatePanel
                    variant="error"
                    title="Sprint data could not be loaded"
                    message={getErrorMessage(data.sprintListError, 'Jira did not return this board’s sprint list.')}
                    actionLabel="Retry"
                    onAction={onRetry}
                />
            )}
            {selectedBoard && data.sprintListStatus === 'empty' && (
                <StatePanel variant="empty" title="No active sprint" message="This board has no sprints available to show." />
            )}
            {selectedBoard && data.sprintListStatus === 'partial' && (
                <p className="dashboard-sprint-note" role="status">
                    The sprint list is incomplete. {getErrorMessage(data.sprintListError, 'Jira returned only part of the list.')}
                </p>
            )}

            {selectedBoard && ['ready', 'partial'].includes(data.sprintListStatus) && !activeSprint && (
                <StatePanel
                    variant="empty"
                    title={data.sprintListStatus === 'partial' ? 'Active sprint not confirmed' : 'No active sprint'}
                    message={data.sprintListStatus === 'partial'
                        ? 'The sprint list is incomplete, so JiraPilot cannot confirm whether this board has an active sprint.'
                        : 'This board has no active sprint right now.'}
                />
            )}

            {activeSprint && !isActiveSprintSelected && (
                <StatePanel variant="loading" title="Loading active sprint" message="Fetching the active sprint and its visible issues." />
            )}
            {isActiveSprintSelected && ['idle', 'loading'].includes(data.sprintStatus) && (
                <StatePanel variant="loading" title="Loading active sprint" message="Fetching sprint details and visible issue pages." />
            )}

            {activeSprint && isActiveSprintSelected && ['ready', 'error'].includes(data.sprintStatus) && (
                <>
                    {data.sprintStatus === 'error' && (
                        <p className="dashboard-sprint-note" role="alert">
                            Sprint details could not be refreshed. {getErrorMessage(data.sprintError, 'Showing details returned with the sprint list.')}
                        </p>
                    )}

                    <div className="sprint-summary">
                        <div className="sprint-name-group">
                            <div className="sprint-symbol"><Icon name="sprints" size={19} /></div>
                            <div>
                                <strong>{sprint?.name || 'Active sprint'}</strong>
                                <span>{formatDate(sprint?.startDate)} – {formatDate(sprint?.endDate)}</span>
                            </div>
                        </div>
                    </div>

                    {data.issuesStatus === 'error' && (
                        <StatePanel
                            variant="error"
                            title="Sprint issues could not be loaded"
                            message={getErrorMessage(data.issuesError, 'Jira did not return the active sprint issues.')}
                            actionLabel="Retry"
                            onAction={onRetry}
                        />
                    )}
                    {(data.issuesStatus === 'idle' || data.issuesStatus === 'loading') && (
                        <StatePanel variant="loading" title="Loading sprint issues" message="Fetching visible issues from Jira." />
                    )}
                    {data.issuesStatus === 'ready' && issues.length === 0 && (
                        <StatePanel variant="empty" title="No visible issues" message="Jira returned no issues in this active sprint that your account can view." />
                    )}
                    {hasPartialIssueData && issues.length === 0 && (
                        <StatePanel
                            variant="empty"
                            title="Sprint issue data is incomplete"
                            message={getErrorMessage(data.issuesError, 'Jira did not finish returning issue pages, so an empty sprint cannot be confirmed.')}
                            actionLabel="Retry"
                            onAction={onRetry}
                        />
                    )}

                    {showIssueMetrics && (
                        <>
                            <div className="dashboard-sprint-metrics" aria-label="Sprint issue totals">
                                <div>
                                    <span>{hasPartialIssueData || hasIncompleteStatusData ? 'Loaded issues' : 'Total issues'}</span>
                                    <strong>{issues.length}</strong>
                                </div>
                                <div>
                                    <span>{hasPartialIssueData || hasIncompleteStatusData ? 'Done loaded' : 'Completed'}</span>
                                    <strong>{completedIssues == null ? 'Unavailable' : completedIssues}</strong>
                                </div>
                                <div>
                                    <span>{hasPartialIssueData || hasIncompleteStatusData ? 'Remaining loaded' : 'Remaining'}</span>
                                    <strong>{remainingIssues == null ? 'Unavailable' : remainingIssues}</strong>
                                </div>
                            </div>

                            {progress.completion !== null && (
                                <>
                                    <div className="sprint-progress-heading">
                                        <span>Completion</span>
                                        <strong>{progress.completion}%</strong>
                                    </div>
                                    <ProgressBar value={progress.completion} label={`${sprint?.name || 'Active sprint'} issue completion`} />
                                </>
                            )}
                            {hasPartialIssueData && (
                                <p className="dashboard-sprint-note" role="status">
                                    Counts include loaded pages only. Completion percentage is hidden until Jira issue pagination finishes.
                                </p>
                            )}
                            {hasIncompleteStatusData && (
                                <p className="dashboard-sprint-note" role="status">
                                    Jira omitted a status category for one or more visible issues. Completed and remaining counts are unavailable.
                                </p>
                            )}
                        </>
                    )}
                </>
            )}
        </section>
    );
}

export default DashboardSprintProgress;
