import React, { useState } from 'react';
import Icon from './Icon';

const suggestedPrompts = [
    'Summarize project health',
    'Find delivery risks',
    'Prepare a weekly update'
];

function AIAssistantPanel({ compact = false, projectName = 'your projects' }) {
    const [selectedPrompt, setSelectedPrompt] = useState(null);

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
                    <span className="ai-preview-card__label">ROVO NOT CONNECTED</span>
                    <p>AI recommendations for {projectName} will be available after the planned Rovo integration in Phase 4.</p>
                </div>
            </div>

            <div className="ai-prompt-heading">
                <span>Try asking</span>
                <span className="ai-prompt-heading__future">Rovo connection planned</span>
            </div>
            <div className="prompt-list">
                {suggestedPrompts.map((prompt) => (
                    <button
                        type="button"
                        className={`prompt-chip${selectedPrompt === prompt ? ' prompt-chip--selected' : ''}`}
                        key={prompt}
                        onClick={() => setSelectedPrompt(prompt)}
                    >
                        {prompt}<Icon name="arrow" size={13} />
                    </button>
                ))}
            </div>

            {selectedPrompt && (
                <p className="ai-feedback" role="status">
                    “{selectedPrompt}” is ready for the planned Rovo integration. No AI service is connected in this preview.
                </p>
            )}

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
