const test = require('node:test');
const { before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
    generateAssistantReply,
    validatePayload,
    validateMetricConsistency,
    deriveMetricRelationships,
    MODEL,
    MAX_COMPLETION_TOKENS
} = require('./assistantService.js');

const originalConsoleInfo = console.info;
before(() => {
    console.info = () => {};
});
after(() => {
    console.info = originalConsoleInfo;
});

const completeMetrics = {
    total: { value: 19, complete: true },
    unresolved: { value: 19, complete: true },
    completed: { value: 2, complete: true },
    overdue: { value: 1, complete: true },
    dueSoon: { value: 2, complete: true },
    blocked: { value: 1, complete: true },
    unresolvedBlockers: { value: 1, complete: true },
    stale: { value: 3, complete: true }
};

function captureLogger() {
    const entries = [];
    return {
        entries,
        logger: { info: (event, fields) => entries.push({ event, fields }) }
    };
}

test('validates a bounded question and keeps missing metrics unavailable', () => {
    const normalized = validatePayload({ question: 'What should I know?' });

    assert.equal(normalized.dataStatus, 'unavailable');
    assert.equal(normalized.metrics.total.value, null);
    assert.equal(normalized.metrics.total.status, 'unavailable');
    assert.throws(() => validatePayload({ question: 'x'.repeat(1201) }), /characters or fewer/);
});

test('accepts short, medium, and maximum-length questions without changing their meaning', async () => {
    for (const question of [
        'Define Total.',
        `Explain how the verified project metrics relate. ${'Please keep the reasoning grounded in the aggregate counts. '.repeat(6)}`,
        `What can these visible Jira aggregates establish? ${'Use only the values and definitions supplied. '.repeat(24)}`
    ]) {
        const boundedQuestion = question.slice(0, 1200);
        let sentQuestion;
        const result = await generateAssistantReply({ question: boundedQuestion, metrics: completeMetrics }, async (request) => {
            sentQuestion = request.messages.at(-1).content;
            return { choices: [{ finish_reason: 'end_turn', message: { content: 'Verified aggregate explanation.' } }] };
        });

        assert.equal(result.complete, true);
        assert.match(sentQuestion, new RegExp(`Question: ${boundedQuestion.slice(0, 20)}`));
    }
});

test('allows unresolved and Done-category counts to overlap without requiring a sum to Total', async () => {
    const captured = captureLogger();
    let sentRequest;
    const result = await generateAssistantReply({
        question: 'Why do these metrics differ?',
        scope: 'selected-project',
        metrics: completeMetrics
    }, async (request) => {
        sentRequest = request;
        return {
            choices: [{ finish_reason: 'end_turn', message: { content: 'The metrics are different Jira dimensions.' } }],
            usage: { input_tokens: 300, output_tokens: 15 }
        };
    }, { logger: captured.logger });

    assert.equal(validateMetricConsistency(validatePayload({ question: 'Check.', metrics: completeMetrics }).metrics).length, 0);
    assert.equal(result.ok, true);
    assert.equal(result.complete, true);
    assert.equal(sentRequest.model, MODEL);
    assert.equal(sentRequest.max_completion_tokens, 1200);
    assert.equal(MAX_COMPLETION_TOKENS, 1200);
    const prompt = sentRequest.messages.map((message) => message.content).join('\n');
    assert.match(prompt, /Unresolved and Completed are independent dimensions and can overlap/);
    assert.match(prompt, /Never assume Unresolved plus Completed must equal Total/);
    assert.match(prompt, /Do not make a categorical judgment about overall project or backlog risk from these metrics/);
    assert.match(prompt, /Count of visible issues with no Jira resolution/);
    assert.match(prompt, /statusCategory Done/);
    assert.match(prompt, /"unresolved"/);
    assert.doesNotMatch(prompt, /\bopen\b/i);

    const diagnostic = captured.entries[0].fields;
    assert.equal(diagnostic.outcome, 'success');
    assert.equal(diagnostic.finishReason, 'end_turn');
    assert.equal(diagnostic.inputTokens, 300);
    assert.equal(diagnostic.outputTokens, 15);
});

