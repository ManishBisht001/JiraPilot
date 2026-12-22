import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import fs from 'fs';
import path from 'path';
import ProjectAnalytics from './ProjectAnalytics';
import SprintBurndownChart from './SprintBurndownChart';
import TeamVelocity from './TeamVelocity';

describe('responsive analytics charts', () => {
    const styles = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
    let container;
    let originalGetBoundingClientRect;
    let viewportWidth;

    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        viewportWidth = 400;
        originalGetBoundingClientRect = HTMLElement.prototype.getBoundingClientRect;
        HTMLElement.prototype.getBoundingClientRect = () => ({ width: viewportWidth, height: 200, top: 0, right: viewportWidth, bottom: 200, left: 0 });
    });

    afterEach(() => {
        act(() => { ReactDOM.unmountComponentAtNode(container); });
        HTMLElement.prototype.getBoundingClientRect = originalGetBoundingClientRect;
        container.remove();
    });

    function expectChartToUseContainerWidth(element, selector, expectedWidth = 400) {
        act(() => { ReactDOM.render(element, container); });
        expect(container.querySelector(selector).getAttribute('viewBox').split(' ')[2]).toBe(String(expectedWidth));
    }

    it('sizes the project analytics trend chart to a 400px container', () => {
        const count = { value: 2, complete: true };
        expectChartToUseContainerWidth(
            <ProjectAnalytics
                metrics={{ total: count, open: count, completed: count, overdue: count, dueSoon: count }}
                completionTrend={{ status: 'ready', points: [{ key: 'dec', label: 'Dec', count: 2 }] }}
                projectName="Example"
            />,
            '.project-trend__chart'
        );
    });

    it('sizes the sprint burndown chart to a 400px container', () => {
        const start = Date.parse('2026-12-01T00:00:00Z');
        const asOf = Date.parse('2026-12-03T00:00:00Z');
        expectChartToUseContainerWidth(
            <SprintBurndownChart
                status="ready"
                sprintName="Sprint 1"
                data={{
                    sprintStart: start,
                    asOf,
                    issueCount: 2,
                    remaining: 1,
                    points: [{ timestamp: start, remaining: 2 }, { timestamp: asOf, remaining: 1 }]
                }}
            />,
            '.burndown-chart'
        );
    });

    it('sizes the team velocity chart to a 400px container and keeps full values in its table', () => {
        const row = { sprintId: '1', name: 'Long Sprint Name', completedCount: 2, countComplete: true, dateComplete: true, completeDate: '2026-12-01' };
        expectChartToUseContainerWidth(
            <TeamVelocity
                status="ready"
                boardName="Example board"
                data={{ rows: [row], average: 2, averageSampleCount: 1, averageRequestedCount: 6, sprintListComplete: true }}
            />,
            '.velocity-chart'
        );
        expect(container.querySelector('.velocity-table').textContent).toContain('Long Sprint Name');
    });

    it('sizes the charts to a 320px container without dropping the table data', () => {
        viewportWidth = 320;
        const row = { sprintId: '1', name: 'Long Sprint Name', completedCount: 2, countComplete: true, dateComplete: true, completeDate: '2026-12-01' };
        expectChartToUseContainerWidth(
            <TeamVelocity
                status="ready"
                boardName="Example board"
                data={{ rows: [row], average: 2, averageSampleCount: 1, averageRequestedCount: 6, sprintListComplete: true }}
            />,
            '.velocity-chart',
            320
        );
        expect(container.querySelector('.velocity-table').textContent).toContain('Long Sprint Name');
    });

    it.each([320, 360, 375, 400, 768, 1024, 1366])('resizes the Project Analytics chart at %ipx', (width) => {
        viewportWidth = width;
        const count = { value: 2, complete: true };
        expectChartToUseContainerWidth(
            <ProjectAnalytics
                metrics={{ total: count, open: count, completed: count, overdue: count, dueSoon: count }}
                completionTrend={{ status: 'ready', points: [{ key: 'dec', label: 'Dec', count: 2 }] }}
                projectName="Example"
            />,
            '.project-trend__chart',
            width
        );
    });

    it.each([320, 360, 375, 400, 768, 1024, 1366])('resizes the Sprint Burndown chart at %ipx', (width) => {
        viewportWidth = width;
        const start = Date.parse('2026-12-01T00:00:00Z');
        const asOf = Date.parse('2026-12-03T00:00:00Z');
        expectChartToUseContainerWidth(
            <SprintBurndownChart
                status="ready"
                sprintName="Sprint 1"
                data={{
                    sprintStart: start,
                    asOf,
                    issueCount: 2,
                    remaining: 1,
                    points: [{ timestamp: start, remaining: 2 }, { timestamp: asOf, remaining: 1 }]
                }}
            />,
            '.burndown-chart',
            width
        );
    });

    it.each([320, 360, 375, 400, 768, 1024, 1366])('resizes the Team Velocity chart at %ipx', (width) => {
        viewportWidth = width;
        const row = { sprintId: '1', name: 'Long Sprint Name', completedCount: 2, countComplete: true, dateComplete: true, completeDate: '2026-12-01' };
        expectChartToUseContainerWidth(
            <TeamVelocity
                status="ready"
                boardName="Example board"
                data={{ rows: [row], average: 2, averageSampleCount: 1, averageRequestedCount: 6, sprintListComplete: true }}
            />,
            '.velocity-chart',
            width
        );
        expect(container.querySelector('.velocity-table').textContent).toContain('Long Sprint Name');
    });

    it('keeps page containers shrinkable and limits horizontal scrolling to data tables', () => {
        expect(styles).toMatch(/\.app-shell\s*\{[^}]*min-width:\s*0/s);
        expect(styles).toMatch(/\.main-content\s*\{[^}]*min-width:\s*0/s);
        expect(styles).toMatch(/\.table-scroll\s*\{[^}]*overflow-x:\s*auto/s);
        expect(styles).toMatch(/\.velocity-table-wrap\s*\{[^}]*overflow-x:\s*auto/s);
        expect(styles).toMatch(/\.project-trend__chart-wrap,\s*\.velocity-chart-wrap\s*\{[^}]*overflow:\s*hidden/s);
        expect(styles).not.toMatch(/\.(?:project-trend__chart|velocity-chart)\s*\{[^}]*min-width:\s*\d+px/s);
        expect(styles).toMatch(/\.sprint-controls\s*\{[^}]*flex-wrap:\s*wrap/s);
        expect(styles).toMatch(/\.sprint-control-field\s*\{[^}]*min-width:\s*0/s);
        expect(styles).toMatch(/body\s*\{[^}]*min-width:\s*320px/s);
    });
});
