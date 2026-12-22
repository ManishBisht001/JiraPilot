import React, { useState } from 'react';
import Sidebar from './components/Sidebar';
import DashboardHeader from './components/DashboardHeader';
import MetricCard from './components/MetricCard';
import ProjectHealth from './components/ProjectHealth';
import SprintProgress from './components/SprintProgress';
import DashboardSprintProgress from './components/DashboardSprintProgress';
import SprintBurndownChart from './components/SprintBurndownChart';
import SprintIssuesTable from './components/SprintIssuesTable';
import TeamVelocity from './components/TeamVelocity';
import ProjectAnalytics from './components/ProjectAnalytics';
import RecentIssuesTable from './components/RecentIssuesTable';
import AIAssistantPanel from './components/AIAssistantPanel';
import StatePanel from './components/StatePanel';
import useJiraDashboardData from './hooks/useJiraDashboardData';
import useJiraSprintData from './hooks/useJiraSprintData';

function getErrorMessage(error) {
    if (error?.status === 401) return 'Jira could not authenticate your session. Refresh Jira and try again.';
    if (error?.status === 403) return 'Jira denied access to some data. Check your Jira project and issue permissions.';
    if (error?.status === 404) return 'Jira could not find the requested data, or your account cannot view it.';
    if (error?.status === 429) return 'Jira is temporarily rate limiting requests. Wait a moment and retry.';
    if (error?.kind === 'timeout') return 'Jira did not respond in time. Check your connection and retry.';
    if (error?.kind === 'network') return 'The Jira connection failed. Check your connection and retry.';
    if (error?.kind === 'invalid-response') return 'Jira returned a response the app could not read. Retry the request.';
    return 'Jira data could not be loaded. Try again.';
}

function getErrorTitle(error, fallback) {
    return error?.kind === 'timeout' ? 'Jira did not respond in time' : fallback;
}

function getPartialDataMessage(error) {
    const diagnosticMessages = error?.diagnostics
        ?.map((diagnostic) => diagnostic?.message)
        .filter((message) => typeof message === 'string' && message.length > 0);
    if (diagnosticMessages?.length) {
        return diagnosticMessages.join(' ');
    }

    if (error?.status === 401) return 'Jira could not authenticate a required data request (HTTP 401).';
    if (error?.status === 403) return 'Jira denied access to a required data request (HTTP 403).';
    if (error?.status === 404) return 'Jira could not find or allow access to required issue data (HTTP 404).';
    if (error?.status === 429) return 'Jira rate limited a required data request (HTTP 429).';
    if (error?.kind === 'timeout') return 'A required Jira data request timed out.';
    if (error?.kind === 'network') return 'A required Jira data request failed because the connection was interrupted.';
    if (error?.kind === 'invalid-response') return 'Jira returned a response that did not contain the required data.';
    return 'Some pages or linked issue details could not be verified. Counts that depend on them remain unavailable.';
}

function formatRefreshTime(date) {
    if (!date) return 'Waiting for Jira';
    return new Intl.DateTimeFormat(undefined, {
        hour: 'numeric',
        minute: '2-digit'
    }).format(date);
}

