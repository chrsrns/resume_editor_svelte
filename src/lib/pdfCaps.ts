import { browser } from '$app/environment';

const STORAGE_KEY = 'pdf_print_caps';
const CAP_PATTERN = /^[1-9][0-9]*$/;
const MAX_CAP = 4294967295;

export type CapParseResult = { kind: 'omit' } | { kind: 'ok'; value: number } | { kind: 'invalid' };

/**
 * Canonical-decimal cap grammar: the raw input value either is empty (omit the
 * param) or matches `^[1-9][0-9]*$` within u32 range. Lenient forms (`1.5`,
 * `0x10`, `1e2`, `+1`, `01`, whitespace-padded) are invalid, never coerced.
 */
export function parseCapInput(raw: string): CapParseResult {
    if (raw === '') {
        return { kind: 'omit' };
    }
    if (!CAP_PATTERN.test(raw)) {
        return { kind: 'invalid' };
    }
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value > MAX_CAP) {
        return { kind: 'invalid' };
    }
    return { kind: 'ok', value };
}

export interface PdfPrintCaps {
    printProjects?: number;
    printExperiences?: number;
}

function readStore(): Record<string, unknown> {
    if (!browser) return {};
    let raw: string | null;
    try {
        raw = localStorage.getItem(STORAGE_KEY);
    } catch {
        return {};
    }
    if (raw === null) return {};
    try {
        const parsed: unknown = JSON.parse(raw);
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
            return {};
        }
        return parsed as Record<string, unknown>;
    } catch {
        return {};
    }
}

function isCapValue(value: unknown): value is number {
    return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= MAX_CAP;
}

/**
 * Reads the remembered caps for one resume. Absent entries, unparseable JSON,
 * and wrong-shaped values all read as empty caps — never crash, never
 * prefill garbage.
 */
export function readPdfCaps(resumeId: string): PdfPrintCaps {
    if (!browser) return {};
    const store = readStore();
    const entry = store[resumeId];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
        return {};
    }
    const record = entry as Record<string, unknown>;
    const caps: PdfPrintCaps = {};
    if (isCapValue(record.printProjects)) {
        caps.printProjects = record.printProjects;
    }
    if (isCapValue(record.printExperiences)) {
        caps.printExperiences = record.printExperiences;
    }
    return caps;
}

/**
 * Wholesale-replaces the remembered caps for one resume. Only present caps
 * are stored; empty caps persist as absent keys, never 0/null/empty-string.
 */
export function writePdfCaps(resumeId: string, caps: PdfPrintCaps): void {
    if (!browser) return;
    const store = readStore();
    const entry: Record<string, number> = {};
    if (caps.printProjects !== undefined) {
        entry.printProjects = caps.printProjects;
    }
    if (caps.printExperiences !== undefined) {
        entry.printExperiences = caps.printExperiences;
    }
    if (Object.keys(entry).length > 0) {
        store[resumeId] = entry;
    } else {
        delete store[resumeId];
    }
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
        // Storage full or unavailable: remembering caps is a convenience,
        // never worth breaking the export flow over.
    }
}