test('derives that both Done-category issues are unresolved when Unresolved equals Total', async () => {
    let sentRequest;
    const result = await generateAssistantReply({
        question: 'How many completed issues are unresolved?',
        metrics: completeMetrics
    }, async (request) => {
        sentRequest = request;
        return { choices: [{ finish_reason: 'end_turn', message: { content: 'Both completed issues are unresolved.' } }] };
    });

    assert.equal(result.complete, true);
    const userContent = sentRequest.messages.at(-1).content;
    const relationshipLine = userContent.split('\n').find((line) => line.startsWith('Deterministic metric relationships: '));
    assert.ok(relationshipLine);
    assert.deepEqual(JSON.parse(relationshipLine.slice('Deterministic metric relationships: '.length)), {
        status: 'derived',
        unresolvedCompletedOverlap: { minimum: 2, maximum: 2, exact: true }
    });
});

test('reports an overlap range when counts do not establish the exact value', () => {
    const metrics = validatePayload({
        question: 'Explain the overlap.',
        metrics: {
            total: { value: 10, complete: true },
            unresolved: { value: 8, complete: true },
            completed: { value: 6, complete: true }
        }
    }).metrics;

    assert.deepEqual(deriveMetricRelationships(metrics), {
        status: 'derived',
        unresolvedCompletedOverlap: { minimum: 4, maximum: 6, exact: false }
    });
});

test('does not invent an overlap when complete counts allow zero through three', () => {
    const metrics = validatePayload({
        question: 'Explain the overlap.',
        metrics: {
            total: { value: 19, complete: true },
            unresolved: { value: 10, complete: true },
            completed: { value: 3, complete: true }
        }
    }).metrics;

    assert.deepEqual(deriveMetricRelationships(metrics), {
        status: 'derived',
        unresolvedCompletedOverlap: { minimum: 0, maximum: 3, exact: false }
    });
});

test('does not derive overlap bounds from partial counts', () => {
    const metrics = validatePayload({
        question: 'Explain the overlap.',
        metrics: {
            total: { value: 19, complete: true },
            unresolved: { value: 19, complete: true },
            completed: { value: 2, complete: false }
        }
    }).metrics;

    assert.deepEqual(deriveMetricRelationships(metrics), {
        status: 'not-derived',
        reason: 'Total, Unresolved, and Completed must all be complete.'
    });
});

test('derives an exact zero overlap from complete zero counts', () => {
    const metrics = validatePayload({
        question: 'Explain the overlap.',
        metrics: {
            total: { value: 0, complete: true },
            unresolved: { value: 0, complete: true },
            completed: { value: 0, complete: true }
        }
    }).metrics;

    assert.deepEqual(deriveMetricRelationships(metrics), {
        status: 'derived',
        unresolvedCompletedOverlap: { minimum: 0, maximum: 0, exact: true }
    });
});

test('does not derive an overlap when a required metric is unavailable', () => {
    const metrics = validatePayload({
        question: 'Explain the overlap.',
        metrics: {
            total: { value: 19, complete: true },
            unresolved: { value: 19, complete: true },
            completed: { value: null, complete: false }
        }
    }).metrics;

    assert.deepEqual(deriveMetricRelationships(metrics), {
        status: 'not-derived',
        reason: 'Total, Unresolved, and Completed must all be complete.'
    });
});

test('does not infer relationships between independent unresolved subsets', () => {
    const metrics = validatePayload({
        question: 'Explain the signals.',
        metrics: {
            ...completeMetrics,
            overdue: { value: 5, complete: true },
            dueSoon: { value: 7, complete: true },
            blocked: { value: 4, complete: true },
            stale: { value: 8, complete: true }
        }
    }).metrics;

    assert.deepEqual(deriveMetricRelationships(metrics), {
        status: 'derived',
        unresolvedCompletedOverlap: { minimum: 2, maximum: 2, exact: true }
    });
});

