import React, { useEffect, useRef, useState } from 'react';
import { invoke } from '@forge/bridge';
import Icon from './Icon';
import { appendContinuation, renderAssistantMarkdown } from './assistantMarkdown';

const METRIC_KEYS = [
    ['total', 'Total issues'],
    ['unresolved', 'Unresolved issues', 'open'],
    ['completed', 'Done category'],
    ['overdue', 'Overdue'],
    ['dueSoon', 'Due soon'],
    ['blocked', 'Blocked issues'],
    ['unresolvedBlockers', 'Unresolved blockers'],
    ['stale', 'Stale issues']
];
const MAX_CHAT_HISTORY_MESSAGES = 8;
const MAX_CHAT_HISTORY_CHARS = 28_000;
const AI_REQUEST_TIMEOUT_MS = 23_000;

const ERROR_MESSAGES = {
    rate_limited: 'Atlassian AI is rate limited or the app has reached its usage quota. Wait before retrying.',
    authorization: 'Atlassian AI is not enabled or this app/site is not authorized. Ask an administrator to check the Forge LLM app update.',
    configuration: 'The Forge LLM request configuration was rejected. Check the enabled model and app configuration before trying again.',
    timeout: 'The AI request timed out before JiraPilot received a complete answer. It may still finish on Atlassian’s side; retrying can start another billable request.',
    service_failure: 'Atlassian AI could not complete this request. Check the service status and try again later.',
    incomplete_response: 'Atlassian AI returned no complete answer. You can retry this request.',
    no_new_continuation: 'Atlassian AI repeated existing text instead of adding to the answer. Your current answer is preserved; retry the continuation for new text.',
    invalid_metrics: 'Some Jira metrics could not be validated. Refresh the dashboard before asking AI to interpret them.',
    metrics_inconsistent: 'The Jira aggregates do not reconcile with their documented scope. Refresh and verify them before asking AI to explain the discrepancy.',
    invalid_input: 'Check the message length and try again.',
    sensitive_input: 'Remove personal contact details, issue keys, and credentials before sending this chat.'
};

function safeMetricPayload(metrics) {
    return METRIC_KEYS.reduce((result, [key, , sourceKey = key]) => {
        const metric = metrics?.[sourceKey];
        const value = Number.isSafeInteger(metric?.value) && metric.value >= 0 ? metric.value : null;
        result[key] = {
            value,
            complete: value !== null && metric?.complete === true
        };
        return result;
    }, {});
}

function buildChatHistory(messages) {
    const selected = [];
    let totalLength = 0;

    for (let index = messages.length - 1; index >= 0 && selected.length < MAX_CHAT_HISTORY_MESSAGES; index -= 1) {
        const message = messages[index];
        if (totalLength + message.text.length > MAX_CHAT_HISTORY_CHARS) break;
        selected.unshift({ role: message.role, text: message.text });
        totalLength += message.text.length;
    }

    return selected;
}

function metricPresentation(metric) {
    if (!metric || metric.value == null) return { value: 'Unavailable', status: 'Unavailable' };
    if (metric.complete) return { value: metric.value.toLocaleString(), status: 'Verified' };
    return { value: `≥${metric.value.toLocaleString()}`, status: 'Partial' };
}

function getBridgeErrorCode(error) {
    const status = Number(error?.status);
    const name = typeof error?.name === 'string' ? error.name.toLowerCase() : '';
    const code = typeof error?.code === 'string' ? error.code.toLowerCase() : '';
    if (status === 429 || /rate_limit|quota|token_limit/.test(code)) return 'rate_limited';
    if (status === 401 || status === 403) return 'authorization';
    if (status === 408 || status === 504 || name.includes('timeout') || name === 'aborterror' || /timeout|timed_out/.test(code)) return 'timeout';
    return 'service_failure';
}

function getSafeMessage(code) {
    return ERROR_MESSAGES[code] || ERROR_MESSAGES.service_failure;
}

function safeRequestReference(requestId) {
    return typeof requestId === 'string' && /^[a-f0-9-]{36}$/i.test(requestId)
        ? ` Reference: ${requestId}`
        : '';
}