function App() {
    const [activePage, setActivePage] = useState('dashboard');
    const [selectedProjectId, setSelectedProjectId] = useState('all');
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const jiraData = useJiraDashboardData(selectedProjectId);

    const selectedProject = jiraData.projects.find(
        (project) => String(project.id) === String(selectedProjectId)
    );
    const projectName = selectedProject?.name || 'all projects';
    const sprintDataEnabled = activePage === 'dashboard' || activePage === 'sprints';
    const sprintData = useJiraSprintData(
        selectedProject?.key,
        sprintDataEnabled && (selectedProjectId === 'all' || Boolean(selectedProject)),
        activePage === 'dashboard'
    );

    const refreshCurrentPage = () => {
        if (activePage === 'dashboard') {
            jiraData.refresh();
            sprintData.refresh();
        } else if (activePage === 'sprints') {
            sprintData.refresh();
        } else {
            jiraData.refresh();
        }
    };

    const handleNavigate = (page) => {
        setActivePage(page);
        setMobileMenuOpen(false);
    };

    return (
        <div className="app-shell">
            <Sidebar
                activePage={activePage}
                isMobileOpen={mobileMenuOpen}
                id="jirapilot-sidebar"
                onClose={() => setMobileMenuOpen(false)}
                onNavigate={handleNavigate}
            />

            {mobileMenuOpen && (
                <button
                    className="mobile-backdrop"
                    type="button"
                    aria-label="Close navigation menu"
                    onClick={() => setMobileMenuOpen(false)}
                />
            )}

            <main className="main-content">
                <DashboardHeader
                    activePage={activePage}
                    projectId={selectedProjectId}
                    projects={jiraData.projects}
                    onProjectChange={setSelectedProjectId}
                    onMenuToggle={() => setMobileMenuOpen((isOpen) => !isOpen)}
                    isMobileMenuOpen={mobileMenuOpen}
                    lastRefreshed={formatRefreshTime(jiraData.lastRefreshed)}
                    isLoading={jiraData.projectStatus === 'loading'
                        || (activePage === 'sprints'
                            ? sprintData.boardStatus === 'loading' || sprintData.sprintListStatus === 'loading'
                            : jiraData.dashboardStatus === 'loading')}
                    onRefresh={refreshCurrentPage}
                />

                {activePage === 'reports' && (
                    <ReportsPage onNavigate={handleNavigate} />
                )}

                {activePage === 'assistant' && (
                    <div className="page-content page-content--narrow">
                        <PageIntro
                            eyebrow="ATLASSIAN FORGE AI"
                            title="AI Assistant"
                            description="Ask questions about verified aggregate Jira metrics. The assistant labels partial or unavailable data and does not inspect individual issues."
                        />
                        <AIAssistantPanel
                            projectName={selectedProject?.name || 'All projects'}
                            projectScopeKey={selectedProjectId}
                            scope={selectedProject ? 'selected-project' : 'all-visible-projects'}
                            metrics={jiraData.dashboard.metrics}
                        />
                    </div>
                )}

                {activePage !== 'reports' && activePage !== 'assistant' && jiraData.projectStatus === 'loading' && (
                    <StatePanel
                        variant="loading"
                        title="Connecting to Jira"
                        message="Loading projects and checking your Jira permissions."
                    />
                )}

                {activePage !== 'reports' && activePage !== 'assistant' && jiraData.projectStatus === 'error' && (
                    <StatePanel
                        variant="error"
                        title={getErrorTitle(
                            jiraData.projectError,
                            jiraData.projectError?.kind === 'permission' ? 'Jira access is restricted' : 'Projects could not be loaded'
                        )}
                        message={getErrorMessage(jiraData.projectError)}
                        actionLabel="Try again"
                        onAction={jiraData.refresh}
                    />
                )}

                {activePage !== 'reports' && activePage !== 'assistant' && jiraData.projectStatus === 'empty' && (
                    <StatePanel
                        variant="empty"
                        title="No accessible projects"
                        message="Jira did not return projects that your account can browse. Check your project permissions or ask a Jira administrator for access."
                    />
                )}

                {activePage !== 'reports' && activePage !== 'assistant' && activePage !== 'sprints' && jiraData.projectStatus === 'ready' && jiraData.dashboardStatus === 'loading' && (
                    <StatePanel
                        variant="loading"
                        title="Preparing your project overview"
                        message="Fetching visible Jira issues and calculating delivery signals."
                    />
                )}

                {activePage !== 'reports' && activePage !== 'assistant' && activePage !== 'sprints' && jiraData.projectStatus === 'ready' && jiraData.dashboardStatus === 'error' && (
                    <StatePanel
                        variant="error"
                        title={getErrorTitle(
                            jiraData.dashboardError,
                            jiraData.dashboardError?.kind === 'permission' ? 'Issue access is restricted' : 'Jira data could not be loaded'
                        )}
                        message={getErrorMessage(jiraData.dashboardError)}
                        actionLabel="Try again"
                        onAction={jiraData.refresh}
                    />
                )}

                {activePage !== 'reports' && activePage !== 'assistant' && activePage !== 'sprints' && jiraData.projectStatus === 'ready' && ['ready', 'partial'].includes(jiraData.dashboardStatus) && (
                    <>
                        {jiraData.dashboardStatus === 'partial' && (
                            <div className="data-notice" role={jiraData.dashboardError?.kind === 'timeout' ? 'alert' : 'status'}>
                                <strong>{jiraData.dashboardError?.kind === 'timeout' ? 'A Jira request timed out.' : 'Some Jira data is incomplete.'}</strong>{' '}
                                {getPartialDataMessage(jiraData.dashboardError)}{' '}
                                {jiraData.dashboardError?.kind === 'timeout'
                                    ? 'Timed-out data is marked incomplete where possible.'
                                    : 'Counts that could not be verified are marked below.'}
                                <button className="data-notice__retry" type="button" onClick={jiraData.refresh}>Retry</button>
                            </div>
                        )}
                        {activePage === 'dashboard' && (
                            <DashboardPage
                                metrics={jiraData.dashboard.metrics}
                                projects={jiraData.dashboard.healthProjects}
                                issues={jiraData.dashboard.issues}
                                projectName={selectedProject?.name || 'All projects'}
                                onLoadMore={jiraData.loadMoreIssues}
                                hasMoreIssues={Boolean(jiraData.dashboard.recentNextPageToken)}
                                isLoadingMore={jiraData.isLoadingMore}
                                loadMoreError={jiraData.loadMoreError}
                                sprintData={sprintData}
                                onNavigate={handleNavigate}
                            />
                        )}
                        {activePage === 'projects' && (
                            <ProjectsPage
                                projects={jiraData.dashboard.healthProjects}
                                metrics={jiraData.dashboard.metrics}
                                completionTrend={jiraData.dashboard.completionTrend}
                                projectName={selectedProject?.name || 'All projects'}
                            />
                        )}
                    </>
                )}

                {activePage === 'sprints' && jiraData.projectStatus === 'ready' && (
                    <SprintsPage data={sprintData} projectSelectionInvalid={selectedProjectId !== 'all' && !selectedProject} />
                )}
            </main>
        </div>
    );
}

