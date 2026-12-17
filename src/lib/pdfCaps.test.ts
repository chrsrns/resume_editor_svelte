import { describe, it, expect, vi, beforeEach } from 'vitest';

function makeFakeStorage(seed: Record<string, string> = {}) {
    const map = new Map(Object.entries(seed));
    return {
        getItem: (key: string) => (map.has(key) ? (map.get(key) as string) : null),
        setItem: (key: string, value: string) => {
            map.set(key, value);
        },
        removeItem: (key: string) => {
            map.delete(key);
        },
        clear: () => map.clear(),
        key: (index: number) => Array.from(map.keys())[index] ?? null,
        get length() {
            return map.size;
        }
    };
}

async function loadModule(seed: Record<string, string> = {}, browser = true) {
    vi.resetModules();
    const env = (await import('$app/environment')) as unknown as {
        setTestBrowser?: (value: boolean) => void;
    };
    env.setTestBrowser?.(browser);
    const storage = makeFakeStorage(seed);
    vi.stubGlobal('localStorage', storage);
    const mod = await import('./pdfCaps');
    return { mod, storage };
}

beforeEach(() => {
    vi.restoreAllMocks();
});

describe('parseCapInput', () => {
    it('treats empty input as omit', async () => {
        const { mod } = await loadModule();
        expect(mod.parseCapInput('')).toEqual({ kind: 'omit' });
    });

    it.each(['1', '6', '4294967295'])('accepts canonical decimal %s', async (value) => {
        const { mod } = await loadModule();
        expect(mod.parseCapInput(value)).toEqual({ kind: 'ok', value: Number(value) });
    });

    it.each(['0', '01', '1.5', '1e2', '+1', ' 5', '5 ', 'abc', '4294967296', '-3'])(
        'rejects %s as invalid',
        async (value) => {
            const { mod } = await loadModule();
            expect(mod.parseCapInput(value)).toEqual({ kind: 'invalid' });
        }
    );
});

describe('pdf_print_caps persistence', () => {
    it('round-trips written caps per resume id', async () => {
        const { mod } = await loadModule();
        mod.writePdfCaps('rid', { printProjects: 3, printExperiences: 2 });
        expect(mod.readPdfCaps('rid')).toEqual({ printProjects: 3, printExperiences: 2 });
    });

    it('reads an absent resume id as empty caps', async () => {
        const { mod } = await loadModule();
        expect(mod.readPdfCaps('missing')).toEqual({});
    });

    it('isolates caps between resume ids', async () => {
        const { mod } = await loadModule();
        mod.writePdfCaps('a', { printProjects: 1 });
        mod.writePdfCaps('b', { printExperiences: 9 });
        expect(mod.readPdfCaps('a')).toEqual({ printProjects: 1 });
        expect(mod.readPdfCaps('b')).toEqual({ printExperiences: 9 });
    });

    it('reads unparseable stored JSON as absent without throwing', async () => {
        const { mod } = await loadModule({ pdf_print_caps: '{{{not json' });
        expect(mod.readPdfCaps('rid')).toEqual({});
    });

    it.each([
        ['a string', '"hello"'],
        ['an array', '[1,2]'],
        ['string cap values', '{"rid":{"print_projects":"3"}}'],
        ['a null entry', '{"rid":null}']
    ])('reads wrong-shaped JSON (%s) as absent without throwing', async (_label, json) => {
        const { mod } = await loadModule({ pdf_print_caps: json });
        expect(mod.readPdfCaps('rid')).toEqual({});
    });

    it('persists empty caps as absent keys — never 0, null, or empty string', async () => {
        const { mod, storage } = await loadModule();
        mod.writePdfCaps('rid', {});
        const raw = storage.getItem('pdf_print_caps');
        if (raw !== null) {
            const parsed = JSON.parse(raw) as Record<string, Record<string, unknown>>;
            const entry = parsed['rid'] ?? {};
            expect(entry.printProjects).toBeUndefined();
            expect(entry.printExperiences).toBeUndefined();
            expect(Object.values(entry)).not.toContain(0);
            expect(Object.values(entry)).not.toContain(null);
            expect(Object.values(entry)).not.toContain('');
        }
        expect(mod.readPdfCaps('rid')).toEqual({});
    });

    it('stores only the caps that are present', async () => {
        const { mod } = await loadModule();
        mod.writePdfCaps('rid', { printProjects: 5 });
        expect(mod.readPdfCaps('rid')).toEqual({ printProjects: 5 });
        expect(mod.readPdfCaps('rid').printExperiences).toBeUndefined();
    });

    it('wholesale-replaces prior caps for the same resume id', async () => {
        const { mod } = await loadModule();
        mod.writePdfCaps('rid', { printProjects: 5, printExperiences: 5 });
        mod.writePdfCaps('rid', { printExperiences: 2 });
        expect(mod.readPdfCaps('rid')).toEqual({ printExperiences: 2 });
    });

    it('no-ops without throwing when not in a browser', async () => {
        const { mod } = await loadModule({}, false);
        expect(() => {
            mod.writePdfCaps('rid', { printProjects: 1 });
            mod.readPdfCaps('rid');
        }).not.toThrow();
        expect(mod.readPdfCaps('rid')).toEqual({});
    });
});
