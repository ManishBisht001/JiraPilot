import React from 'react';
import Icon from './Icon';
import StatePanel from './StatePanel';

function formatValue(metric) {
    if (!metric || metric.value == null) return 'Unavailable';
    return metric.complete ? metric.value.toLocaleString() : `≥${metric.value.toLocaleString()}`;
}

function ProjectHealth({ projects, expanded = false }) {
    if (!projects.length) {
        return (
            <section className="panel">
                <div className="panel-heading"><h2>Project health</h2></div>
                <StatePanel variant="empty" title="No project data" message="Jira did not return a project that your account can browse." />
            </section>
        );
    }

    return (
        <section className={`panel project-health${expanded ? ' project-health--expanded' : ''}`}>
            <div className="panel-heading">
                <div>
                    <p className="eyebrow">DELIVERY SIGNALS</p>
                    <h2>Project health</h2>
                </div>
                <span className="panel-count">{projects.length} {projects.length === 1 ? 'project' : 'projects'}</span>
            </div>

            <div className="project-health-list">
                {projects.map((project) => (
                    <article className="project-health-item" key={project.id}>
                        <div className="project-health-item__identity">
                            <div className="project-avatar" aria-hidden="true">{project.key.slice(0, 2)}</div>
                            <div className="project-health-item__name">
                                <strong>{project.name}</strong>
                                <span>{project.group}</span>
                            </div>
                            <span className={`health-badge health-badge--${project.health.tone}`} title={project.health.reason}>
                                <span className="health-badge__dot" />{project.health.label}
                            </span>
                        </div>

                        <div className="project-health-item__signals" aria-label={`${project.name} issue and blocker counts`}>
                            <span><strong>{formatValue(project.metrics.open)}</strong> unresolved</span>
                            <span className={project.metrics.overdue.value > 0 ? 'text-danger' : ''}>
                                {project.metrics.overdue.value > 0 && <Icon name="alert" size={12} />}
                                <strong>{formatValue(project.metrics.overdue)}</strong> overdue
                            </span>
                            <span><strong>{formatValue(project.metrics.dueSoon)}</strong> due soon</span>
                            <span><strong>{formatValue(project.metrics.stale)}</strong> stale</span>
                            <span><strong>{formatValue(project.metrics.unresolvedBlockers)}</strong> unresolved blockers</span>
                            <span><strong>{formatValue(project.metrics.blocked)}</strong> blocked issues</span>
                        </div>
                        <p className={`project-health-item__reason${project.health.complete ? '' : ' project-health-item__reason--incomplete'}`}>
                            <strong>{project.health.label}:</strong> {project.health.reason}
                        </p>
                    </article>
                ))}
            </div>
            <p className="panel-footnote">
                “At risk” means one or more overdue unresolved issues. “Needs attention” means no overdue issue, but a due-soon issue, a stale issue not updated in 14+ days, or a verified unresolved blocker exists. “No current alerts” requires complete checks with zero of those signals. Unresolved blockers are deduplicated by issue key and attributed to the affected unresolved issue’s project; each affected issue is counted once.
            </p>
        </section>
    );
}

export default ProjectHealth;
