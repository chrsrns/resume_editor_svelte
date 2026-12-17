import { test, expect, type Page } from '@playwright/test';
import { mockApiResponse, setAuthToken, resumeListPage } from './mocks';

const resumeId = 'r1';

const resume = {
    id: resumeId,
    name: 'Test Resume',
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

const user = {
    id: 1,
    email: 'test@example.com',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z'
};

async function mockEmptySections(page: Page) {
    await mockApiResponse(page, `**/api/resume/${resumeId}/education`, 200, []);
    await mockApiResponse(page, `**/api/resume/${resumeId}/work_experiences`, 200, []);
    await mockApiResponse(page, `**/api/resume/${resumeId}/skills`, 200, []);
    await mockApiResponse(page, `**/api/resume/${resumeId}/portfolio_projects`, 200, []);
    await mockApiResponse(page, `**/api/resume/${resumeId}/languages`, 200, []);
}

// --- V272: HeadsUpDialog closes on Escape regardless of focus position ---

test('heads-up dialog closes on Escape', async ({ page }) => {
    await mockApiResponse(page, '**/api/auth/me', 200, null);
    await mockApiResponse(page, /\/api\/resumes(\?.*)?$/, 200, resumeListPage([resume]));
    await page.goto('/resume_editor/resumes?source=backend');

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(page).not.toHaveURL(/source=backend/);
});

// --- V272: ErrorDialog closes on Escape regardless of focus position ---

test('error dialog closes on Escape', async ({ page }) => {
    await mockApiResponse(page, '**/api/auth/me', 200, null);
    await mockApiResponse(page, `**/api/resume/${resumeId}`, 200, resume);
    await mockEmptySections(page);
    await page.route(`**/api/resume/${resumeId}/export/markdown`, async (route) => {
        await route.fulfill({
            status: 403,
            contentType: 'application/json',
            body: JSON.stringify({ body: 'Forbidden' })
        });
    });
    await page.goto(`/resume_editor/resumes/${resumeId}`);
    await expect(page.getByText('Test Resume')).toBeVisible();
    await page.waitForLoadState('networkidle');

    await page.getByRole('button', { name: 'Export Markdown', exact: true }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
});

// --- V272: SaveResultPopup closes on Escape regardless of focus position ---

test('save result popup closes on Escape', async ({ page }) => {
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, user);
    await mockApiResponse(page, `**/api/resume/${resumeId}`, 200, resume);
    await mockEmptySections(page);
    await page.route(`**/api/resume/${resumeId}/skills`, async (route) => {
        if (route.request().method() === 'GET') {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify({ body: [] })
            });
        } else {
            await route.fulfill({
                status: 500,
                contentType: 'application/json',
                body: JSON.stringify({ body: 'Request failed' })
            });
        }
    });

    await page.goto(`/resume_editor/resumes/${resumeId}/edit?tab=skills`);
    await expect(page.getByText('Edit resume')).toBeVisible();

    await page.getByRole('textbox', { name: 'Skill name', exact: true }).first().fill('Playwright');
    await page.getByRole('button', { name: 'Add', exact: true }).first().click();
    await page.getByRole('button', { name: 'Save', exact: true }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page.getByText('Failed to save 1 item(s)')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
});
