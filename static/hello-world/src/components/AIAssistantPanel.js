import React from 'react';
import Icon from './Icon';

const suggestedPrompts = [
    'Summarize project health',
    'Find delivery risks',
    'Prepare a weekly update'
];

function AIAssistantPanel({ compact = false, projectName = 'your projects' }) {
    return (
        <section className={`panel ai-panel${compact ? ' ai-panel--compact' : ''}`}>
            <div className="ai-panel__topline">
                <div className="ai-panel__title-wrap">
                    <div className="ai-panel__spark"><Icon name="sparkles" size={18} /></div>
                    <div>
                        <p className="eyebrow">JIRAPILOT INTELLIGENCE</p>
                        <h2>AI Assistant</h2>
                    </div>
                </div>
                <span className="preview-pill">Preview</span>
            </div>

            <div className="ai-preview-card">
                <div className="ai-preview-card__avatar"><Icon name="sparkles" size={17} /></div>
                <div>
                    <span className="ai-preview-card__label">ROVO IS NOT CONNECTED</span>
                    <p>This preview does not generate responses. A future Rovo integration is planned to help summarize {projectName}, surface delivery risks, and prepare updates.</p>
                </div>
            </div>

            <div className="ai-prompt-heading">
                <span>Example future prompts</span>
                <span className="ai-prompt-heading__future">Not interactive</span>
            </div>
            <ul className="prompt-list" aria-label="Examples of possible future prompts">
                {suggestedPrompts.map((prompt) => (
                    <li className="prompt-chip" key={prompt}>{prompt}</li>
                ))}
            </ul>

            {!compact && (
                <div className="ai-disclosure">
                    <span className="ai-disclosure__dot" />
                    <span>Live Jira metrics stay in this dashboard. No Jira data is sent to an AI service in this phase.</span>
                </div>
            )}
        </section>
    );
}

export default AIAssistantPanel;