test('maps the legacy metric key to Unresolved and never forwards it as Open to the model', async () => {
    let sentRequest;
    const legacyMetrics = { ...completeMetrics };
    legacyMetrics.open = legacyMetrics.unresolved;
    delete legacyMetrics.unresolved;

    const result = await generateAssistantReply({
        question: 'Explain unresolved work.',
        metrics: legacyMetrics
    }, async (request) => {
        sentRequest = request;
        return { choices: [{ finish_reason: 'end_turn', message: { content: 'Unresolved means no Jira resolution is set.' } }] };
    });

    assert.equal(result.ok, true);
    const prompt = sentRequest.messages.map((message) => message.content).join('\n');
    assert.match(prompt, /"unresolved"/);
    assert.doesNotMatch(prompt, /\bopen\b/i);
});

test('rejects subset counts that exceed a complete parent count without calling the LLM', async () => {
    let called = false;
    const result = await generateAssistantReply({
        question: 'Explain the counts.',
        metrics: { ...completeMetrics, unresolved: { value: 20, complete: true } }
    }, async () => {
        called = true;
        return { choices: [] };
    });

    assert.equal(result.ok, false);
    assert.equal(result.code, 'metrics_inconsistent');
    assert.equal(result.retryable, false);
    assert.equal(called, false);
});

test('does not flag a partial Total as a complete upper bound', async () => {
    const result = await generateAssistantReply({
        question: 'Summarize the current counts.',
        metrics: { ...completeMetrics, total: { value: 10, complete: false }, unresolved: { value: 19, complete: true } }
    }, async () => ({ choices: [{ finish_reason: 'end_turn', message: { content: 'The total is partial.' } }] }));

    assert.equal(result.ok, true);
    assert.equal(result.dataStatus, 'partial');
});

test('rejects malformed metric values instead of converting them into zeros or asking AI to explain them', async () => {
    let called = false;
    const result = await generateAssistantReply({
        question: 'Explain these metrics.',
        metrics: { ...completeMetrics, total: { value: -1, complete: true } }
    }, async () => {
        called = true;
        return { choices: [] };
    });

    assert.equal(result.ok, false);
    assert.equal(result.code, 'invalid_metrics');
    assert.equal(called, false);
});

test('returns an actual successful answer and does not truncate it at a character cap', async () => {
    const reply = 'Verified answer. '.repeat(180);
    const result = await generateAssistantReply({ question: 'Summarize the verified counts.', metrics: completeMetrics }, async () => ({
        choices: [{ finish_reason: 'end_turn', message: { content: reply } }]
    }));

    assert.equal(result.ok, true);
    assert.equal(result.complete, true);
    assert.equal(result.reply, reply.trim());
    assert.ok(result.reply.length > 2400);
});

test('marks token-limited and non-terminal finish reasons as incomplete', async () => {
    for (const finishReason of ['max_tokens', 'stop_sequence', 'tool_use', undefined]) {
        const result = await generateAssistantReply({ question: 'Explain the metrics.', metrics: completeMetrics }, async () => ({
            choices: [{ finish_reason: finishReason, message: { content: 'A partial answer.' } }]
        }));
        assert.equal(result.ok, true);
        assert.equal(result.complete, false);
        assert.equal(result.code, 'incomplete_response');
    }
});

test('builds a bounded continuation request from the original question and accumulated answer', async () => {
    let sentRequest;
    const result = await generateAssistantReply({
        question: 'Give a detailed project health analysis.',
        history: [{ role: 'user', text: 'Previous question.' }, { role: 'assistant', text: 'Previous answer.' }],
        continuation: { previousAnswer: 'Current answer part: verified overdue issues exist.' },
        scope: 'selected-project',
        metrics: completeMetrics
    }, async (request) => {
        sentRequest = request;
        return { choices: [{ finish_reason: 'max_tokens', message: { content: 'Next answer part.' } }] };
    });

    assert.equal(result.ok, true);
    assert.equal(result.complete, false);
    assert.deepEqual(sentRequest.messages.slice(-3).map(({ role }) => role), ['user', 'assistant', 'user']);
    assert.match(sentRequest.messages.at(-3).content, /Give a detailed project health analysis/);
    assert.equal(sentRequest.messages.at(-2).content, 'Current answer part: verified overdue issues exist.');
    assert.match(sentRequest.messages.at(-1).content, /CONTINUATION MODE: this is the same answer/);
    assert.match(sentRequest.messages.at(-1).content, /immutable prefix/);
    assert.match(sentRequest.messages.at(-1).content, /only missing material/);
    assert.match(sentRequest.messages.at(-1).content, /only a short closing sentence/);
});

