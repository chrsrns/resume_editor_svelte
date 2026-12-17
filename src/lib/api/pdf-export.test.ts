import { describe, it, expect, vi, beforeEach } from 'vitest';
import { get } from 'svelte/store';
import { exportResumePdf } from './resumes';
import { ApiError } from './client';
import { authToken, setAuthToken, clearAuthToken } from '$lib/auth';

const PDF_BYTES = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0xff, 0xfe, 0x00, 0x80]);

function pdfResponse(): Response {
    return new Response(PDF_BYTES, {
        status: 200,
        headers: { 'Content-Type': 'application/pdf' }
    });
}

function errorResponse(status: number, message: string): Response {
    return new Response(JSON.stringify({ body: message }), {
        status,
        headers: { 'Content-Type': 'application/json' }
    });
}

function lastCall() {
    const calls = vi.mocked(fetch).mock.calls;
    return calls[calls.length - 1];
}

function lastUrl(): string {
    return lastCall()[0] as string;
}

function lastInit(): RequestInit {
    return lastCall()[1] as RequestInit;
}

beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('fetch', vi.fn());
    clearAuthToken();
});

describe('exportResumePdf', () => {
    it('returns the binary body byte-exact — no text round-trip corruption', async () => {
        vi.mocked(fetch).mockResolvedValue(pdfResponse());

        const blob = await exportResumePdf('rid');

        const bytes = new Uint8Array(await blob.arrayBuffer());
        expect(Array.from(bytes)).toEqual(Array.from(PDF_BYTES));
    });

    it('sends both caps as query params when present', async () => {
        vi.mocked(fetch).mockResolvedValue(pdfResponse());

        await exportResumePdf('rid', { printProjects: 3, printExperiences: 2 });

        expect(lastUrl()).toContain('print_projects=3');
        expect(lastUrl()).toContain('print_experiences=2');
    });

    it('omits absent caps from the query entirely', async () => {
        vi.mocked(fetch).mockResolvedValue(pdfResponse());

        await exportResumePdf('rid', { printProjects: 4 });

        expect(lastUrl()).toContain('print_projects=4');
        expect(lastUrl()).not.toContain('print_experiences');

        vi.mocked(fetch).mockResolvedValue(pdfResponse());
        await exportResumePdf('rid');

        expect(lastUrl()).not.toContain('print_projects');
        expect(lastUrl()).not.toContain('print_experiences');
    });

    it.each([400, 404, 422, 500, 503])(
        'throws ApiError with the envelope body verbatim on %i',
        async (status) => {
            vi.mocked(fetch).mockResolvedValue(errorResponse(status, 'server message'));

            await expect(exportResumePdf('rid')).rejects.toMatchObject({
                status,
                message: 'server message'
            });
        }
    );

    it('attaches a bearer header when a token exists', async () => {
        setAuthToken('tok');
        vi.mocked(fetch).mockResolvedValue(pdfResponse());

        await exportResumePdf('rid');

        expect((lastInit().headers as Record<string, string>).Authorization).toBe('Bearer tok');
    });

    it('sends no Authorization header when no token exists', async () => {
        vi.mocked(fetch).mockResolvedValue(pdfResponse());

        await exportResumePdf('rid');

        const headers = (lastInit().headers ?? {}) as Record<string, string>;
        expect(headers.Authorization).toBeUndefined();
    });

    it('performs a single attempt — no retry on 500 or network failure', async () => {
        vi.mocked(fetch).mockResolvedValue(errorResponse(500, 'err'));
        await expect(exportResumePdf('rid')).rejects.toBeInstanceOf(ApiError);
        expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);

        vi.mocked(fetch).mockRejectedValue(new TypeError('net down'));
        await expect(exportResumePdf('rid')).rejects.toBeInstanceOf(TypeError);
        expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    });

    it('clears the auth token on 401 when the request carried one', async () => {
        setAuthToken('tok');
        vi.mocked(fetch).mockResolvedValue(errorResponse(401, 'unauthorized'));

        await expect(exportResumePdf('rid')).rejects.toBeInstanceOf(ApiError);

        expect(get(authToken)).toBeNull();
    });
});
