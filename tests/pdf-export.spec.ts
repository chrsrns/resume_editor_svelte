import { test, expect, type Page } from '@playwright/test';
import { mockApiResponse, setAuthToken } from './mocks';

const resumeId = 'r1';
const otherResumeId = 'r2';
const pdfUrlPattern = new RegExp(`/api/resume/${resumeId}/export/pdf(\\?.*)?$`);

const resume = {
    id: resumeId,
    name: 'My Resume',
    profile_image_url: null,
    location: null,
    email: 'test@example.com',
    github_url: null,
    video: null,
    mobile_number: null,
    executive_summary: null,
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    created_by: 1,
    visibility: 'public',
    is_variant: false,
    base_resume_id: null,
    show_variant_tag: null,
    company_name: null,
    role_title: null,
    target_date: null,
    target_date_precision: null,
    job_description: null,
    variant_label: null
};

const otherResume = { ...resume, id: otherResumeId, name: 'Other Resume' };

const pdfBytes = '%PDF-1.4 fake-pdf-bytes';

async function mockEmptySections(page: Page, id: string) {
    await mockApiResponse(page, `**/api/resume/${id}/education`, 200, []);
    await mockApiResponse(page, `**/api/resume/${id}/work_experiences`, 200, []);
    await mockApiResponse(page, `**/api/resume/${id}/skills`, 200, []);
    await mockApiResponse(page, `**/api/resume/${id}/portfolio_projects`, 200, []);
    await mockApiResponse(page, `**/api/resume/${id}/languages`, 200, []);
}

async function mockPdfSuccess(page: Page, delayMs = 0) {
    await page.route(pdfUrlPattern, async (route) => {
        if (delayMs > 0) {
            await new Promise((resolve) => setTimeout(resolve, delayMs));
        }
        await route.fulfill({
            status: 200,
            contentType: 'application/pdf',
            body: pdfBytes
        });
    });
}

async function openDetailPage(page: Page, id = resumeId) {
    await mockApiResponse(page, '**/api/auth/me', 200, null);
    await mockApiResponse(page, `**/api/resume/${id}`, 200, id === resumeId ? resume : otherResume);
    await mockEmptySections(page, id);
    await page.goto(`/resume_editor/resumes/${id}`);
    await expect(page.getByText(id === resumeId ? 'My Resume' : 'Other Resume')).toBeVisible();
    await page.waitForLoadState('networkidle');
}

async function openCapsDialog(page: Page) {
    await page.getByRole('button', { name: 'Export PDF', exact: true }).click();
    await expect(
        page.getByRole('dialog').getByRole('heading', { name: 'Export PDF' })
    ).toBeVisible();
}

// --- cap modal open/cancel: cancel closes without firing a request ---

test('cap modal opens on Export PDF click and cancel fires no request', async ({ page }) => {
    await openDetailPage(page);

    let requests = 0;
    await page.route(pdfUrlPattern, async (route) => {
        requests += 1;
        await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes });
    });

    await openCapsDialog(page);
    await expect(page.getByPlaceholder('default 6')).toBeVisible();
    await expect(page.getByPlaceholder('default 2')).toBeVisible();

    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(requests).toBe(0);
});

// --- Escape closes the caps modal without firing a request ---

test('Escape closes the cap modal and fires no request', async ({ page }) => {
    await openDetailPage(page);

    let requests = 0;
    await page.route(pdfUrlPattern, async (route) => {
        requests += 1;
        await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes });
    });

    await openCapsDialog(page);
    await page.keyboard.press('Escape');
    await expect(
        page.getByRole('dialog').getByRole('heading', { name: 'Export PDF' })
    ).not.toBeVisible();
    expect(requests).toBe(0);
});

// --- empty inputs: request URL carries no print params ---

test('export with empty inputs omits print params', async ({ page }) => {
    await openDetailPage(page);

    let requestedUrl: string | null = null;
    await page.route(pdfUrlPattern, async (route) => {
        requestedUrl = route.request().url();
        await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes });
    });

    await openCapsDialog(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForEvent('download');

    expect(requestedUrl).toBeTruthy();
    expect(requestedUrl).not.toContain('print_projects');
    expect(requestedUrl).not.toContain('print_experiences');
});

// --- caps entered: query params arrive ---

test('export with caps sends print_projects and print_experiences params', async ({ page }) => {
    await openDetailPage(page);

    let requestedUrl: string | null = null;
    await page.route(pdfUrlPattern, async (route) => {
        requestedUrl = route.request().url();
        await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes });
    });

    await openCapsDialog(page);
    await page.getByLabel('Portfolio projects').fill('3');
    await page.getByLabel('Work experiences').fill('4');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForEvent('download');

    expect(requestedUrl).toContain('print_projects=3');
    expect(requestedUrl).toContain('print_experiences=4');
});

// --- invalid input: inline validation message, no request ---

test('invalid cap input blocks export with inline validation and no request', async ({ page }) => {
    await openDetailPage(page);

    let requests = 0;
    await page.route(pdfUrlPattern, async (route) => {
        requests += 1;
        await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes });
    });

    await openCapsDialog(page);
    await page.getByLabel('Portfolio projects').fill('abc');
    await page.getByRole('button', { name: 'Export', exact: true }).click();

    await expect(page.getByText('Enter a positive whole number, or leave empty')).toBeVisible();
    expect(requests).toBe(0);
    // a validation-blocked Export writes nothing to storage
    expect(await page.evaluate(() => localStorage.getItem('pdf_print_caps'))).toBeNull();

    // the caps dialog stays open; correcting the input unblocks
    await page.getByLabel('Portfolio projects').fill('0');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByText('Enter a positive whole number, or leave empty')).toBeVisible();
    expect(requests).toBe(0);
});

