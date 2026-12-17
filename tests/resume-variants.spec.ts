import { test, expect } from '@playwright/test';
import { mockApiMethods, mockApiResponse, setAuthToken, resumeListPage } from './mocks';
import type { Resume } from '$lib/types';

const user = {
    id: 1,
    email: 'owner@example.com',
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z'
};

const baseResume: Resume = {
    id: 'r1',
    name: 'Base Resume',
    profile_image_url: null,
    location: null,
    email: 'owner@example.com',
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

const variantResume: Resume = {
    ...baseResume,
    id: 'r2',
    created_by: 1,
    is_variant: true,
    base_resume_id: 'r1',
    show_variant_tag: true,
    company_name: 'Acme',
    role_title: 'Engineer',
    target_date: '2026-03',
    target_date_precision: 'month',
    job_description: 'Build things',
    variant_label: 'Platform'
};

test('variant API helpers call create and list endpoints with auth', async ({ page }) => {
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, user);
    await mockApiResponse(page, /\/api\/resumes(\?.*)?$/, 200, resumeListPage([]));

    let createAuthHeader: string | null = null;
    let listAuthHeader: string | null = null;
    let createBody: unknown = null;

    await mockApiMethods(page, '**/api/resume/r1/variants', {
        GET: {
            status: 200,
            body: [variantResume],
            callback: (req) => {
                listAuthHeader = req.headers()['authorization'] ?? null;
            }
        },
        POST: {
            status: 201,
            body: variantResume,
            callback: async (req) => {
                createAuthHeader = req.headers()['authorization'] ?? null;
                createBody = await req.postDataJSON();
            }
        }
    });

    await page.goto('/resume_editor/resumes');
    await page.waitForLoadState('networkidle');

    const result = await page.evaluate(async () => {
        const moduleUrl = '/resume_editor/src/lib/api/resumes.ts';
        const api = (await import(moduleUrl)) as {
            createVariant: (id: string, data: { company_name?: string }) => Promise<Resume>;
            listVariants: (id: string) => Promise<Resume[]>;
        };
        const created = await api.createVariant('r1', { company_name: 'Acme' });
        const variants = await api.listVariants('r1');
        return { created, variants };
    });

    expect(result.created).toMatchObject({ id: 'r2', is_variant: true });
    expect(result.variants).toHaveLength(1);
    expect(createBody).toEqual({ company_name: 'Acme' });
    expect(createAuthHeader).toBe('Bearer test-token');
    expect(listAuthHeader).toBe('Bearer test-token');
});

const variants: Resume[] = [
    {
        ...variantResume,
        id: 'r2',
        company_name: 'Acme',
        role_title: 'Engineer',
        target_date: '2026-03',
        variant_label: 'Platform'
    },
    {
        ...variantResume,
        id: 'r3',
        company_name: 'Globex',
        role_title: 'Designer',
        target_date: null,
        target_date_precision: null,
        variant_label: 'Late'
    },
    {
        ...variantResume,
        id: 'r4',
        company_name: 'Initech',
        role_title: 'Lead',
        target_date: '2026-04-02',
        target_date_precision: 'day',
        variant_label: 'Priority'
    },
    {
        ...variantResume,
        id: 'r5',
        company_name: 'Umbrella',
        role_title: 'Researcher',
        target_date: '2025',
        target_date_precision: 'year',
        variant_label: 'Archive'
    }
];

const orphanVariant: Resume = {
    ...variantResume,
    id: 'r6',
    name: 'Orphan Resume',
    is_variant: true,
    base_resume_id: null,
    show_variant_tag: null,
    company_name: 'Hidden Base Co',
    role_title: 'Secret Role',
    target_date: '2027',
    target_date_precision: 'year',
    variant_label: 'Hidden Base'
};

const otherBase: Resume = {
    ...baseResume,
    id: 'r7',
    name: 'Other Base',
    created_by: 2
};

