import { useEffect, useMemo, useState } from 'react';
import {
    fetchAllSprintIssues,
    fetchBoardSprints,
    fetchScrumBoards,
    fetchSprintDetails,
    JiraPartialResultError
} from '../api/jiraClient';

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
            setSprintListStatus('idle');
            setSprintListError(null);
            setSelectedSprintId('');
            setSprint(null);
            setSprintStatus('idle');
            setIssues([]);
            setIssuesStatus('idle');
            setIssuesComplete(false);
            setIssuesError(null);
            return undefined;
        }

        let isCurrent = true;
        setSprints([]);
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
            setSelectedSprintId(getDefaultSprintId(loadedSprints, activeSprintOnly));
            setSprintListStatus(loadedSprints.length ? 'ready' : 'empty');
        }).catch((error) => {
            if (!isCurrent) return;
            const partialSprints = getPartialItems(error);
            setSprints(partialSprints);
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

        Promise.allSettled([
            fetchSprintDetails(selectedSprintId),
            fetchAllSprintIssues(selectedSprintId)
        ]).then(([sprintResult, issuesResult]) => {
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
        });

        return () => {
            isCurrent = false;
        };
    }, [enabled, selectedBoard?.id, selectedSprintId]);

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
        refresh: () => setReloadToken((token) => token + 1)
    };
}