// --- remembered caps prefill the dialog on a later visit ---

test('remembered caps prefill the dialog after reload', async ({ page }) => {
    await openDetailPage(page);
    await mockPdfSuccess(page);

    await openCapsDialog(page);
    await page.getByLabel('Portfolio projects').fill('3');
    await page.getByLabel('Work experiences').fill('4');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForEvent('download');

    await page.reload();
    await expect(page.getByText('My Resume')).toBeVisible();
    await page.waitForLoadState('networkidle');

    await openCapsDialog(page);
    await expect(page.getByLabel('Portfolio projects')).toHaveValue('3');
    await expect(page.getByLabel('Work experiences')).toHaveValue('4');
});

// --- loading modal blocks interaction while the request is in flight ---

test('loading modal is visible and blocks page interaction until the response lands', async ({
    page
}) => {
    await openDetailPage(page);
    await mockPdfSuccess(page, 1200);

    let markdownRequests = 0;
    await page.route(`**/api/resume/${resumeId}/export/markdown`, async (route) => {
        markdownRequests += 1;
        await route.fulfill({ status: 200, contentType: 'text/markdown', body: '# x' });
    });

    await openCapsDialog(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();

    await expect(page.getByText('Rendering PDF')).toBeVisible();
    // caps dialog closed as soon as the export fired
    await expect(page.getByRole('button', { name: 'Cancel', exact: true })).toHaveCount(0);

    // clicking through the overlay must not reach the page beneath
    const markdownButton = page.getByRole('button', { name: 'Export Markdown', exact: true });
    const box = await markdownButton.boundingBox();
    if (box) {
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    }
    expect(markdownRequests).toBe(0);

    await page.waitForEvent('download');
    await expect(page.getByText('Rendering PDF')).not.toBeVisible();
});

// --- success: download fires with client-composed filename ---

test('successful export downloads the pdf as <resume name>.pdf', async ({ page }) => {
    await openDetailPage(page);
    await mockPdfSuccess(page);

    await openCapsDialog(page);
    const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('button', { name: 'Export', exact: true }).click()
    ]);

    expect(download.suggestedFilename()).toBe('My Resume.pdf');
});

// --- mid-flight navigation suppresses the download ---

test('navigating to another resume mid-flight suppresses the download', async ({ page }) => {
    test.setTimeout(20000);
    await openDetailPage(page);

    let fulfillPdf: () => void = () => {};
    await page.route(pdfUrlPattern, async (route) => {
        await new Promise<void>((resolve) => {
            fulfillPdf = () => {
                void route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes });
                resolve();
            };
        });
    });

    // the other resume's page data
    await mockApiResponse(page, `**/api/resume/${otherResumeId}`, 200, otherResume);
    await mockEmptySections(page, otherResumeId);

    await openCapsDialog(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByText('Rendering PDF')).toBeVisible();

    const downloadPromise = page
        .waitForEvent('download', { timeout: 2500 })
        .then(() => 'download')
        .catch(() => 'no-download');

    await page.goto(`/resume_editor/resumes/${otherResumeId}`);
    await expect(page.getByText('Other Resume')).toBeVisible();

    fulfillPdf();
    const outcome = await downloadPromise;
    expect(outcome).toBe('no-download');
    await expect(page.getByText('Rendering PDF')).toHaveCount(0);
});

// --- 503 surfaces the server message verbatim ---

test('503 renderer-unavailable surfaces the server message verbatim', async ({ page }) => {
    await openDetailPage(page);

    await page.route(pdfUrlPattern, async (route) => {
        await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ body: 'renderer queue is full' })
        });
    });

    await openCapsDialog(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();

    await expect(page.getByText('Rendering PDF')).not.toBeVisible();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('Export failed')).toBeVisible();
    await expect(dialog.getByText('renderer queue is full')).toBeVisible();
});

// --- 422 overflow surfaces the server message verbatim ---

test('422 layout overflow surfaces the server message verbatim', async ({ page }) => {
    await openDetailPage(page);

    await page.route(pdfUrlPattern, async (route) => {
        await route.fulfill({
            status: 422,
            contentType: 'application/json',
            body: JSON.stringify({
                body: 'print layout overflow: reduce print_projects or print_experiences'
            })
        });
    });

    await openCapsDialog(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();

    const dialog = page.getByRole('dialog');
    await expect(
        dialog.getByText('print layout overflow: reduce print_projects or print_experiences')
    ).toBeVisible();
});

// --- anonymous export: no Authorization header ---

test('anonymous export sends no Authorization header and succeeds', async ({ page }) => {
    await openDetailPage(page);

    let authHeader: string | undefined = 'unset';
    await page.route(pdfUrlPattern, async (route) => {
        authHeader = route.request().headers()['authorization'];
        await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes });
    });

    await openCapsDialog(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForEvent('download');

    expect(authHeader).toBeUndefined();
});

// --- authenticated export: bearer token attached ---

test('authenticated export sends the bearer token', async ({ page }) => {
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, {
        id: 1,
        email: 'test@example.com',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z'
    });
    await mockApiResponse(page, `**/api/resume/${resumeId}`, 200, resume);
    await mockEmptySections(page, resumeId);
    await page.goto(`/resume_editor/resumes/${resumeId}`);
    await expect(page.getByText('My Resume')).toBeVisible();
    await page.waitForLoadState('networkidle');

    let authHeader: string | null = null;
    await page.route(pdfUrlPattern, async (route) => {
        authHeader = route.request().headers()['authorization'] ?? null;
        await route.fulfill({ status: 200, contentType: 'application/pdf', body: pdfBytes });
    });

    await openCapsDialog(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.waitForEvent('download');

    expect(authHeader).toBe('Bearer test-token');
});