function formatMetric(metric) {
    if (!metric || metric.value == null) return 'Unavailable';
    return metric.complete ? metric.value.toLocaleString() : `≥${metric.value.toLocaleString()}`;
}

function getMetricCaption(metric, defaultCaption) {
    if (!metric || metric.value == null) return 'Unavailable with current Jira access';
    if (!metric.complete) return 'Partial result; not all matching data was available';
    return defaultCaption;
}

function DashboardPage({ metrics, projects, issues, projectName, onLoadMore, hasMoreIssues, isLoadingMore, loadMoreError, sprintData, onNavigate }) {
    return (
        <div className="page-content page-content--dashboard">
            <section className="welcome-row" aria-label="Dashboard overview">
                <div>
                    <p className="eyebrow">PORTFOLIO OVERVIEW</p>
                    <h2>Your projects, at a glance</h2>
                    <p className="section-description">
                        A clear view of delivery, upcoming deadlines, and work that needs attention.
                    </p>
                </div>
                <div className="sample-badge sample-badge--live"><span className="sample-badge__dot" /> Live Jira data</div>
            </section>

            <section className="metric-grid" aria-label={`${projectName} metrics`}>
                <MetricCard label="Unresolved issues" value={formatMetric(metrics.open)} caption={getMetricCaption(metrics.open, 'Issues with no Jira resolution')} icon="layers" accent="blue" incomplete={!metrics.open.complete} />
                <MetricCard label="Overdue issues" value={formatMetric(metrics.overdue)} caption={getMetricCaption(metrics.overdue, 'Unresolved and due before today')} icon="alert" accent="rose" incomplete={!metrics.overdue.complete} />
                <MetricCard label="Due soon" value={formatMetric(metrics.dueSoon)} caption={getMetricCaption(metrics.dueSoon, 'Today through the next 7 days')} icon="calendar" accent="amber" incomplete={!metrics.dueSoon.complete} />
                <MetricCard label="Blocked issues" value={formatMetric(metrics.blocked)} caption={metrics.blocked.complete ? 'Unique unresolved issues with a verified unresolved blocker' : metrics.blocked.note || 'Some linked issues could not be verified'} icon="block" accent="violet" incomplete={!metrics.blocked.complete} />
            </section>

            <section className="content-grid content-grid--overview">
                <ProjectHealth projects={projects} />
                <DashboardSprintProgress data={sprintData} onRetry={sprintData.refresh} />
            </section>

            <section className="content-grid content-grid--details">
                <RecentIssuesTable
                    issues={issues}
                    onViewAll={hasMoreIssues ? onLoadMore : undefined}
                    viewAllLabel={isLoadingMore ? 'Loading…' : 'Load more'}
                    loadingMore={isLoadingMore}
                    errorMessage={loadMoreError}
                    emptyMessage="There are no recent issues visible in the selected project scope."
                />
                <AIAssistantPanel compact projectName={projectName} onNavigate={onNavigate} />
            </section>
        </div>
    );
}