test('list groups variants under owned base and supports truncation', async ({ page }) => {
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, user);
    await mockApiResponse(
        page,
        /\/api\/resumes(\?.*)?$/,
        200,
        resumeListPage([
            baseResume,
            otherBase,
            orphanVariant,
            variants[0],
            variants[1],
            variants[2],
            variants[3]
        ])
    );

    await page.goto('/resume_editor/resumes');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('link', { name: 'Base Resume' })).toHaveAttribute(
        'href',
        '/resume_editor/resumes/r1'
    );
    await expect(page.getByText('4 variants')).toBeVisible();
    await expect(page.getByRole('link', { name: 'New variant' })).toHaveAttribute(
        'href',
        '/resume_editor/resumes/r1/variants/new'
    );

    const disclosure = page.getByRole('button', { name: 'Toggle variants for Base Resume' });
    await expect(disclosure).toHaveAttribute('aria-expanded', 'true');

    const variantLinks = page.locator('.variantList a.variantLink');
    await expect(variantLinks).toHaveCount(3);
    await expect(variantLinks.nth(0)).toContainText('Initech');
    await expect(variantLinks.nth(1)).toContainText('Acme');
    await expect(variantLinks.nth(2)).toContainText('Umbrella');
    await expect(page.getByRole('link', { name: /Globex/ })).toHaveCount(0);

    const showAll = page.getByRole('button', { name: 'Show all (4)…' });
    await expect(showAll).toBeVisible();
    await showAll.click();
    await expect(variantLinks).toHaveCount(4);
    await expect(variantLinks.nth(3)).toContainText('Globex');

    await disclosure.click();
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    await expect(variantLinks).toHaveCount(0);
    await expect(page).toHaveURL('/resume_editor/resumes');

    await disclosure.press('Enter');
    await expect(disclosure).toHaveAttribute('aria-expanded', 'true');
    await expect(variantLinks).toHaveCount(4);

    await disclosure.press('Space');
    await expect(disclosure).toHaveAttribute('aria-expanded', 'false');
    await expect(variantLinks).toHaveCount(0);
    await expect(page).toHaveURL('/resume_editor/resumes');

    const orphanLink = page.getByRole('link', { name: /Orphan Resume/ });
    await expect(orphanLink).toHaveAttribute('href', '/resume_editor/resumes/r6');
    await expect(orphanLink.getByText('variant', { exact: true })).toBeVisible();
    await expect(orphanLink).not.toContainText('Hidden Base Co');

    await expect(page.getByRole('link', { name: 'Other Base' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'New variant' })).toHaveCount(1);
});

test('list hides owner-only variant count and action from non-owner', async ({ page }) => {
    await mockApiResponse(page, '**/api/auth/me', 200, null);
    await mockApiResponse(
        page,
        /\/api\/resumes(\?.*)?$/,
        200,
        resumeListPage([baseResume, variants[0]])
    );

    await page.goto('/resume_editor/resumes');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('link', { name: 'Base Resume' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Acme/ })).toBeVisible();
    await expect(page.getByText(/variants/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'New variant' })).toHaveCount(0);
});

test('list renders zero-variant base without disclosure control', async ({ page }) => {
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, user);
    await mockApiResponse(
        page,
        /\/api\/resumes(\?.*)?$/,
        200,
        resumeListPage([baseResume, otherBase])
    );

    await page.goto('/resume_editor/resumes');
    await page.waitForLoadState('networkidle');

    await expect(page.getByRole('link', { name: 'Base Resume' })).toBeVisible();
    await expect(page.getByText('no variants')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Toggle variants for Base Resume' })).toHaveCount(
        0
    );
    await expect(page.getByRole('button', { name: 'Toggle variants for Other Base' })).toHaveCount(
        0
    );
    await expect(page.getByRole('link', { name: 'New variant' })).toHaveCount(1);
});

async function mockEmptySections(page: import('@playwright/test').Page, id: string) {
    await mockApiResponse(page, `**/api/resume/${id}/education`, 200, []);
    await mockApiResponse(page, `**/api/resume/${id}/work_experiences`, 200, []);
    await mockApiResponse(page, `**/api/resume/${id}/skills`, 200, []);
    await mockApiResponse(page, `**/api/resume/${id}/portfolio_projects`, 200, []);
    await mockApiResponse(page, `**/api/resume/${id}/languages`, 200, []);
}

async function openNewVariantPage(page: import('@playwright/test').Page, base = baseResume) {
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, user);
    await mockApiResponse(page, `**/api/resume/${base.id}`, 200, base);
    await page.goto(`/resume_editor/resumes/${base.id}/variants/new`);
    await expect(page.getByRole('heading', { name: 'New variant' })).toBeVisible();
}

