import { foldText } from './normalize';

/** Words of `candidate` all found in `expected` or the reverse, the shorter side deciding: tolerates word order and credit suffixes. Musify's `_looselyMatch`. */
export function looselyMatches(candidate: string, expected: string): boolean {
    const candidateWords = new Set(foldText(candidate).split(' ').filter(Boolean));
    const expectedWords = new Set(foldText(expected).split(' ').filter(Boolean));
    if (!candidateWords.size || !expectedWords.size) {
        return true;
    }
    const [shorter, longer] = candidateWords.size <= expectedWords.size ? [candidateWords, expectedWords] : [expectedWords, candidateWords];
    for (const word of shorter) {
        if (!longer.has(word)) {
            return false;
        }
    }
    return true;
}

export function levenshtein(first: string, second: string): number {
    if (first === second) {
        return 0;
    }
    if (!first.length) {
        return second.length;
    }
    if (!second.length) {
        return first.length;
    }
    let previous = Array.from({ length: second.length + 1 }, (_, index) => index);
    for (let row = 1; row <= first.length; row++) {
        const current = [row];
        for (let column = 1; column <= second.length; column++) {
            const substitution = previous[column - 1] + (first[row - 1] === second[column - 1] ? 0 : 1);
            current[column] = Math.min(substitution, previous[column] + 1, current[column - 1] + 1);
        }
        previous = current;
    }
    return previous[second.length];
}

/** 1 for identical folded strings, 0 for nothing in common. */
export function textSimilarity(first: string, second: string): number {
    const foldedFirst = foldText(first);
    const foldedSecond = foldText(second);
    const longest = Math.max(foldedFirst.length, foldedSecond.length);
    if (!longest) {
        return 1;
    }
    return 1 - levenshtein(foldedFirst, foldedSecond) / longest;
}