test('makes the exact repeated-incomplete continuation a distinct provider request and preserves context for manual recovery', async () => {
    const question = 'Analyze project health in maximum detail. Explain every metric, identify relationships between metrics, discuss possible risks, give a prioritized action plan, and explain data limitations. Do not invent issue-level details.';
    const previousAnswer = '## Project health\n\nThe verified counts show the current aggregate state.';
    const providerRequests = [];
    const invokeProvider = async (payload, reply, finishReason) => generateAssistantReply(payload, async (request) => {
        providerRequests.push(request);
        return { choices: [{ finish_reason: finishReason, message: { content: reply } }] };
    });

    const initial = await invokeProvider({ question, metrics: completeMetrics }, previousAnswer, 'max_tokens');
    const repeated = await invokeProvider({
        question,
        metrics: completeMetrics,
        continuation: { previousAnswer }
    }, previousAnswer, 'max_tokens');
    const recovered = await invokeProvider({
        question,
        metrics: completeMetrics,
        continuation: { previousAnswer, previousChunkWasDuplicate: true }
    }, '## Remaining analysis\n\nThe main data limitation is the lack of issue-level detail.', 'end_turn');

    assert.equal(initial.complete, false);
    assert.equal(repeated.complete, false);
    assert.equal(repeated.reply, previousAnswer);
    assert.equal(recovered.complete, true);
    assert.notDeepEqual(providerRequests[1].messages, providerRequests[0].messages);
    assert.match(providerRequests[1].messages.at(-3).content, new RegExp(question.slice(0, 40)));
    assert.equal(providerRequests[1].messages.at(-2).content, previousAnswer);
    assert.match(providerRequests[1].messages.at(-1).content, /CONTINUATION MODE/);
    assert.match(providerRequests[1].messages[0].content, /treat that prior assistant answer as text already delivered/);
    assert.equal(providerRequests[2].messages.at(-3).content, providerRequests[1].messages.at(-3).content);
    assert.equal(providerRequests[2].messages.at(-2).content, previousAnswer);
    assert.match(providerRequests[2].messages.at(-1).content, /CONTINUATION RETRY/);
    assert.match(providerRequests[2].messages.at(-1).content, /Do not reproduce any sentence/);
});

test('tells a manually retried duplicate continuation to produce new content', async () => {
    let sentRequest;
    await generateAssistantReply({
        question: 'Give a detailed project health analysis.',
        continuation: {
            previousAnswer: 'The verified findings are listed above.',
            previousChunkWasDuplicate: true
        },
        metrics: completeMetrics
    }, async (request) => {
        sentRequest = request;
        return { choices: [{ finish_reason: 'max_tokens', message: { content: 'Another partial section.' } }] };
    });

    assert.match(sentRequest.messages.at(-1).content, /CONTINUATION RETRY/);
    assert.match(sentRequest.messages.at(-1).content, /Do not reproduce any sentence/);
    assert.match(sentRequest.messages.at(-1).content, /new, not-yet-covered point/);
});

test('rejects an overlong continuation instead of truncating its history', async () => {
    let called = false;
    const result = await generateAssistantReply({
        question: 'Continue.',
        continuation: { previousAnswer: 'a'.repeat(24_001) },
        metrics: completeMetrics
    }, async () => {
        called = true;
        return { choices: [] };
    });

    assert.equal(result.ok, false);
    assert.equal(result.code, 'invalid_input');
    assert.equal(called, false);
});