test('new variant redirects unauthenticated users', async ({ page }) => {
    await page.goto('/resume_editor/resumes/r1/variants/new');
    await expect(page).toHaveURL('/resume_editor/auth/login');
});

test('new variant forbids non-owner', async ({ page }) => {
    const otherUser = { ...user, id: 2, email: 'other@example.com' };
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, otherUser);
    await mockApiResponse(page, '**/api/resume/r1', 200, baseResume);

    await page.goto('/resume_editor/resumes/r1/variants/new');

    await expect(page.getByText('Forbidden')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create variant' })).toHaveCount(0);
});

test('new variant initializes visibility and submits normalized metadata with auth', async ({
    page
}) => {
    const privateBase = { ...baseResume, visibility: 'private' as const };
    await openNewVariantPage(page, privateBase);

    await expect(page.getByText(`Copy of ${privateBase.name}`)).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Public' })).not.toBeChecked();
    await expect(page.getByRole('checkbox', { name: 'Show variant tag' })).toBeChecked();
    await expect(page.getByText(/cannot see the base/)).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Name' })).toHaveCount(0);

    await page.getByRole('textbox', { name: 'Company' }).fill('  Acme  ');
    await page.getByRole('textbox', { name: 'Role / title' }).fill(' Backend Engineer ');
    await page.getByLabel('Target date year').selectOption('2026');
    await page.getByLabel('Target date month').selectOption('3');
    await page.getByRole('textbox', { name: 'Label' }).fill(' Backend ');
    await page.getByRole('textbox', { name: 'Job description' }).fill(' Build systems ');
    await page.getByRole('radio', { name: 'Public' }).check();
    await page.getByRole('checkbox', { name: 'Show variant tag' }).uncheck();

    let createBody: Record<string, unknown> | null = null;
    let authHeader: string | null = null;
    await mockApiMethods(page, '**/api/resume/r1/variants', {
        POST: {
            status: 201,
            body: variantResume,
            callback: async (req) => {
                authHeader = req.headers()['authorization'] ?? null;
                createBody = await req.postDataJSON();
            }
        }
    });
    await mockApiResponse(page, '**/api/resume/r2', 200, variantResume);
    await mockEmptySections(page, 'r2');

    await page.getByRole('button', { name: 'Create variant' }).click();

    await expect(page).toHaveURL('/resume_editor/resumes/r2/edit');
    expect(createBody).toEqual({
        company_name: 'Acme',
        role_title: 'Backend Engineer',
        target_date: '2026-03',
        job_description: 'Build systems',
        variant_label: 'Backend',
        visibility: 'public',
        show_variant_tag: false
    });
    expect(authHeader).toBe('Bearer test-token');
});

test('new variant initializes Public from a public base', async ({ page }) => {
    await openNewVariantPage(page, { ...baseResume, visibility: 'public' as const });

    await expect(page.getByRole('radio', { name: 'Public' })).toBeChecked();
});

test('new variant cancel returns to base', async ({ page }) => {
    await openNewVariantPage(page);
    await mockApiResponse(page, '**/api/resume/r1', 200, baseResume);
    await mockEmptySections(page, 'r1');

    await page.getByRole('button', { name: 'Cancel' }).click();

    await expect(page).toHaveURL('/resume_editor/resumes/r1');
});

test('new variant surfaces create failure', async ({ page }) => {
    await openNewVariantPage(page);
    await mockApiMethods(page, '**/api/resume/r1/variants', {
        POST: { status: 403, body: 'Cannot create a variant for this resume' }
    });

    await page.getByRole('button', { name: 'Create variant' }).click();

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Cannot create a variant for this resume')).toBeVisible();
    await expect(page).toHaveURL('/resume_editor/resumes/r1/variants/new');

    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click();
    await expect(page.getByRole('button', { name: 'Create variant' })).toBeEnabled();
});

async function openVariantEditPage(page: import('@playwright/test').Page, resume = variantResume) {
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, user);
    await mockApiResponse(page, `**/api/resume/${resume.id}`, 200, resume);
    await mockEmptySections(page, resume.id);
    await page.goto(`/resume_editor/resumes/${resume.id}/edit`);
    await expect(page.getByText('Edit resume')).toBeVisible();
}

