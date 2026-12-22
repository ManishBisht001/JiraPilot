import React from 'react';

const LIST_MARKER = /^\s*(?:[-+*]|\d+[.)])\s+/;
const TABLE_SEPARATOR_CELL = /^:?-{3,}:?$/;
const WORD_SUFFIXES = [
    'ibility', 'ability', 'ation', 'ition', 'sion', 'tion', 'ment', 'ness', 'ship',
    'ity', 'ily', 'ally', 'ing', 'ied', 'ed', 'er', 'est', 'ly', 'ous', 'ive', 'able', 'ible', 'al', 'ic', 's', 'es'
];

function splitTableRow(line) {
    const cells = [];
    let cell = '';
    let escaped = false;
    const source = line.trim().replace(/^\|/, '').replace(/\|$/, '');

    for (let index = 0; index < source.length; index += 1) {
        const character = source[index];
        if (escaped) {
            cell += character;
            escaped = false;
        } else if (character === '\\') {
            escaped = true;
        } else if (character === '|') {
            cells.push(cell.trim());
            cell = '';
        } else {
            cell += character;
        }
    }
    cells.push(cell.trim());
    return cells;
}

function isTableStart(lines, index) {
    if (!lines[index]?.includes('|') || !lines[index + 1]?.includes('|')) return false;
    const separators = splitTableRow(lines[index + 1]);
    return separators.length > 1 && separators.every((cell) => TABLE_SEPARATOR_CELL.test(cell));
}

function inlineNodes(text, keyPrefix) {
    const nodes = [];
    const pattern = /(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`)/g;
    let previousIndex = 0;
    let match;
    let nodeIndex = 0;

    while ((match = pattern.exec(text)) !== null) {
        if (match.index > previousIndex) nodes.push(text.slice(previousIndex, match.index));
        const token = match[0];
        if (token.startsWith('**') || token.startsWith('__')) {
            nodes.push(<strong key={`${keyPrefix}-${nodeIndex}`}>{token.slice(2, -2)}</strong>);
        } else {
            nodes.push(<code key={`${keyPrefix}-${nodeIndex}`}>{token.slice(1, -1)}</code>);
        }
        previousIndex = pattern.lastIndex;
        nodeIndex += 1;
    }

    if (previousIndex < text.length) nodes.push(text.slice(previousIndex));
    return nodes.length ? nodes : text;
}

function renderTable(lines, key) {
    const headings = splitTableRow(lines[0]);
    const rows = lines.slice(2).map(splitTableRow);
    return (
        <div className="ai-markdown-table-scroll" key={key}>
            <table>
                <thead>
                    <tr>{headings.map((cell, index) => <th key={`head-${index}`} scope="col">{inlineNodes(cell, `${key}-head-${index}`)}</th>)}</tr>
                </thead>
                <tbody>
                    {rows.map((row, rowIndex) => (
                        <tr key={`row-${rowIndex}`}>
                            {headings.map((_, cellIndex) => <td key={`cell-${cellIndex}`}>{inlineNodes(row[cellIndex] || '', `${key}-${rowIndex}-${cellIndex}`)}</td>)}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export function renderAssistantMarkdown(markdown) {
    const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let index = 0;
    let blockIndex = 0;

    while (index < lines.length) {
        const line = lines[index];
        if (!line.trim()) {
            index += 1;
            continue;
        }

        const key = `markdown-${blockIndex}`;
        const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
        if (heading) {
            const Tag = `h${heading[1].length}`;
            blocks.push(<Tag key={key}>{inlineNodes(heading[2], key)}</Tag>);
            index += 1;
            blockIndex += 1;
            continue;
        }

        if (isTableStart(lines, index)) {
            const tableLines = [line, lines[index + 1]];
            index += 2;
            while (index < lines.length && lines[index].trim() && lines[index].includes('|')) {
                tableLines.push(lines[index]);
                index += 1;
            }
            blocks.push(renderTable(tableLines, key));
            blockIndex += 1;
            continue;
        }

        const listMarker = line.match(LIST_MARKER);
        if (listMarker) {
            const ordered = /^\s*\d+[.)]/.test(line);
            const Tag = ordered ? 'ol' : 'ul';
            const items = [];
            while (index < lines.length) {
                const item = lines[index].match(LIST_MARKER);
                if (!item || /^\s*\d+[.)]/.test(lines[index]) !== ordered) break;
                items.push(lines[index].replace(LIST_MARKER, ''));
                index += 1;
            }
            blocks.push(<Tag key={key}>{items.map((item, itemIndex) => <li key={`${key}-item-${itemIndex}`}>{inlineNodes(item, `${key}-item-${itemIndex}`)}</li>)}</Tag>);
            blockIndex += 1;
            continue;
        }

        const paragraphLines = [line];
        index += 1;
        while (index < lines.length && lines[index].trim()
            && !/^\s{0,3}#{1,6}\s+/.test(lines[index])
            && !LIST_MARKER.test(lines[index])
            && !isTableStart(lines, index)) {
            paragraphLines.push(lines[index]);
            index += 1;
        }
        blocks.push(<p key={key}>{inlineNodes(paragraphLines.join(' '), key)}</p>);
        blockIndex += 1;
    }

    return blocks;
}

function normalizeParagraph(paragraph) {
    return paragraph.trim().replace(/\s+/g, ' ').toLowerCase();
}

function hasUnclosedMarker(text, marker) {
    let count = 0;
    let searchFrom = 0;
    while (true) {
        const index = text.indexOf(marker, searchFrom);
        if (index < 0) return count % 2 === 1;
        if (index === 0 || text[index - 1] !== '\\') count += 1;
        searchFrom = index + marker.length;
    }
}

function hasOpenFence(text) {
    return text.split('\n').filter((line) => /^\s*```/.test(line)).length % 2 === 1;
}