function AIAssistantPanel({
    compact = false,
    projectName = 'All projects',
    scope = 'all-visible-projects',
    projectScopeKey = 'all',
    metrics = {},
    onNavigate,
    requestTimeoutMs = AI_REQUEST_TIMEOUT_MS
}) {
    const [messages, setMessages] = useState([]);
    const [pendingQuestion, setPendingQuestion] = useState('');
    const [draft, setDraft] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [error, setError] = useState(null);
    const [retryRequest, setRetryRequest] = useState(null);
    const [continuationState, setContinuationState] = useState(null);
    const [isContinuing, setIsContinuing] = useState(false);
    const requestSequence = useRef(0);
    const activeRequest = useRef(null);

    useEffect(() => {
        requestSequence.current += 1;
        activeRequest.current = null;
        setMessages([]);
        setPendingQuestion('');
        setDraft('');
        setError(null);
        setRetryRequest(null);
        setContinuationState(null);
        setIsContinuing(false);
        setIsSending(false);

        // Ignore a resolver result if this panel is closed or the selected Jira scope changes.
        return () => {
            requestSequence.current += 1;
            activeRequest.current = null;
        };
    }, [projectScopeKey]);

    const applySuccessfulResult = (result, requestPayload, displayQuestion, answerChain, currentRequest, preserveDraft = false) => {
        const assistantMessageId = answerChain?.messageId || `assistant-${currentRequest}`;
        const answer = answerChain
            ? appendContinuation(answerChain.answer, result.reply)
            : result.reply.trim();

        setError(null);
        setRetryRequest(null);
        if (answerChain && result.complete !== true && answer === answerChain.answer) {
            const retryPayload = {
                ...requestPayload,
                continuation: {
                    ...requestPayload.continuation,
                    previousChunkWasDuplicate: true
                }
            };
            setError({
                code: 'no_new_continuation',
                message: ERROR_MESSAGES.no_new_continuation,
                retryable: true
            });
            setRetryRequest({ requestPayload: retryPayload, displayQuestion, answerChain });
            setPendingQuestion('');
            return;
        }

        if (answerChain) {
            setMessages((current) => current.map((message) => (
                message.id === assistantMessageId
                    ? { ...message, text: answer, complete: result.complete === true }
                    : message
            )));
        } else {
            setMessages((current) => [
                ...current,
                { id: `user-${currentRequest}`, role: 'user', text: displayQuestion, complete: true },
                { id: assistantMessageId, role: 'assistant', text: answer, complete: result.complete === true }
            ]);
        }
        setPendingQuestion('');
        if (preserveDraft) {
            setDraft((currentDraft) => currentDraft === displayQuestion ? '' : currentDraft);
        } else {
            setDraft('');
        }
        if (result.complete !== true) {
            const nextAnswerChain = {
                messageId: assistantMessageId,
                question: answerChain?.question || displayQuestion,
                history: answerChain?.history || requestPayload.history,
                answer
            };
            setContinuationState(nextAnswerChain);
            setError({
                code: 'incomplete_response',
                message: 'The answer may be incomplete. Select Continue to ask JiraPilot to finish it.',
                retryable: false
            });
        } else {
            setContinuationState(null);
        }
    };

    const sendRequest = async (requestPayload, displayQuestion, answerChain = null) => {
        if (activeRequest.current !== null) return;

        const currentRequest = ++requestSequence.current;
        activeRequest.current = currentRequest;
        const continuing = Boolean(answerChain);
        setError(null);
        setRetryRequest(null);
        setPendingQuestion(continuing ? '' : displayQuestion);
        setIsContinuing(continuing);
        if (!continuing) setContinuationState(null);
        setIsSending(true);

        let timeoutId;
        let clientTimedOut = false;
        try {
            const invokePromise = Promise.resolve().then(() => invoke('generateAssistantResponse', requestPayload));
            // Forge's resolver soft deadline and the bridge's client deadline can race. If the
            // bridge deadline wins but the resolver still returns useful text, keep that text
            // unless the user has already started a newer request or changed Jira scope.
            invokePromise.then((lateResult) => {
                if (!clientTimedOut || currentRequest !== requestSequence.current
                    || !lateResult?.ok || typeof lateResult.reply !== 'string' || !lateResult.reply.trim()) return;

                setTimeout(() => {
                    if (clientTimedOut && currentRequest === requestSequence.current) {
                        applySuccessfulResult(lateResult, requestPayload, displayQuestion, answerChain, currentRequest, true);
                    }
                }, 0);
            }, () => {});
            const deadlinePromise = new Promise((resolve, reject) => {
                timeoutId = setTimeout(() => {
                    clientTimedOut = true;
                    const timeoutError = new Error('The Forge bridge did not return before the client deadline.');
                    timeoutError.name = 'TimeoutError';
                    timeoutError.code = 'JIRAPIL_CLIENT_TIMEOUT';
                    reject(timeoutError);
                }, requestTimeoutMs);
            });
            const result = await Promise.race([invokePromise, deadlinePromise]);
            if (currentRequest !== requestSequence.current) return;

            if (result?.ok && typeof result.reply === 'string' && result.reply.trim()) {
                applySuccessfulResult(result, requestPayload, displayQuestion, answerChain, currentRequest);
                return;
            }

            const code = typeof result?.code === 'string' ? result.code : 'service_failure';
            const retryable = result?.retryable === true;
            setPendingQuestion('');
            if (!continuing) setDraft(requestPayload.question || '');
            setError({
                code,
                message: `${getSafeMessage(code)}${safeRequestReference(result?.requestId)}`,
                retryable
            });
            if (retryable) setRetryRequest({ requestPayload, displayQuestion, answerChain });
        } catch (bridgeError) {
            if (currentRequest !== requestSequence.current) return;
            const code = getBridgeErrorCode(bridgeError);
            const retryable = ['rate_limited', 'timeout', 'service_failure'].includes(code);
            setPendingQuestion('');
            if (!continuing) setDraft(requestPayload.question || '');
            setError({ code, message: getSafeMessage(code), retryable });
            if (retryable) setRetryRequest({ requestPayload, displayQuestion, answerChain });
        } finally {
            if (timeoutId) clearTimeout(timeoutId);
            if (currentRequest === requestSequence.current) {
                activeRequest.current = null;
                setIsSending(false);
                setIsContinuing(false);
            }
        }
    };

    const handleSubmit = (event) => {
        event.preventDefault();
        const question = draft.trim();
        if (!question || isSending) return;

        const requestPayload = {
            question,
            history: buildChatHistory(messages),
            scope,
            metrics: safeMetricPayload(metrics)
        };
        sendRequest(requestPayload, question);
    };

    const handleContinue = () => {
        if (!continuationState) return;
        const requestPayload = {
            question: continuationState.question,
            history: continuationState.history,
            continuation: { previousAnswer: continuationState.answer },
            scope,
            metrics: safeMetricPayload(metrics)
        };
        sendRequest(requestPayload, continuationState.question, continuationState);
    };

    const canContinue = Boolean(continuationState
        && messages.some((message) => message.id === continuationState.messageId && message.complete === false));

    return (
        <section className={`panel ai-panel${compact ? ' ai-panel--compact' : ''}`} aria-labelledby={compact ? undefined : 'ai-assistant-title'}>
            <div className="ai-panel__topline">
                <div className="ai-panel__title-wrap">
                    <div className="ai-panel__spark"><Icon name="sparkles" size={18} /></div>
                    <div>
                        <p className="eyebrow">JIRAPILOT INTELLIGENCE</p>
                        <h2 id={compact ? undefined : 'ai-assistant-title'}>AI Assistant</h2>
                    </div>
                </div>
                <span className="preview-pill">Forge AI</span>
            </div>

            {compact ? (
                <div className="ai-compact-content">
                    <p>Ask about verified Jira aggregates for {projectName}. Incomplete metrics are identified as partial or unavailable.</p>
                    {onNavigate && (
                        <button className="ai-open-button" type="button" onClick={() => onNavigate('assistant')}>
                            Open AI Assistant <span aria-hidden="true">→</span>
                        </button>
                    )}
                </div>
            ) : (
                <>
                    <div className="ai-disclosure" role="note">
                        <span className="ai-disclosure__dot" />
                        <span>
                            When you send a message, your question, recent chat, and the aggregate counts below go to Atlassian-hosted AI. JiraPilot does not automatically send issue descriptions, comments, issue keys, or people fields. Do not paste issue text or enter names, contact details, confidential text, or credentials. AI responses can be inaccurate; verify decisions against Jira.
                        </span>
                    </div>

                    <div className="ai-metric-summary" aria-label={`Aggregate metrics for ${projectName}`}>
                        <div className="ai-metric-summary__heading">
                            <strong>{projectName}</strong>
                            <span>Aggregate Jira data · independent metrics</span>
                        </div>
                        <div className="ai-metric-summary__grid">
                            {METRIC_KEYS.map(([key, label, sourceKey = key]) => {
                                const metric = metricPresentation(metrics[sourceKey]);
                                return (
                                    <div className={`ai-metric${metric.status === 'Unavailable' ? ' ai-metric--unavailable' : metric.status === 'Partial' ? ' ai-metric--partial' : ''}`} key={key}>
                                        <span>{label}</span>
                                        <strong>{metric.value}</strong>
                                        <small>{metric.status}</small>
                                    </div>
                                );
                            })}
                        </div>
                        <details className="ai-metric-definitions">
                            <summary>Metric definitions</summary>
                            <p><strong>Total:</strong> unique visible issues in the selected scope.</p>
                            <p><strong>Unresolved:</strong> visible issues with empty resolution. This can overlap with <strong>Done category</strong>, which counts issues currently in Jira’s Done status category.</p>
                            <p>These are separate Jira dimensions; do not add them as if they partition Total.</p>
                        </details>
                    </div>

                    <div className="ai-conversation" aria-label="AI assistant conversation" aria-live="polite" aria-relevant="additions">
                        {messages.length === 0 && !pendingQuestion && (
                            <p className="ai-conversation__empty">Ask about the verified counts above. Unresolved and Done-category counts can overlap.</p>
                        )}
                        {messages.map((message, index) => (
                            <article className={`ai-message ai-message--${message.role}`} key={`${message.role}-${index}`}>
                                <strong>{message.role === 'user' ? 'You' : 'JiraPilot AI'}</strong>
                                {message.role === 'assistant' ? (
                                    <div className="ai-markdown">{renderAssistantMarkdown(message.text)}</div>
                                ) : (
                                    <p>{message.text}</p>
                                )}
                                {message.role === 'assistant' && message.complete === false && (
                                    <span className="ai-incomplete-badge">Response may be incomplete</span>
                                )}
                                {message.role === 'assistant' && message.complete === true && (
                                    <span className="ai-complete-badge">Answer complete</span>
                                )}
                            </article>
                        ))}
                        {pendingQuestion && (
                            <article className="ai-message ai-message--user" aria-label="Question being sent">
                                <strong>You</strong>
                                <p>{pendingQuestion}</p>
                            </article>
                        )}
                        {isSending && <p className="ai-sending" role="status">{isContinuing ? 'Continuing response…' : 'Sending to Atlassian AI…'}</p>}
                    </div>

                    {error && (
                        <div className={`ai-error${['incomplete_response', 'no_new_continuation'].includes(error.code) ? ' ai-error--incomplete' : ''}`} role={error.code === 'incomplete_response' ? 'status' : 'alert'}>
                            <p>{error.message}</p>
                            {error.retryable && retryRequest && (
                                <button className="ai-retry-button" type="button" disabled={isSending} onClick={() => sendRequest(retryRequest.requestPayload, retryRequest.displayQuestion, retryRequest.answerChain)}>
                                    {isSending ? 'Retrying…' : retryRequest.answerChain ? 'Retry continuation' : 'Retry request'}
                                </button>
                            )}
                            {error.code === 'incomplete_response' && canContinue && (
                                <button className="ai-retry-button" type="button" disabled={isSending} onClick={handleContinue}>
                                    Continue response
                                </button>
                            )}
                        </div>
                    )}

                    {!error && canContinue && (
                        <div className="ai-incomplete-actions" role="status">
                            <span>The answer stopped before a normal end-of-turn.</span>
                            <button className="ai-retry-button" type="button" disabled={isSending} onClick={handleContinue}>
                                Continue response
                            </button>
                        </div>
                    )}

                    <form className="ai-chat-form" onSubmit={handleSubmit}>
                        <label htmlFor="ai-question">Your question</label>
                        <textarea
                            id="ai-question"
                            value={draft}
                            onChange={(event) => {
                                setDraft(event.target.value);
                                setRetryRequest(null);
                            }}
                            maxLength={1200}
                            rows={3}
                            placeholder="For example: Which verified signals need attention?"
                            disabled={isSending}
                        />
                        <div className="ai-chat-form__footer">
                            <span>Up to 1,200 characters. Sending and retrying are explicit AI requests.</span>
                            <button className="ai-send-button" type="submit" disabled={isSending || !draft.trim()}>
                                {isSending ? 'Sending…' : 'Send'}
                            </button>
                        </div>
                    </form>
                </>
            )}
        </section>
    );
}

export default AIAssistantPanel;
