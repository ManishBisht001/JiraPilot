import React from 'react';
import Icon from './Icon';

function DashboardHeader({ activePage, projectId, projects, onProjectChange, onMenuToggle, isMobileMenuOpen, lastRefreshed, isLoading, onRefresh }) {
    const pageName = activePage === 'assistant' ? 'AI Assistant' : activePage.charAt(0).toUpperCase() + activePage.slice(1);

    return (
        <header className="dashboard-header">
            <button
                className="icon-button mobile-menu-button"
                type="button"
                onClick={onMenuToggle}
                aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={isMobileMenuOpen}
                aria-controls="jirapilot-sidebar"
            >
                <Icon name="menu" size={21} />
            </button>
            <div className="header-title-group">
                <div className="breadcrumb"><span>JiraPilot</span><span className="breadcrumb__slash">/</span><strong>{pageName}</strong></div>
                <h1>{pageName}</h1>
            </div>

            <div className="header-actions">
                <label className="project-select-label" htmlFor="project-select">PROJECT</label>
                <div className="project-select-wrap">
                    <select
                        id="project-select"
                        className="project-select"
                        value={projectId}
                        onChange={(event) => onProjectChange(event.target.value)}
                        disabled={isLoading || !projects.length}
                    >
                        <option value="all">All projects</option>
                        {projects.map((project) => (
                            <option value={project.id} key={project.id}>{project.key} · {project.name}</option>
                        ))}
                    </select>
                    <Icon name="chevron" size={15} />
                </div>
                <div className="header-refresh" title="Data returned by Jira for your account">
                    <span className="refresh-dot" />
                    <div>
                        <span className="refresh-label">Last refreshed</span>
                        <span className="refresh-time">{lastRefreshed}</span>
                    </div>
                    <button className="refresh-button" type="button" onClick={onRefresh} disabled={isLoading} aria-label="Refresh Jira data">
                        <Icon name="refresh" size={15} />
                    </button>
                </div>
            </div>
        </header>
    );
}

export default DashboardHeader;