function joinerFor(previous, next) {
    const previousLastLine = previous.split('\n').at(-1) || '';
    const nextFirstLine = next.split('\n')[0] || '';
    if (hasOpenFence(previous)) return '\n';
    if (previousLastLine.trim().startsWith('|') && nextFirstLine.trim().startsWith('|')) return '\n';
    if (LIST_MARKER.test(previousLastLine) && LIST_MARKER.test(nextFirstLine)) return '\n';
    if (hasUnclosedMarker(previous, '**') || hasUnclosedMarker(previous, '__') || hasUnclosedMarker(previous, '`')) return ' ';
    return '\n\n';
}

function removeRepeatedBlockPrefix(previous, next) {
    const previousLines = previous.split('\n');
    const nextLines = next.split('\n');
    const previousLastLine = previousLines[previousLines.length - 1] || '';
    const nextFirstLine = nextLines[0] || '';
    const isTableRow = (line) => /^\s*\|.*\|\s*$/.test(line);
    const previousEndsTable = isTableRow(previousLastLine);
    const nextStartsTable = isTableRow(nextFirstLine);
    const previousEndsList = LIST_MARKER.test(previousLastLine);
    const nextStartsList = LIST_MARKER.test(nextFirstLine);
    const sameBlockType = (previousEndsTable && nextStartsTable) || (previousEndsList && nextStartsList);
    if (!sameBlockType) return null;

    const isSameType = previousEndsTable ? isTableRow : (line) => LIST_MARKER.test(line);
    const knownLines = new Set(previousLines.filter(isSameType).map(normalizeParagraph));
    let repeatedCount = 0;
    while (repeatedCount < nextLines.length
        && isSameType(nextLines[repeatedCount])
        && knownLines.has(normalizeParagraph(nextLines[repeatedCount]))) {
        repeatedCount += 1;
    }
    if (!repeatedCount) return null;

    return {
        next: nextLines.slice(repeatedCount).join('\n').trimStart(),
        joiner: '\n'
    };
}