test('edit variant updates targeting metadata and omits email', async ({ page }) => {
    await openVariantEditPage(page);

    await expect(page.getByText('Variant targeting')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Email' })).toHaveAttribute('readonly', '');
    const showTag = page.getByRole('checkbox', { name: 'Show variant tag' });
    await expect(showTag).toBeChecked();
    await showTag.uncheck();

    await page.getByRole('textbox', { name: 'Company' }).fill(' NewCo ');
    await page.getByRole('textbox', { name: 'Role / title' }).fill(' Staff Engineer ');
    await page.getByLabel('Target date month').selectOption('5');
    await page.getByRole('textbox', { name: 'Label' }).fill(' Application ');
    await page.getByRole('textbox', { name: 'Job description' }).fill(' Updated JD ');

    let updateBody: Record<string, unknown> | null = null;
    await mockApiMethods(page, `**/api/resume/${variantResume.id}`, {
        PUT: {
            status: 200,
            body: variantResume,
            callback: async (req) => {
                updateBody = await req.postDataJSON();
            }
        }
    });

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('All changes saved successfully!')).toBeVisible();

    expect(updateBody).toMatchObject({
        company_name: 'NewCo',
        role_title: 'Staff Engineer',
        target_date: '2026-05',
        job_description: 'Updated JD',
        variant_label: 'Application',
        show_variant_tag: false
    });
    expect(updateBody).not.toHaveProperty('email');
    expect(updateBody).not.toHaveProperty('is_variant');
    expect(updateBody).not.toHaveProperty('base_resume_id');
    expect(updateBody).not.toHaveProperty('target_date_precision');
});

test('edit base resume keeps email editable and hides variant controls', async ({ page }) => {
    await openVariantEditPage(page, baseResume);

    await expect(page.getByText('Variant targeting')).toHaveCount(0);
    await expect(page.getByRole('checkbox', { name: 'Show variant tag' })).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Email' })).not.toHaveAttribute('readonly', '');

    let updateBody: Record<string, unknown> | null = null;
    await mockApiMethods(page, `**/api/resume/${baseResume.id}`, {
        PUT: {
            status: 200,
            body: baseResume,
            callback: async (req) => {
                updateBody = await req.postDataJSON();
            }
        }
    });

    await page.getByRole('textbox', { name: 'Email' }).fill('changed@example.com');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('All changes saved successfully!')).toBeVisible();

    expect(updateBody).toMatchObject({ email: 'changed@example.com' });
    expect(updateBody).not.toHaveProperty('company_name');
    expect(updateBody).not.toHaveProperty('show_variant_tag');
});

async function openResumeDetailPage(
    page: import('@playwright/test').Page,
    resume: Resume,
    current = user,
    baseResult?: { status: number; body: unknown }
) {
    if (current) {
        await setAuthToken(page);
        await mockApiResponse(page, '**/api/auth/me', 200, current);
    } else {
        await mockApiResponse(page, '**/api/auth/me', 200, null);
    }
    await mockApiResponse(page, `**/api/resume/${resume.id}`, 200, resume);
    if (baseResult && resume.base_resume_id !== null) {
        await mockApiResponse(
            page,
            `**/api/resume/${resume.base_resume_id}`,
            baseResult.status,
            baseResult.body
        );
    }
    await mockEmptySections(page, resume.id);
    await page.goto(`/resume_editor/resumes/${resume.id}`);
    await expect(page.getByRole('heading', { name: resume.name })).toBeVisible();
}

test('detail shows variant chrome, base link, and read-only targeting', async ({ page }) => {
    await openResumeDetailPage(page, variantResume, user, { status: 200, body: baseResume });

    await expect(page.getByText('variant', { exact: true })).toBeVisible();
    const strip = page.locator('.variantStrip');
    await expect(strip).toContainText('Acme');
    await expect(strip).toContainText('Engineer');
    await expect(strip).toContainText('March 2026');
    await expect(strip).toContainText('Platform');
    await expect(strip).not.toContainText('Build things');

    const baseLink = page.getByRole('link', { name: 'Variant of Base Resume' });
    await expect(baseLink).toHaveAttribute('href', '/resume_editor/resumes/r1');

    const card = page.locator('section', { hasText: 'Variant targeting' });
    await expect(card).toBeVisible();
    await expect(card).toContainText('Acme');
    await expect(card).toContainText('Engineer');
    await expect(card).toContainText('March 2026');
    await expect(card).toContainText('Platform');
    await expect(card).toContainText('Build things');
});