test('returns a retryable incomplete-response error when a continuation sends no text', async () => {
    const result = await generateAssistantReply({
        question: 'Explain the metrics.',
        continuation: { previousAnswer: 'Verified health findings so far.' },
        metrics: completeMetrics
    }, async () => ({
        choices: [{ finish_reason: 'max_tokens', message: { content: '' } }]
    }));

    assert.equal(result.ok, false);
    assert.equal(result.code, 'incomplete_response');
    assert.equal(result.retryable, true);
});

test('classifies rate limit, authorization, configuration, timeout, and service failures', async () => {
    const cases = [
        [{ status: 429, code: 'FORGE_LLMS_USAGE_QUOTA_EXCEEDED', name: 'ForgeLlmAPIError' }, 'rate_limited', true],
        [{ status: 401, code: 'AUTH_FAILED', name: 'ForgeLlmAPIError' }, 'authorization', false],
        [{ status: 403, code: 'FORBIDDEN', name: 'ForgeLlmAPIError' }, 'authorization', false],
        [{ status: 404, code: 'MODEL_NOT_FOUND', name: 'ForgeLlmAPIError' }, 'configuration', false],
        [{ status: 408, code: 'REQUEST_TIMEOUT', name: 'ForgeLlmAPIError' }, 'timeout', true],
        [{ status: 503, code: 'UPSTREAM_UNAVAILABLE', name: 'ForgeLlmAPIError', traceId: 'safe-trace-1' }, 'service_failure', true],
        [Object.assign(new Error('private upstream response'), { code: 'ETIMEDOUT' }), 'timeout', true]
    ];

    for (const [error, expectedCode, retryable] of cases) {
        const result = await generateAssistantReply({ question: 'Summarize these counts.', metrics: completeMetrics }, async () => {
            throw error;
        });
        assert.equal(result.ok, false);
        assert.equal(result.code, expectedCode);
        assert.equal(result.retryable, retryable);
        assert.equal(result.message.includes('private upstream response'), false);
    }
});

test('returns a soft timeout before the standard Forge resolver ceiling', async () => {
    const captured = captureLogger();
    const result = await generateAssistantReply({ question: 'Explain the metrics.', metrics: completeMetrics }, () => new Promise(() => {}), {
        logger: captured.logger,
        timeoutMs: 5
    });

    assert.equal(result.ok, false);
    assert.equal(result.code, 'timeout');
    assert.equal(result.retryable, true);
    assert.equal(captured.entries[0].fields.outcome, 'timeout');
    assert.equal(captured.entries[0].fields.errorCode, 'JIRAPILOT_LLM_TIMEOUT');
});

test('logs safe request diagnostics but never logs prompts, history, or raw errors', async () => {
    const captured = captureLogger();
    const result = await generateAssistantReply({
        question: 'Confidential user prompt marker',
        history: [{ role: 'user', text: 'Private previous message marker' }],
        metrics: completeMetrics
    }, async () => {
        throw Object.assign(new Error('raw response body marker'), {
            name: 'ForgeLlmAPIError',
            status: 502,
            code: 'UPSTREAM_FAILURE',
            traceId: 'trace-123'
        });
    }, { logger: captured.logger });

    const diagnosticText = JSON.stringify(captured.entries);
    assert.equal(result.code, 'service_failure');
    assert.match(diagnosticText, /durationMs/);
    assert.match(diagnosticText, /502/);
    assert.match(diagnosticText, /UPSTREAM_FAILURE/);
    assert.match(diagnosticText, /trace-123/);
    assert.doesNotMatch(diagnosticText, /Confidential user prompt marker|Private previous message marker|raw response body marker/);
});

test('rejects common sensitive user text before calling the LLM', async () => {
    let called = false;
    const result = await generateAssistantReply({
        question: 'Please check person@example.com',
        metrics: completeMetrics
    }, async () => {
        called = true;
        return { choices: [] };
    });

    assert.equal(result.code, 'sensitive_input');
    assert.equal(called, false);
});
