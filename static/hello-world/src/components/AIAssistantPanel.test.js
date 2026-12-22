import React from 'react';
import ReactDOM from 'react-dom';
import { act, Simulate } from 'react-dom/test-utils';
import { invoke } from '@forge/bridge';
import AIAssistantPanel from './AIAssistantPanel';

jest.mock('@forge/bridge', () => ({ invoke: jest.fn() }));

async function flushRequest() {
    await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
    });
}

describe('AIAssistantPanel request reliability', () => {
    let container;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        invoke.mockReset();
    });

    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        jest.useRealTimers();
        container.remove();
    });

    function renderPanel(props = {}) {
        act(() => {
            ReactDOM.render(
                <AIAssistantPanel
                    projectName="Example project"
                    projectScopeKey="1"
                    scope="selected-project"
                    metrics={{
                        total: { value: 19, complete: true },
                        open: { value: 19, complete: true },
                        completed: { value: 2, complete: true }
                    }}
                    {...props}
                />,
                container
            );
        });
    }

    function enterQuestion(question) {
        const input = container.querySelector('#ai-question');
        act(() => {
            input.value = question;
            Simulate.change(input, { target: { value: question } });
        });
    }

    async function submitQuestion() {
        await act(async () => {
            Simulate.submit(container.querySelector('.ai-chat-form'));
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    }

    async function clickButton(label) {
        const button = [...container.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
        expect(button).toBeTruthy();
        await act(async () => {
            Simulate.click(button);
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    }

    it('does not call Forge LLM until the user sends a question', () => {
        renderPanel();
        expect(invoke).not.toHaveBeenCalled();
        const metricLabels = [...container.querySelectorAll('.ai-metric-summary__grid span')].map((item) => item.textContent);
        expect(metricLabels).toContain('Unresolved issues');
        expect(metricLabels).not.toContain('Open issues');
    });

    it('preserves a failed question and retries only after the explicit Retry action', async () => {
        invoke
            .mockRejectedValueOnce(Object.assign(new Error('private bridge detail'), { status: 503 }))
            .mockResolvedValueOnce({ ok: true, reply: 'The verified counts can overlap.', complete: true });
        renderPanel();
        enterQuestion('Why do unresolved and Done-category counts overlap?');

        await submitQuestion();
        expect(invoke).toHaveBeenCalledTimes(1);
        expect(invoke.mock.calls[0][1].metrics.unresolved).toEqual({ value: 19, complete: true });
        expect(invoke.mock.calls[0][1].metrics).not.toHaveProperty('open');
        expect(container.querySelector('#ai-question').value).toBe('Why do unresolved and Done-category counts overlap?');
        expect(container.textContent).toMatch(/could not complete this request/i);
        expect(container.textContent).not.toContain('private bridge detail');

        await clickButton('Retry request');
        expect(invoke).toHaveBeenCalledTimes(2);
        expect(container.textContent).toContain('The verified counts can overlap.');
    });

    it('continues across multiple bounded requests without repeating the previous answer and shows completion only at the end', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'First verified section.', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'First verified section.\n\nSecond verified section.', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'Second verified section.\n\nFinal verified section.', complete: true });
        renderPanel();
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        expect(invoke).toHaveBeenCalledTimes(1);
        expect(container.textContent).toMatch(/response may be incomplete/i);

        await clickButton('Continue response');
        expect(invoke).toHaveBeenCalledTimes(2);
        expect(invoke.mock.calls[1][1].question).toBe('Give a detailed project health analysis.');
        expect(invoke.mock.calls[1][1].continuation.previousAnswer).toBe('First verified section.');
        expect(container.querySelectorAll('.ai-message--assistant')).toHaveLength(1);
        expect(container.textContent).toContain('Second verified section.');
        expect(container.querySelector('.ai-message--assistant').textContent.match(/First verified section\./g)).toHaveLength(1);

        await clickButton('Continue response');
        expect(invoke).toHaveBeenCalledTimes(3);
        expect(invoke.mock.calls[2][1].continuation.previousAnswer).toBe('First verified section.\n\nSecond verified section.');
        expect(invoke.mock.calls[2][1].question).toBe('Give a detailed project health analysis.');
        const assistantMessage = container.querySelector('.ai-message--assistant');
        expect(assistantMessage.textContent).toContain('First verified section.');
        expect(assistantMessage.textContent).toContain('Second verified section.');
        expect(assistantMessage.textContent).toContain('Final verified section.');
        expect(assistantMessage.textContent.match(/First verified section\./g)).toHaveLength(1);
        expect(assistantMessage.textContent).toContain('Answer complete');
        expect(assistantMessage.textContent).not.toContain('Response may be incomplete');
    });

    it('removes a repeated cut-off phrase before appending the continuation', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'Review the 4 Due', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'the 4 Due Soon unresolved issues first.', complete: true });
        renderPanel();
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        await clickButton('Continue response');

        const answer = container.querySelector('.ai-message--assistant').textContent;
        expect(answer).toContain('Review the 4 Due Soon unresolved issues first.');
        expect(answer).not.toContain('Due the 4 Due');
        expect(answer.match(/the 4 Due/g)).toHaveLength(1);
        expect(container.textContent).toContain('Answer complete');
    });

    it('removes a single repeated word at a continuation boundary', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'The aggregates do not establish whether this', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'this is a data-level gap.', complete: true });
        renderPanel();
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        await clickButton('Continue response');

        const answer = container.querySelector('.ai-message--assistant p').textContent;
        expect(answer).toContain('whether this is a data-level gap.');
        expect(answer).not.toContain('this this');
        expect(container.textContent).toContain('Answer complete');
    });

    it('joins a continuation that begins with a suffix from a cut-off word', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'Project health includes limited visib', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'ility into individual issues.', complete: true });
        renderPanel();
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        await clickButton('Continue response');

        const answer = container.querySelector('.ai-message--assistant').textContent;
        expect(answer).toContain('limited visibility into individual issues.');
        expect(answer).not.toContain('visib ility');
        expect(container.textContent).toContain('Answer complete');
    });

    it('joins a continuation that repeats the full word after a partial word', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'The chart shows visib', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'visibility into the trend.', complete: true });
        renderPanel();
        enterQuestion('Summarize the chart.');

        await submitQuestion();
        await clickButton('Continue response');

        const answer = container.querySelector('.ai-message--assistant').textContent;
        expect(answer).toContain('The chart shows visibility into the trend.');
        expect(answer).not.toContain('visibvisibility');
    });

    it('keeps a Markdown table together when a continuation adds its next row', async () => {
        invoke
            .mockResolvedValueOnce({
                ok: true,
                reply: '## Metric check\n\n| Metric | Count |\n| --- | --- |\n| Unresolved | 19 |',
                complete: false
            })
            .mockResolvedValueOnce({
                ok: true,
                reply: '| Metric | Count |\n| --- | --- |\n| Done category | 2 |',
                complete: true
            });
        renderPanel();
        enterQuestion('Explain the metrics.');

        await submitQuestion();
        await clickButton('Continue response');

        const answer = container.querySelector('.ai-message--assistant');
        expect(answer.querySelector('h2').textContent).toBe('Metric check');
        expect(answer.querySelectorAll('.ai-markdown-table-scroll thead th')).toHaveLength(2);
        expect(answer.querySelectorAll('.ai-markdown-table-scroll tbody tr')).toHaveLength(2);
        expect(answer.textContent).toContain('Done category');
        expect(answer.textContent).not.toContain('| Metric | Count |');
    });

    it('renders a table whose header and separator arrive in separate responses', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: '## Metric details\n| Metric | Count |', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: '| :--- | ---: |\n| Unresolved | 19 |', complete: true });
        renderPanel();
        enterQuestion('Explain each metric.');

        await submitQuestion();
        expect(container.querySelector('table')).toBeNull();
        await clickButton('Continue response');

        const answer = container.querySelector('.ai-message--assistant .ai-markdown');
        expect(answer.querySelector('h2').textContent).toBe('Metric details');
        expect(answer.querySelectorAll('table thead th')).toHaveLength(2);
        expect(answer.querySelector('tbody').textContent).toContain('Unresolved');
        expect(container.textContent).toContain('Answer complete');
    });

    it('keeps malformed Markdown tables readable without creating unsafe markup', async () => {
        invoke.mockResolvedValueOnce({
            ok: true,
            reply: '| Metric | Count |\n| --- | not-a-separator |\n| Total | 19 |',
            complete: true
        });
        renderPanel();
        enterQuestion('Explain these values.');

        await submitQuestion();

        const answer = container.querySelector('.ai-message--assistant .ai-markdown');
        expect(answer.querySelector('table')).toBeNull();
        expect(answer.textContent).toContain('| Metric | Count |');
        expect(answer.querySelector('script, iframe, img')).toBeNull();
    });

    it('renders headings, bold text, tables, lists and paragraphs without executing raw HTML', async () => {
        invoke.mockResolvedValueOnce({
            ok: true,
            reply: [
                '# Project health',
                '',
                'This is **verified** data.',
                '',
                '| Metric | Count |',
                '| --- | --- |',
                '| Unresolved | 19 |',
                '',
                '- Review due-soon work',
                '- Check available issue details',
                '',
                '1. Verify current issue details',
                '2. Assign an owner',
                '',
                '<img src=x onerror=alert(1)>'
            ].join('\n'),
            complete: true
        });
        renderPanel();
        enterQuestion('Give me the project summary.');

        await submitQuestion();

        const answer = container.querySelector('.ai-message--assistant .ai-markdown');
        expect(answer.querySelector('h1').textContent).toBe('Project health');
        expect(answer.querySelector('strong').textContent).toBe('verified');
        expect(answer.querySelectorAll('table tbody tr')).toHaveLength(1);
        expect(answer.querySelectorAll('ul li')).toHaveLength(2);
        expect(answer.querySelectorAll('ol li')).toHaveLength(2);
        expect(answer.querySelector('script, img')).toBeNull();
        expect(answer.textContent).toContain('<img src=x onerror=alert(1)>');
    });

    it('keeps inline Markdown open across a continuation boundary', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'The result is **strong', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: ' and useful** for planning.', complete: true });
        renderPanel();
        enterQuestion('Summarize the result.');

        await submitQuestion();
        await clickButton('Continue response');

        const answer = container.querySelector('.ai-message--assistant .ai-markdown');
        expect(answer.querySelector('strong').textContent).toBe('strong and useful');
        expect(answer.textContent).not.toContain('**');
    });

    it('unlocks the composer after a bridge deadline and keeps retry manual', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'Verified findings so far.', complete: false })
            .mockImplementationOnce(() => new Promise(() => {}))
            .mockResolvedValueOnce({ ok: true, reply: 'Additional verified detail.', complete: true });
        renderPanel({ requestTimeoutMs: 50 });
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        jest.useFakeTimers();
        await act(async () => {
            Simulate.click([...container.querySelectorAll('button')].find((item) => item.textContent.trim() === 'Continue response'));
            await Promise.resolve();
        });
        expect(container.querySelector('#ai-question').disabled).toBe(true);

        await act(async () => {
            jest.advanceTimersByTime(50);
            await Promise.resolve();
            await Promise.resolve();
        });

        expect(container.querySelector('#ai-question').disabled).toBe(false);
        expect(container.querySelector('.ai-message--assistant').textContent).toContain('Verified findings so far.');
        expect(container.textContent).toMatch(/request timed out/i);
        expect(container.querySelector('button.ai-retry-button').disabled).toBe(false);

        jest.useRealTimers();
        await clickButton('Retry continuation');
        expect(invoke).toHaveBeenCalledTimes(3);
        expect(container.querySelector('.ai-message--assistant').textContent).toContain('Additional verified detail.');
        expect(container.textContent).toContain('Answer complete');
    });

    it('preserves a useful resolver answer that arrives just after the client deadline', async () => {
        let resolveInvoke;
        invoke.mockImplementationOnce(() => new Promise((resolve) => {
            resolveInvoke = resolve;
        }));
        renderPanel({ requestTimeoutMs: 10 });
        enterQuestion('Summarize the verified project data.');

        await submitQuestion();
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 20));
        });
        expect(container.textContent).toMatch(/request timed out/i);
        expect(container.querySelector('#ai-question').disabled).toBe(false);

        await act(async () => {
            resolveInvoke({ ok: true, reply: 'The verified project data is ready.', complete: true });
            await Promise.resolve();
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        expect(container.textContent).toContain('The verified project data is ready.');
        expect(container.textContent).toContain('Answer complete');
        expect(container.textContent).not.toMatch(/request timed out/i);
        expect(invoke).toHaveBeenCalledTimes(1);
    });

    it('ignores a stale response after the selected Jira scope changes', async () => {
        let resolveInvoke;
        invoke.mockImplementationOnce(() => new Promise((resolve) => {
            resolveInvoke = resolve;
        }));
        renderPanel({ requestTimeoutMs: 1000 });
        enterQuestion('Summarize the old project scope.');
        await submitQuestion();

        renderPanel({ projectScopeKey: '2', requestTimeoutMs: 1000 });
        await act(async () => {
            resolveInvoke({ ok: true, reply: 'Stale project response.', complete: true });
            await Promise.resolve();
        });

        expect(container.textContent).not.toContain('Stale project response.');
        expect(container.querySelectorAll('.ai-message')).toHaveLength(0);
        expect(container.querySelector('#ai-question').disabled).toBe(false);
    });

    it('restores Send after a non-retryable terminal error', async () => {
        invoke
            .mockResolvedValueOnce({ ok: false, code: 'authorization', retryable: false })
            .mockResolvedValueOnce({ ok: true, reply: 'The request completed after access was restored.', complete: true });
        renderPanel();
        enterQuestion('Summarize the verified data.');

        await submitQuestion();
        expect(container.querySelector('#ai-question').disabled).toBe(false);

        enterQuestion('Summarize the verified data after access is restored.');
        await submitQuestion();

        expect(invoke).toHaveBeenCalledTimes(2);
        expect(container.textContent).toContain('The request completed after access was restored.');
        expect(container.textContent).toContain('Answer complete');
    });

    it('preserves a matching first word when the earlier sentence already ended', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'The current review step is complete.', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'Complete the check of due-soon work next.', complete: true });
        renderPanel();
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        await clickButton('Continue response');

        const answer = container.querySelector('.ai-message--assistant').textContent;
        expect(answer).toContain('The current review step is complete.');
        expect(answer).toContain('Complete the check of due-soon work next.');
    });

    it('keeps an existing answer when an empty continuation fails, then allows a manual retry', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'Verified health findings so far.', complete: false })
            .mockResolvedValueOnce({ ok: false, code: 'incomplete_response', retryable: true })
            .mockResolvedValueOnce({ ok: true, reply: 'Additional verified detail.', complete: true });
        renderPanel();
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        await clickButton('Continue response');
        expect(container.textContent).toContain('Verified health findings so far.');
        expect(container.textContent).toMatch(/retry this request/i);
        expect(container.querySelector('.ai-message--assistant').textContent).toMatch(/response may be incomplete/i);

        await clickButton('Retry continuation');
        expect(invoke).toHaveBeenCalledTimes(3);
        expect(invoke.mock.calls[2][1].continuation.previousAnswer).toBe('Verified health findings so far.');
        expect(container.textContent).toContain('Additional verified detail.');
        expect(container.textContent).toContain('Answer complete');
    });

    it('reproduces a repeated incomplete continuation, preserves its context, and retries with a stronger instruction', async () => {
        const question = 'Analyze project health in maximum detail. Explain every metric and discuss data limitations.';
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'Current verified project health summary.', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'Current verified project health summary.', complete: false })
            .mockResolvedValueOnce({ ok: true, reply: 'New remaining detail.', complete: true });
        renderPanel();
        enterQuestion(question);

        await submitQuestion();
        await clickButton('Continue response');
        expect(container.textContent).toMatch(/repeated existing text/i);
        expect(invoke).toHaveBeenCalledTimes(2);
        expect(invoke.mock.calls[1][1]).not.toEqual(invoke.mock.calls[0][1]);
        expect(invoke.mock.calls[1][1].question).toBe(question);
        expect(invoke.mock.calls[1][1].continuation.previousAnswer).toBe('Current verified project health summary.');
        expect(container.querySelector('.ai-message--assistant').textContent.match(/Current verified project health summary\./g)).toHaveLength(1);
        expect(container.textContent).not.toContain('New remaining detail.');
        expect(container.querySelector('.ai-message--assistant').textContent).toMatch(/response may be incomplete/i);
        expect(container.textContent).not.toContain('Answer complete');
        expect(container.querySelector('#ai-question').disabled).toBe(false);
        expect(container.querySelector('button.ai-retry-button').disabled).toBe(false);

        await clickButton('Retry continuation');
        expect(invoke.mock.calls[2][1].continuation.previousChunkWasDuplicate).toBe(true);
        expect(invoke.mock.calls[2][1].continuation.previousAnswer).toBe('Current verified project health summary.');
        expect(invoke.mock.calls[2][1].question).toBe(question);
        expect(container.textContent).toContain('New remaining detail.');
        expect(container.textContent).toContain('Answer complete');
    });

    it('preserves the accumulated answer across a continuation timeout and manual retry', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'Verified overdue and due-soon findings.', complete: false })
            .mockRejectedValueOnce(Object.assign(new Error('private timeout detail'), { status: 504 }))
            .mockResolvedValueOnce({ ok: true, reply: 'Verified blocker findings.', complete: true });
        renderPanel();
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        await clickButton('Continue response');
        expect(container.textContent).toMatch(/request timed out/i);
        expect(container.textContent).not.toContain('private timeout detail');
        expect(container.querySelector('.ai-message--assistant').textContent).toContain('Verified overdue and due-soon findings.');

        await clickButton('Retry continuation');
        expect(invoke.mock.calls[2][1].continuation.previousAnswer).toBe('Verified overdue and due-soon findings.');
        expect(container.textContent).toContain('Verified blocker findings.');
        expect(container.textContent).toContain('Answer complete');
    });

    it('preserves the answer across an API failure and retries manually', async () => {
        invoke
            .mockResolvedValueOnce({ ok: true, reply: 'Initial health assessment.', complete: false })
            .mockResolvedValueOnce({ ok: false, code: 'service_failure', retryable: true, message: 'private API body' })
            .mockResolvedValueOnce({ ok: true, reply: 'Remaining health explanation.', complete: true });
        renderPanel();
        enterQuestion('Give a detailed project health analysis.');

        await submitQuestion();
        await clickButton('Continue response');
        expect(container.textContent).toMatch(/could not complete this request/i);
        expect(container.textContent).not.toContain('private API body');
        expect(container.querySelector('.ai-message--assistant').textContent).toContain('Initial health assessment.');

        await clickButton('Retry continuation');
        expect(invoke.mock.calls[2][1].continuation.previousAnswer).toBe('Initial health assessment.');
        expect(container.textContent).toContain('Remaining health explanation.');
        expect(container.textContent).toContain('Answer complete');
    });

    it('does not offer retry for authorization errors and does not display internal messages', async () => {
        invoke.mockResolvedValueOnce({
            ok: false,
            code: 'authorization',
            message: 'internal response body',
            retryable: false
        });
        renderPanel();
        enterQuestion('Summarize the verified data.');

        await submitQuestion();
        expect(container.querySelector('#ai-question').value).toBe('Summarize the verified data.');
        expect(container.textContent).toMatch(/not enabled or this app\/site is not authorized/i);
        expect(container.textContent).not.toContain('internal response body');
        expect([...container.querySelectorAll('button')].some((item) => item.textContent.includes('Retry'))).toBe(false);
    });
});