test('detail navigates from variant to base without refresh', async ({ page }) => {
    await openResumeDetailPage(page, variantResume, user, { status: 200, body: baseResume });
    await mockEmptySections(page, 'r1');
    await mockApiResponse(page, '**/api/resume/r1/variants', 200, [variantResume]);

    await page.getByRole('link', { name: 'Variant of Base Resume' }).click();

    await expect(page).toHaveURL('/resume_editor/resumes/r1');
    await expect(page.getByRole('heading', { name: 'Base Resume' })).toBeVisible();
    await expect(page.locator('.variantStrip')).toHaveCount(0);
    await expect(page.getByText('Variant targeting')).toHaveCount(0);
    await expect(page.locator('.variantsCard')).toBeVisible();
});

test('detail navigates from base to variant via variants card', async ({ page }) => {
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, user);
    await mockApiResponse(page, '**/api/resume/r1', 200, baseResume);
    await mockApiResponse(page, '**/api/resume/r1/variants', 200, [variantResume]);
    await mockApiResponse(page, '**/api/resume/r2', 200, variantResume);
    await mockEmptySections(page, 'r1');
    await mockEmptySections(page, 'r2');

    await page.goto('/resume_editor/resumes/r1');
    await expect(page.getByRole('heading', { name: 'Base Resume' })).toBeVisible();
    await expect(page.locator('.variantsCard')).toBeVisible();
    await page.getByRole('link', { name: /Acme/ }).click();

    await expect(page).toHaveURL('/resume_editor/resumes/r2');
    await expect(page.locator('.variantStrip')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Variant of Base Resume' })).toBeVisible();
    await expect(page.getByText('Variant targeting')).toBeVisible();
});

test('detail falls back to resume id when base lookup fails', async ({ page }) => {
    await openResumeDetailPage(page, variantResume, user, { status: 403, body: 'Forbidden' });

    const baseLink = page.getByRole('link', { name: 'Variant of resume #r1' });
    await expect(baseLink).toHaveAttribute('href', '/resume_editor/resumes/r1');
});

test('hidden-base variant detail shows no variant chrome', async ({ page }) => {
    await openResumeDetailPage(page, orphanVariant);

    await expect(page.getByText('variant', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Variant of', { exact: false })).toHaveCount(0);
    await expect(page.getByText('Variant targeting')).toHaveCount(0);
    await expect(page.getByText('Hidden Base Co')).toHaveCount(0);
});

test('detail shows owner-only New variant action on non-variant resumes', async ({ page }) => {
    await openResumeDetailPage(page, baseResume);

    await expect(page.getByRole('link', { name: 'New variant' })).toHaveAttribute(
        'href',
        '/resume_editor/resumes/r1/variants/new'
    );
});

test('detail hides New variant action for variants and non-owners', async ({ page }) => {
    await openResumeDetailPage(page, variantResume, user, { status: 200, body: baseResume });
    await expect(page.getByRole('link', { name: 'New variant' })).toHaveCount(0);

    const otherUser = { ...user, id: 2 };
    await openResumeDetailPage(page, baseResume, otherUser);
    await expect(page.getByRole('link', { name: 'New variant' })).toHaveCount(0);
});

test('detail variants card preserves server order and truncates', async ({ page }) => {
    const serverOrder = [variants[1], variants[0], variants[2], variants[3]];
    await mockApiResponse(page, '**/api/resume/r1/variants', 200, serverOrder);
    await openResumeDetailPage(page, baseResume);

    const card = page.locator('section', { hasText: 'Variants of this resume (4)' });
    await expect(card).toBeVisible();

    const rows = card.locator('a.variantLink');
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText('Globex');
    await expect(rows.nth(1)).toContainText('Acme');
    await expect(rows.nth(2)).toContainText('Initech');

    await card.getByRole('button', { name: 'Show all (4)…' }).click();
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(3)).toContainText('Umbrella');
});

test('detail variants card retries after failure', async ({ page }) => {
    await mockApiResponse(page, '**/api/resume/r1/variants', 500, 'boom');
    await openResumeDetailPage(page, baseResume);

    await expect(page.getByText('boom')).toBeVisible();
    await mockApiResponse(page, '**/api/resume/r1/variants', 200, [variants[0]]);
    await page.getByRole('button', { name: 'Retry' }).click();

    await expect(page.locator('section', { hasText: 'Variants of this resume (1)' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Acme/ })).toBeVisible();
});

test('detail does not fetch variants for non-owner or variant resumes', async ({ page }) => {
    let variantsCalls = 0;
    await page.route('**/api/resume/*/variants', async (route) => {
        variantsCalls += 1;
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ body: [] })
        });
    });

    const otherUser = { ...user, id: 2 };
    await openResumeDetailPage(page, baseResume, otherUser);
    await openResumeDetailPage(page, variantResume, user, { status: 200, body: baseResume });

    expect(variantsCalls).toBe(0);
});