function ProjectsPage({ projects, metrics, completionTrend, projectName }) {
    return (
        <div className="page-content">
            <PageIntro
                eyebrow="PROJECT PORTFOLIO"
                title="Project health"
                description="Explainable delivery alerts based on Jira issues visible to your account."
            />
            <ProjectAnalytics metrics={metrics} completionTrend={completionTrend} projectName={projectName} />
            <ProjectHealth projects={projects} expanded />
        </div>
    );
}

function getSprintLabel(sprint) {
    const name = sprint.name || `Sprint ${sprint.id}`;
    const state = sprint.state ? ` · ${sprint.state}` : '';
    return `${name}${state}`;
}

function SprintsPage({ data, projectSelectionInvalid = false }) {
    const selectedSprint = data.sprints.find((item) => String(item.id) === String(data.selectedSprintId));
    const displayedSprint = data.sprint || selectedSprint;

    return (
        <div className="page-content page-content--narrow">
            <PageIntro
                eyebrow="DELIVERY PULSE"
                title="Sprint overview"
                description="Choose a visible Scrum board to inspect its sprints and current issue progress."
            />

            {projectSelectionInvalid && (
                <StatePanel variant="error" title="Project is no longer available" message="Choose an accessible project from the project selector, then reload sprint data." />
            )}

            {!projectSelectionInvalid && data.boardStatus === 'loading' && (
                <StatePanel variant="loading" title="Finding Scrum boards" message="Loading the Scrum boards visible to your Jira account." />
            )}
            {!projectSelectionInvalid && data.boardStatus === 'error' && (
                <StatePanel
                    variant="error"
                    title={data.boardError?.kind === 'permission' ? 'Board access is restricted' : 'Scrum boards could not be loaded'}
                    message={getErrorMessage(data.boardError)}
                    actionLabel="Try again"
                    onAction={data.refresh}
                />
            )}
            {!projectSelectionInvalid && data.boardStatus === 'empty' && (
                <StatePanel
                    variant="empty"
                    title="No visible Scrum boards"
                    message="Jira returned no Scrum boards in this project scope that your account can view. Select All projects or check your Jira Software and board access."
                />
            )}

            {!projectSelectionInvalid && ['ready', 'partial'].includes(data.boardStatus) && (
                <>
                    {data.boardStatus === 'partial' && (
                        <div className="data-notice" role="status">
                            <strong>Only part of the board list loaded.</strong> {getErrorMessage(data.boardError)}
                            <button className="data-notice__retry" type="button" onClick={data.refresh}>Retry</button>
                        </div>
                    )}

                    <section className="sprint-controls" aria-label="Sprint selection">
                        <div className="sprint-control-field">
                            <label htmlFor="sprint-board-select">SCRUM BOARD</label>
                            <select
                                id="sprint-board-select"
                                value={data.selectedBoardId}
                                onChange={(event) => data.setSelectedBoardId(event.target.value)}
                                disabled={!data.boards.length}
                            >
                                <option value="">{data.boards.length ? 'Select a board' : 'No boards available'}</option>
                                {data.boards.map((board) => (
                                    <option key={board.id} value={String(board.id)}>
                                        {board.name}{board.location?.projectKey ? ` · ${board.location.projectKey}` : ''}
                                    </option>
                                ))}
                            </select>
                        </div>

                        {data.selectedBoardId && data.sprints.length > 0 && (
                            <div className="sprint-control-field">
                                <label htmlFor="sprint-select">SPRINT</label>
                                <select
                                    id="sprint-select"
                                    value={data.selectedSprintId}
                                    onChange={(event) => data.setSelectedSprintId(event.target.value)}
                                >
                                    {data.sprints.map((sprint) => (
                                        <option key={sprint.id} value={String(sprint.id)}>{getSprintLabel(sprint)}</option>
                                    ))}
                                </select>
                            </div>
                        )}
                    </section>

                    {!data.selectedBoardId && data.boards.length > 1 && (
                        <StatePanel variant="empty" title="Select a Scrum board" message="Sprint lists belong to individual boards, so choose one board to continue." />
                    )}

                    {data.selectedBoardId && data.sprintListStatus === 'loading' && (
                        <StatePanel variant="loading" title="Loading sprints" message="Reading the sprint list for this board." />
                    )}
                    {data.selectedBoardId && data.sprintListStatus === 'error' && (
                        <StatePanel
                            variant="error"
                            title={data.sprintListError?.kind === 'permission' ? 'Sprint access is restricted' : 'Sprints could not be loaded'}
                            message={getErrorMessage(data.sprintListError)}
                            actionLabel="Try again"
                            onAction={data.refresh}
                        />
                    )}
                    {data.selectedBoardId && data.sprintListStatus === 'empty' && (
                        <StatePanel variant="empty" title="No visible sprints" message="This Scrum board has no sprints visible to your Jira account." />
                    )}

                    {data.selectedBoardId && data.sprintListStatus === 'partial' && (
                        <div className="data-notice" role="status">
                            <strong>Only part of the sprint list loaded.</strong> {getErrorMessage(data.sprintListError)}
                            <button className="data-notice__retry" type="button" onClick={data.refresh}>Retry</button>
                        </div>
                    )}

                    {data.selectedBoardId && ['ready', 'partial', 'empty'].includes(data.sprintListStatus) && (
                        <TeamVelocity
                            status={data.teamVelocityStatus}
                            data={data.teamVelocity}
                            boardName={data.boards.find((board) => String(board.id) === String(data.selectedBoardId))?.name}
                            onRetry={data.refresh}
                        />
                    )}

                    {data.selectedBoardId && ['ready', 'partial'].includes(data.sprintListStatus) && displayedSprint && (
                        <>
                            {['idle', 'loading'].includes(data.sprintStatus) && (
                                <StatePanel variant="loading" title="Loading sprint details" message="Checking the selected sprint and fetching its visible issue pages." />
                            )}
                            {data.sprintStatus === 'error' && (
                                <div className="data-notice" role="alert">
                                    <strong>Sprint details could not be refreshed.</strong> {getErrorMessage(data.sprintError)} Showing the details returned with the sprint list.
                                </div>
                            )}
                            {['ready', 'error'].includes(data.sprintStatus) && (
                                <SprintProgress
                                    sprint={displayedSprint}
                                    issues={data.issues}
                                    issuesComplete={data.issuesComplete}
                                    boardName={data.boards.find((board) => String(board.id) === String(data.selectedBoardId))?.name}
                                    expanded
                                />
                            )}
                            {['ready', 'error'].includes(data.sprintStatus) && (
                                <SprintBurndownChart
                                    status={data.burndownStatus}
                                    data={data.burndown}
                                    error={data.burndownError}
                                    boardName={data.boards.find((board) => String(board.id) === String(data.selectedBoardId))?.name}
                                    sprintName={displayedSprint.name}
                                    onRetry={data.refresh}
                                />
                            )}
                            {['ready', 'error'].includes(data.sprintStatus) && (
                                <SprintIssuesTable
                                    issues={data.issues}
                                    status={data.issuesStatus}
                                    errorMessage={getErrorMessage(data.issuesError)}
                                    onRetry={data.refresh}
                                />
                            )}
                        </>
                    )}
                </>
            )}
        </div>
    );
}