function removeWordOverlap(previous, next) {
    const previousWord = previous.match(/[\p{L}\p{N}]+$/u)?.[0];
    const nextWord = next.match(/^[\p{L}\p{N}]+/u)?.[0];
    if (!previousWord || !nextWord) return { next, joiner: null };

    const previousLower = previousWord.toLowerCase();
    const nextLower = nextWord.toLowerCase();
    if (nextLower.startsWith(previousLower) && previousLower.length >= 3 && nextWord.length > previousWord.length) {
        return { next: next.slice(previousWord.length), joiner: '' };
    }
    if (previousLower.endsWith(nextLower) && nextLower.length >= 3 && previousWord.length > nextWord.length) {
        return { next: next.slice(nextWord.length), joiner: '' };
    }
    if (WORD_SUFFIXES.includes(nextLower) && previousWord.length >= 3) return { next, joiner: '' };
    return { next, joiner: null };
}

export function appendContinuation(previousAnswer, nextChunk) {
    const previous = String(previousAnswer || '').trimEnd();
    const nextSource = String(nextChunk || '').trim();
    if (!previous) return nextSource;
    if (!nextSource) return previous;

    const knownParagraphs = new Set(previous.split(/\n\s*\n/).map(normalizeParagraph));
    const newParagraphs = nextSource
        .split(/\n\s*\n/)
        .map((paragraph) => paragraph.trim())
        .filter((paragraph) => {
            const normalized = normalizeParagraph(paragraph);
            if (!normalized || knownParagraphs.has(normalized)) return false;
            knownParagraphs.add(normalized);
            return true;
        });
    if (!newParagraphs.length) return previous;

    const firstParagraph = newParagraphs[0];
    const repeatedBlockPrefix = removeRepeatedBlockPrefix(previous, firstParagraph);
    if (repeatedBlockPrefix) {
        newParagraphs[0] = repeatedBlockPrefix.next;
        if (!repeatedBlockPrefix.next) newParagraphs.shift();
    }
    if (!newParagraphs.length) return previous;

    const currentFirstParagraph = newParagraphs[0];
    const previousWords = [...previous.matchAll(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)];
    const nextWords = [...currentFirstParagraph.matchAll(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu)];
    let overlapLength = 0;
    if (!repeatedBlockPrefix && nextWords.length && /^\s*$/.test(currentFirstParagraph.slice(0, nextWords[0].index))) {
        const maxOverlapWords = Math.min(previousWords.length, nextWords.length, 40);
        for (let wordCount = maxOverlapWords; wordCount > 0; wordCount -= 1) {
            const previousSuffix = previousWords.slice(-wordCount).map((word) => word[0].toLowerCase());
            const nextPrefix = nextWords.slice(0, wordCount).map((word) => word[0].toLowerCase());
            if (!previousSuffix.every((word, index) => word === nextPrefix[index])) continue;
            if (wordCount === 1 && /[.!?]["'”’)]?$/.test(previous)) continue;
            overlapLength = nextWords[wordCount - 1].index + nextWords[wordCount - 1][0].length;
            break;
        }
    }

    let joiner = null;
    if (overlapLength) {
        newParagraphs[0] = currentFirstParagraph.slice(overlapLength).trimStart();
        joiner = newParagraphs[0] ? ' ' : '';
        if (!newParagraphs[0]) newParagraphs.shift();
    } else if (repeatedBlockPrefix) {
        joiner = newParagraphs[0] ? repeatedBlockPrefix.joiner : null;
    } else {
        const fragment = removeWordOverlap(previous, currentFirstParagraph);
        newParagraphs[0] = fragment.next;
        joiner = fragment.joiner;
    }

    if (!newParagraphs.length) return previous;
    const separator = joiner === null ? joinerFor(previous, newParagraphs[0]) : joiner;
    return `${previous}${separator}${newParagraphs.join('\n\n')}`;
}