test('detail variants card hidden when server returns empty', async ({ page }) => {
    await mockApiResponse(page, '**/api/resume/r1/variants', 200, []);
    await openResumeDetailPage(page, baseResume);

    await expect(page.getByText('Variants of this resume')).toHaveCount(0);
});

test('variant delete reuses shared delete flow and navigates to list', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await openVariantEditPage(page);
    await mockApiResponse(page, /\/api\/resumes(\?.*)?$/, 200, resumeListPage([baseResume]));
    await mockApiMethods(page, `**/api/resume/${variantResume.id}`, {
        DELETE: { status: 200, body: null }
    });

    await page.getByRole('button', { name: 'Delete' }).click();

    await expect(page).toHaveURL('/resume_editor/resumes');
});

test('base delete conflict surfaces via error dialog and stays retryable', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await openVariantEditPage(page, baseResume);
    await mockApiMethods(page, `**/api/resume/${baseResume.id}`, {
        DELETE: { status: 409, body: 'Cannot delete a resume that has variants' }
    });

    await page.getByRole('button', { name: 'Delete' }).click();

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Cannot delete a resume that has variants')).toBeVisible();
    await expect(page).toHaveURL('/resume_editor/resumes/r1/edit');

    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click();
    await expect(page.getByRole('button', { name: 'Delete' })).toBeEnabled();
});

test('variant delete failure surfaces via error dialog', async ({ page }) => {
    page.on('dialog', (dialog) => void dialog.accept());
    await openVariantEditPage(page);
    await mockApiMethods(page, `**/api/resume/${variantResume.id}`, {
        DELETE: { status: 409, body: 'Cannot delete this variant' }
    });

    await page.getByRole('button', { name: 'Delete' }).click();

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('Cannot delete this variant')).toBeVisible();
    await expect(page).toHaveURL('/resume_editor/resumes/r2/edit');
    await expect(page.getByRole('button', { name: 'Delete' })).toBeEnabled();
});

test('variant metadata validation limits block save', async ({ page }) => {
    await openVariantEditPage(page);

    await page.getByRole('textbox', { name: 'Company' }).evaluate((el: HTMLInputElement) => {
        el.value = 'x'.repeat(256);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.getByRole('textbox', { name: 'Label' }).evaluate((el: HTMLInputElement) => {
        el.value = 'y'.repeat(256);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    });

    let updateCalls = 0;
    await page.route(`**/api/resume/${variantResume.id}`, async (route) => {
        if (route.request().method() === 'PUT') updateCalls += 1;
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ body: variantResume })
        });
    });

    await page.getByRole('button', { name: 'Save', exact: true }).click();

    await expect(page.getByText('Company name must be 255 characters or less')).toBeVisible();
    expect(updateCalls).toBe(0);
});

test('edit page hides delete for non-owner', async ({ page }) => {
    const otherUser = { ...user, id: 2 };
    await setAuthToken(page);
    await mockApiResponse(page, '**/api/auth/me', 200, otherUser);
    await mockApiResponse(page, `**/api/resume/${baseResume.id}`, 200, baseResume);
    await mockEmptySections(page, baseResume.id);

    await page.goto(`/resume_editor/resumes/${baseResume.id}/edit`);

    await expect(page.getByText('Forbidden')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
});