function ReportsPage({ onNavigate }) {
    return (
        <div className="page-content page-content--narrow">
            <PageIntro
                eyebrow="PROJECT UPDATES"
                title="Reports"
                description="Saved and shareable JiraPilot reports are planned; no reports or exports are available yet."
            />
            <section className="panel reports-preview" aria-labelledby="reports-preview-title">
                <div className="reports-preview__heading">
                    <div>
                        <p className="eyebrow">PLANNED FEATURE</p>
                        <h2 id="reports-preview-title">Reports are not available yet</h2>
                    </div>
                    <span className="preview-pill">Planned</span>
                </div>
                <p className="reports-preview__description">JiraPilot currently provides live, read-only analytics. Saved snapshots and report exports are not implemented.</p>
                <h3>Possible future reports</h3>
                <ul className="reports-preview__list">
                    <li>Project health summaries for the selected project</li>
                    <li>Sprint delivery and velocity summaries for a selected board</li>
                    <li>Shareable weekly updates based on verified Jira metrics</li>
                </ul>
                <button className="state-action" type="button" onClick={() => onNavigate('dashboard')}>View live dashboard</button>
            </section>
        </div>
    );
}

function PageIntro({ eyebrow, title, description }) {
    return (
        <section className="page-intro">
            <p className="eyebrow">{eyebrow}</p>
            <h2>{title}</h2>
            <p className="section-description">{description}</p>
        </section>
    );
}

export default App;
