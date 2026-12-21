import React from 'react';
import Icon from './Icon';

const navigationItems = [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
    { id: 'projects', label: 'Projects', icon: 'projects' },
    { id: 'sprints', label: 'Sprints', icon: 'sprints' },
    { id: 'reports', label: 'Reports', icon: 'reports' }
];

function Sidebar({ activePage, isMobileOpen, onClose, onNavigate }) {
    return (
        <aside className={`sidebar${isMobileOpen ? ' sidebar--open' : ''}`} aria-label="JiraPilot navigation">
            <div className="brand-row">
                <div className="brand-mark" aria-hidden="true">
                    <span className="brand-mark__shape brand-mark__shape--one" />
                    <span className="brand-mark__shape brand-mark__shape--two" />
                    <span className="brand-mark__shape brand-mark__shape--three" />
                </div>
                <div className="brand-copy">
                    <span className="brand-name">JiraPilot</span>
                    <span className="brand-caption">AI Project Manager</span>
                </div>
                <button className="icon-button sidebar-close" type="button" onClick={onClose} aria-label="Close navigation">
                    <Icon name="close" />
                </button>
            </div>

            <p className="nav-label">WORKSPACE</p>
            <nav className="primary-nav" aria-label="Main navigation">
                {navigationItems.map((item) => (
                    <button
                        className={`nav-item${activePage === item.id ? ' nav-item--active' : ''}`}
                        type="button"
                        key={item.id}
                        aria-current={activePage === item.id ? 'page' : undefined}
                        onClick={() => onNavigate(item.id)}
                    >
                        <Icon name={item.icon} size={19} />
                        <span>{item.label}</span>
                        {item.id === 'reports' && <span className="nav-item__soon">SOON</span>}
                    </button>
                ))}
            </nav>

            <div className="sidebar-divider" />
            <p className="nav-label">YOUR ASSISTANT</p>
            <button
                className={`nav-item nav-item--assistant${activePage === 'assistant' ? ' nav-item--active' : ''}`}
                type="button"
                aria-current={activePage === 'assistant' ? 'page' : undefined}
                onClick={() => onNavigate('assistant')}
            >
                <span className="assistant-nav-icon"><Icon name="sparkles" size={18} /></span>
                <span>AI Assistant</span>
                <span className="nav-item__dot" aria-label="Preview" />
            </button>

            <div className="sidebar-spacer" />
            <div className="workspace-card">
                <div className="workspace-card__icon"><Icon name="projects" size={17} /></div>
                <div className="workspace-card__copy">
                    <span className="workspace-card__title">Current Jira site</span>
                    <span className="workspace-card__subtitle">Read-only project data</span>
                </div>
                <span className="workspace-card__status workspace-card__status--connected" aria-label="Connected to Jira" />
            </div>

            <div className="profile-row">
                <div className="profile-avatar" aria-hidden="true">You</div>
                <div className="profile-copy">
                    <span className="profile-name">Signed-in user</span>
                    <span className="profile-role">Jira account</span>
                </div>
                <button className="icon-button profile-menu" type="button" aria-label="Profile options">
                    <span className="more-dots">•••</span>
                </button>
            </div>
        </aside>
    );
}

export default Sidebar;
