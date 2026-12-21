import { useEffect, useMemo, useState } from 'react';
import {
    fetchAllSprintChangelogs,
    fetchAllSprintIssues,
    fetchBoardSprints,
    fetchJiraStatuses,
    fetchScrumBoards,
    fetchSprintDetails,
    JiraPartialResultError
} from '../api/jiraClient';
import { buildSprintBurndown } from '../data/buildSprintBurndown';
import { buildTeamVelocity } from '../data/buildTeamVelocity';

function getPartialItems(error) {
    return error instanceof JiraPartialResultError ? error.items : [];
}

function getPartialCause(error) {
    return error instanceof JiraPartialResultError ? error.cause || error : error;
}

function getDefaultSprintId(sprints, activeOnly = false) {
    const activeSprint = sprints.find((item) => item.state === 'active');
    const sprint = activeSprint || (activeOnly ? null : sprints.find((item) => item.state === 'future') || sprints[0]);
    return sprint ? String(sprint.id) : '';
}

export default function useJiraSprintData(projectKey, enabled, activeSprintOnly = false) {
    const [boards, setBoards] = useState([]);
    const [boardsProjectKey, setBoardsProjectKey] = useState(null);
    const [boardStatus, setBoardStatus] = useState('idle');
    const [boardError, setBoardError] = useState(null);
    const [selectedBoardId, setSelectedBoardId] = useState('');
    const [reloadToken, setReloadToken] = useState(0);

    const [sprints, setSprints] = useState([]);
    const [sprintsBoardId, setSprintsBoardId] = useState('');
    const [sprintListStatus, setSprintListStatus] = useState('idle');
    const [sprintListError, setSprintListError] = useState(null);
    const [selectedSprintId, setSelectedSprintId] = useState('');
    const [sprint, setSprint] = useState(null);
    const [sprintStatus, setSprintStatus] = useState('idle');
    const [sprintError, setSprintError] = useState(null);
    const [issues, setIssues] = useState([]);
    const [issuesStatus, setIssuesStatus] = useState('idle');
    const [issuesComplete, setIssuesComplete] = useState(false);
    const [issuesError, setIssuesError] = useState(null);
    const [burndown, setBurndown] = useState(null);
    const [burndownStatus, setBurndownStatus] = useState('idle');
    const [burndownError, setBurndownError] = useState(null);
    const [teamVelocity, setTeamVelocity] = useState(null);
    const [teamVelocityStatus, setTeamVelocityStatus] = useState('idle');

    useEffect(() => {
        if (!enabled) {
            setBoardStatus('idle');
            return undefined;
        }

        let isCurrent = true;
        setBoards([]);
        setBoardsProjectKey(null);
        setBoardStatus('loading');
        setBoardError(null);
        setSprints([]);
        setSprintListStatus('idle');
        setSelectedSprintId('');
        setBurndown(null);
        setBurndownStatus('idle');
        setBurndownError(null);

        fetchScrumBoards(projectKey || undefined).then((loadedBoards) => {
            if (!isCurrent) return;
            setBoards(loadedBoards);
            setBoardsProjectKey(projectKey || 'all');
            setSelectedBoardId((currentId) => loadedBoards.some((board) => String(board.id) === String(currentId))
                ? String(currentId)
                : loadedBoards.length === 1 ? String(loadedBoards[0].id) : '');
            setBoardStatus(loadedBoards.length ? 'ready' : 'empty');
        }).catch((error) => {
            if (!isCurrent) return;
            const partialBoards = getPartialItems(error);
            setBoards(partialBoards);
            setBoardsProjectKey(projectKey || 'all');
            setSelectedBoardId((currentId) => partialBoards.some((board) => String(board.id) === String(currentId))
                ? String(currentId)
                : partialBoards.length === 1 ? String(partialBoards[0].id) : '');
            setBoardError(getPartialCause(error));
            setBoardStatus(partialBoards.length ? 'partial' : 'error');
        });

        return () => {
            isCurrent = false;
        };
    }, [enabled, projectKey, reloadToken]);

    const selectedBoard = useMemo(() => {
        if (!enabled || boardsProjectKey !== (projectKey || 'all')) return null;
        return boards.find((board) => String(board.id) === String(selectedBoardId)) || null;
    }, [boardStatus, boards, boardsProjectKey, enabled, projectKey, selectedBoardId]);

    useEffect(() => {
        if (!enabled || !selectedBoard) {
            setSprints([]);
            setSprintsBoardId('');
            setSprintListStatus('idle');
            setSprintListError(null);
            setSelectedSprintId('');
            setSprint(null);
            setSprintStatus('idle');
            setIssues([]);
            setIssuesStatus('idle');
            setIssuesComplete(false);
            setIssuesError(null);
            setBurndown(null);
            setBurndownStatus('idle');
            setBurndownError(null);
            setTeamVelocity(null);
            setTeamVelocityStatus('idle');
            return undefined;
        }

        let isCurrent = true;
        setSprints([]);
        setSprintsBoardId('');
        setSprintListStatus('loading');
        setSprintListError(null);
        setSelectedSprintId('');
        setSprint(null);
        setSprintStatus('idle');
        setIssues([]);
        setIssuesStatus('idle');
        setIssuesComplete(false);
        setIssuesError(null);

        fetchBoardSprints(selectedBoard.id).then((loadedSprints) => {
            if (!isCurrent) return;
            setSprints(loadedSprints);
            setSprintsBoardId(String(selectedBoard.id));
            setSelectedSprintId(getDefaultSprintId(loadedSprints, activeSprintOnly));
            setSprintListStatus(loadedSprints.length ? 'ready' : 'empty');
        }).catch((error) => {
            if (!isCurrent) return;
            const partialSprints = getPartialItems(error);
            setSprints(partialSprints);
            setSprintsBoardId(partialSprints.length ? String(selectedBoard.id) : '');
            setSelectedSprintId(getDefaultSprintId(partialSprints, activeSprintOnly));
            setSprintListError(getPartialCause(error));
            setSprintListStatus(partialSprints.length ? 'partial' : 'error');
        });

        return () => {
            isCurrent = false;
        };
    }, [activeSprintOnly, enabled, selectedBoard?.id]);

    useEffect(() => {
        if (!enabled || !selectedSprintId || !selectedBoard) return undefined;

        let isCurrent = true;
        setSprint(null);
        setSprintStatus('loading');
        setSprintError(null);
        setIssues([]);
        setIssuesStatus('loading');
        setIssuesComplete(false);
        setIssuesError(null);
        setBurndown(null);
        setBurndownStatus(activeSprintOnly ? 'idle' : 'loading');
        setBurndownError(null);

        const loadSelectedSprint = async () => {
            const [sprintResult, issuesResult] = await Promise.allSettled([
                fetchSprintDetails(selectedSprintId),
                fetchAllSprintIssues(selectedSprintId)
            ]);
            if (!isCurrent) return;

            if (sprintResult.status === 'fulfilled') {
                setSprint(sprintResult.value);
                setSprintStatus('ready');
            } else {
                setSprintError(getPartialCause(sprintResult.reason));
                setSprintStatus('error');
            }

            if (issuesResult.status === 'fulfilled') {
                setIssues(issuesResult.value.issues);
                setIssuesComplete(issuesResult.value.complete);
                setIssuesStatus(issuesResult.value.complete ? 'ready' : 'partial');
            } else {
                const error = issuesResult.reason;
                const partialIssues = getPartialItems(error);
                setIssues(partialIssues);
                setIssuesComplete(false);
                setIssuesError(getPartialCause(error));
                setIssuesStatus(partialIssues.length ? 'partial' : 'error');
            }

            if (activeSprintOnly) return;

            if (sprintResult.status !== 'fulfilled') {
                setBurndownStatus('unavailable');
                setBurndownError('Sprint dates could not be verified, so a burndown cannot be built.');
                return;
            }

            if (issuesResult.status !== 'fulfilled') {
                const isPartial = issuesResult.reason instanceof JiraPartialResultError;
                setBurndownStatus(isPartial ? 'partial' : 'error');
                setBurndownError(isPartial
                    ? 'The complete visible sprint issue set could not be loaded.'
                    : getPartialCause(issuesResult.reason)?.message || 'Sprint issues could not be loaded.');
                return;
            }

            if (!issuesResult.value.complete) {
                setBurndownStatus('partial');
                setBurndownError('Sprint issue pagination did not finish, so the total remaining count cannot be verified.');
                return;
            }

            if (!issuesResult.value.issues.length) {
                setBurndown({ status: 'empty', points: [], issueCount: 0 });
                setBurndownStatus('empty');
                return;
            }

            const [changelogResult, statusesResult] = await Promise.allSettled([
                fetchAllSprintChangelogs(issuesResult.value.issues),
                fetchJiraStatuses()
            ]);
            if (!isCurrent) return;

            if (changelogResult.status !== 'fulfilled') {
                setBurndownStatus('error');
                setBurndownError(getPartialCause(changelogResult.reason)?.message || 'Jira changelog history could not be loaded.');
                return;
            }
            if (!changelogResult.value.complete) {
                setBurndownStatus('partial');
                setBurndownError(changelogResult.value.error?.message || 'Jira returned only part of the sprint issue changelog.');
                return;
            }
            if (statusesResult.status !== 'fulfilled') {
                setBurndownStatus('error');
                setBurndownError(getPartialCause(statusesResult.reason)?.message || 'Jira status categories could not be loaded.');
                return;
            }

            const result = buildSprintBurndown({
                sprint: sprintResult.value,
                issues: issuesResult.value.issues,
                historiesByIssueId: changelogResult.value.historiesByIssueId,
                statuses: statusesResult.value
            });
            setBurndown(result);
            setBurndownStatus(result.status);
            setBurndownError(result.status === 'unavailable' ? result.message : null);
        };

        loadSelectedSprint();

        return () => {
            isCurrent = false;
        };
    }, [activeSprintOnly, enabled, selectedBoard?.id, selectedSprintId]);

    useEffect(() => {
        if (activeSprintOnly
            || !enabled
            || !selectedBoard
            || sprintsBoardId !== String(selectedBoard.id)
            || !['ready', 'partial', 'empty'].includes(sprintListStatus)) {
            setTeamVelocity(null);
            setTeamVelocityStatus('idle');
            return undefined;
        }

        let isCurrent = true;
        const closedSprints = sprints.filter((item) => String(item.state || '').toLowerCase() === 'closed');
        const sprintListComplete = sprintListStatus === 'ready';
        setTeamVelocity(null);
        setTeamVelocityStatus(closedSprints.length ? 'loading' : sprintListComplete ? 'empty' : 'partial');

        async function loadVelocity() {
            const issueResults = new Map();
            let nextSprintIndex = 0;

            async function loadNextSprint() {
                while (nextSprintIndex < closedSprints.length) {
                    const sprint = closedSprints[nextSprintIndex];
                    nextSprintIndex += 1;
                    try {
                        issueResults.set(String(sprint.id), await fetchAllSprintIssues(sprint.id));
                    } catch (error) {
                        issueResults.set(String(sprint.id), {
                            issues: error instanceof JiraPartialResultError ? error.items : [],
                            complete: false,
                            error: error.cause || error
                        });
                    }
                }
            }

            const workerCount = Math.min(3, closedSprints.length);
            await Promise.all(Array.from({ length: workerCount }, () => loadNextSprint()));
            if (!isCurrent) return;

            const model = buildTeamVelocity({ sprints, issueResults, sprintListComplete });
            setTeamVelocity(model);
            setTeamVelocityStatus(model.status);
        }

        if (closedSprints.length) {
            loadVelocity();
        } else {
            const model = buildTeamVelocity({ sprints, sprintListComplete });
            setTeamVelocity(model);
            setTeamVelocityStatus(model.status);
        }

        return () => {
            isCurrent = false;
        };
    }, [activeSprintOnly, enabled, selectedBoard?.id, sprints, sprintsBoardId, sprintListStatus]);

    return {
        boards,
        boardStatus,
        boardError,
        selectedBoardId,
        setSelectedBoardId,
        sprints,
        sprintListStatus,
        sprintListError,
        selectedSprintId,
        setSelectedSprintId,
        sprint,
        sprintStatus,
        sprintError,
        issues,
        issuesStatus,
        issuesComplete,
        issuesError,
        burndown,
        burndownStatus,
        burndownError,
        teamVelocity,
        teamVelocityStatus,
        refresh: () => setReloadToken((token) => token + 1)
    };
}
