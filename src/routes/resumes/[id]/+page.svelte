<script lang="ts">
    import { goto } from '$app/navigation';
    import MarkdownFilePicker from '$lib/components/ui/MarkdownFilePicker.svelte';
    import { downloadBlob } from '$lib/download';
    import { byDisplayOrder } from '$lib/displayOrder';
    import { SvelteURLSearchParams } from 'svelte/reactivity';
    import { page } from '$app/state';
    import { resolve } from '$app/paths';
    import { listEducations, listEducationKeyPoints } from '$lib/api/education';
    import { listFrameworks } from '$lib/api/frameworks';
    import { listLanguages } from '$lib/api/languages';
    import {
        listPortfolioKeyPoints,
        listPortfolioProjects,
        listPortfolioTechnologies
    } from '$lib/api/portfolio';
    import {
        getResume,
        exportResumeMarkdown,
        exportResumePdf,
        importResumeMarkdownInto
    } from '$lib/api/resumes';
    import { readPdfCaps, writePdfCaps } from '$lib/pdfCaps';
    import { listSkills } from '$lib/api/skills';
    import { listWorkExperienceKeyPoints, listWorkExperiences } from '$lib/api/work-experience';
    import { ApiError } from '$lib/api/client';
    import type {
        Education,
        EducationKeyPoint,
        Framework,
        Language,
        PortfolioKeyPoint,
        PortfolioProject,
        PortfolioTechnology,
        Resume,
        Skill,
        WorkExperience,
        WorkExperienceKeyPoint
    } from '$lib/types';
    import { parsePartialDate, formatPartialDateLong, visibilityLabel } from '$lib/types';
    import { formatVariantTargetDate } from '$lib/variants';
    import { currentUser } from '$lib/session';
    import ResumeViewHeader from '$lib/components/ResumeViewHeader.svelte';
    import VariantTargetingCard from '$lib/components/VariantTargetingCard.svelte';
    import VariantsList from '$lib/components/VariantsList.svelte';
    import IconTabBar from '$lib/components/IconTabBar.svelte';
    import FieldRow from '$lib/components/FieldRow.svelte';
    import ExecutiveSummaryCard from '$lib/components/ExecutiveSummaryCard.svelte';
    import Button from '$lib/components/ui/Button.svelte';
    import ErrorDialog from '$lib/components/ui/ErrorDialog.svelte';
    import PdfExportCapsDialog from '$lib/components/ui/PdfExportCapsDialog.svelte';
    import PdfExportLoadingDialog from '$lib/components/ui/PdfExportLoadingDialog.svelte';
    import { onDestroy } from 'svelte';
    import Eye from '@lucide/svelte/icons/eye';
    import Mail from '@lucide/svelte/icons/mail';
    import Image from '@lucide/svelte/icons/image';
    import MapPin from '@lucide/svelte/icons/map-pin';
    import Link from '@lucide/svelte/icons/link';
    import Phone from '@lucide/svelte/icons/phone';
    import Video from '@lucide/svelte/icons/video';
    import User from '@lucide/svelte/icons/user';
    import GraduationCap from '@lucide/svelte/icons/graduation-cap';
    import Briefcase from '@lucide/svelte/icons/briefcase';
    import Folder from '@lucide/svelte/icons/folder';
    import Star from '@lucide/svelte/icons/star';
    import Globe from '@lucide/svelte/icons/globe';
    import Plus from '@lucide/svelte/icons/plus';
    import FileUp from '@lucide/svelte/icons/file-up';
    import History from '@lucide/svelte/icons/history';
    import RefreshCw from '@lucide/svelte/icons/refresh-cw';

    const tabs = [
        { id: 'basics', label: 'Basics' },
        { id: 'education', label: 'Education' },
        { id: 'work', label: 'Work' },
        { id: 'portfolio', label: 'Portfolio' },
        { id: 'skills', label: 'Skills' },
        { id: 'languages', label: 'Languages & Frameworks' }
    ] as const;

    const tabIcons = [
        { id: 'basics', label: 'Basics', Icon: User },
        { id: 'education', label: 'Education', Icon: GraduationCap },
        { id: 'work', label: 'Work', Icon: Briefcase },
        { id: 'portfolio', label: 'Portfolio', Icon: Folder },
        { id: 'skills', label: 'Skills', Icon: Star },
        { id: 'languages', label: 'Languages & Frameworks', Icon: Globe }
    ] as const;

    type TabId = (typeof tabs)[number]['id'];

    function parseTabId(value: string | null): TabId {
        const v = value ?? '';
        const found = tabs.find((t) => t.id === v);
        return found ? found.id : 'basics';
    }

    let loading = $state(true);
    let sectionLoading = $state(false);
    let error = $state<string | null>(null);
    let notFound = $state(false);
    let sectionError = $state<string | null>(null);
    let resume = $state<Resume | null>(null);
    let baseResumeName = $state<string | null>(null);
    const activeTab = $derived(parseTabId(page.url.searchParams.get('tab')));
    const resumeId = $derived(page.params.id ?? '');

    let educations = $state<Education[]>([]);
    let educationKeyPoints = $state<Record<number, EducationKeyPoint[]>>({});
    let workExperiences = $state<WorkExperience[]>([]);
    let workExperienceKeyPoints = $state<Record<number, WorkExperienceKeyPoint[]>>({});
    let portfolioProjects = $state<PortfolioProject[]>([]);
    let portfolioKeyPoints = $state<Record<number, PortfolioKeyPoint[]>>({});
    let portfolioTechnologies = $state<Record<number, PortfolioTechnology[]>>({});
    let skills = $state<Skill[]>([]);
    let languages = $state<Language[]>([]);
    let frameworks = $state<Record<number, Framework[]>>({});

    let exportErrorOpen = $state(false);
    let exportErrorTitle = $state('Export failed');
    let exportErrorMessage = $state('');
    let pdfCapsOpen = $state(false);
    let pdfLoading = $state(false);
    let pdfInitialCaps = $state<{ printProjects?: number; printExperiences?: number }>({});
    let pdfMounted = true;
    onDestroy(() => {
        pdfMounted = false;
    });

    let openImport: (() => void) | undefined = $state();
    let importBusy = $state(false);
    let importErrorOpen = $state(false);
    let importErrorTitle = $state('Import failed');
    let importErrorMessage = $state('');

    function onTabListKeydown(e: KeyboardEvent) {
        const tablist = e.currentTarget as HTMLElement | null;
        if (!tablist) return;

        const buttons = Array.from(
            tablist.querySelectorAll<HTMLButtonElement>('button[role="tab"]')
        );
        if (buttons.length === 0) return;

        const focusedIndex = buttons.findIndex((b) => b === document.activeElement);
        const activeIndex = Math.max(
            0,
            tabs.findIndex((t) => t.id === activeTab)
        );
        const idx = focusedIndex >= 0 ? focusedIndex : activeIndex;

        function focusAt(nextIndex: number) {
            const count = buttons.length;
            const next = ((nextIndex % count) + count) % count;
            buttons[next]?.focus();
        }

        switch (e.key) {
            case 'ArrowLeft':
                e.preventDefault();
                focusAt(idx - 1);
                break;
            case 'ArrowRight':
                e.preventDefault();
                focusAt(idx + 1);
                break;
            case 'Home':
                e.preventDefault();
                focusAt(0);
                break;
            case 'End':
                e.preventDefault();
                focusAt(buttons.length - 1);
                break;
            case 'Enter':
            case ' ': {
                e.preventDefault();
                const el = document.activeElement as HTMLButtonElement | null;
                const raw = el?.dataset.tab ?? null;
                selectTab(parseTabId(raw));
                break;
            }
        }
    }

    function selectTab(id: string) {
        const params = new SvelteURLSearchParams(page.url.searchParams);
        params.set('tab', id);
        void goto(resolve(`/resumes/${page.params.id}?${params.toString()}`), {
            replaceState: false,
            noScroll: true,
            keepFocus: true
        });
    }

    async function loadSections(id: string) {
        const [educationItems, workItems, portfolioItems, skillItems, languageItems] =
            await Promise.all([
                listEducations(id),
                listWorkExperiences(id),
                listPortfolioProjects(id),
                listSkills(id),
                listLanguages(id)
            ]);

        educations = [...educationItems].sort(byDisplayOrder);
        workExperiences = [...workItems].sort(byDisplayOrder);
        portfolioProjects = [...portfolioItems].sort(byDisplayOrder);
        skills = [...skillItems].sort(byDisplayOrder);
        languages = [...languageItems].sort(byDisplayOrder);

        educationKeyPoints = Object.fromEntries(
            await Promise.all(
                educations.map(async (education) => [
                    education.id,
                    (await listEducationKeyPoints(id, education.id)).sort(byDisplayOrder)
                ])
            )
        );

        workExperienceKeyPoints = Object.fromEntries(
            await Promise.all(
                workExperiences.map(async (workExperience) => [
                    workExperience.id,
                    (await listWorkExperienceKeyPoints(id, workExperience.id)).sort(byDisplayOrder)
                ])
            )
        );

        portfolioKeyPoints = Object.fromEntries(
            await Promise.all(
                portfolioProjects.map(async (project) => [
                    project.id,
                    (await listPortfolioKeyPoints(id, project.id)).sort(byDisplayOrder)
                ])
            )
        );

        portfolioTechnologies = Object.fromEntries(
            await Promise.all(
                portfolioProjects.map(async (project) => [
                    project.id,
                    (await listPortfolioTechnologies(id, project.id)).sort(byDisplayOrder)
                ])
            )
        );

        frameworks = Object.fromEntries(
            await Promise.all(
                languages.map(async (language) => [
                    language.id,
                    (await listFrameworks(id, language.id)).sort(byDisplayOrder)
                ])
            )
        );
    }

    async function load(id: string) {
        loading = true;
        error = null;
        notFound = false;
        sectionError = null;
        const stale = () => page.params.id !== id;
        try {
            const next = await getResume(id);
            if (stale()) return;
            resume = next;
            baseResumeName = null;
            if (next.is_variant && next.base_resume_id !== null) {
                try {
                    baseResumeName = (await getResume(next.base_resume_id)).name;
                } catch {
                    baseResumeName = null;
                }
            }
            try {
                await loadSections(id);
            } catch (e) {
                if (!stale()) sectionError = (e as ApiError).message;
            }
        } catch (e) {
            if (!stale()) {
                if (e instanceof ApiError && e.status === 404) {
                    notFound = true;
                } else {
                    error = (e as ApiError).message;
                }
            }
        } finally {
            if (!stale()) loading = false;
        }
    }

    async function retryLoadSections() {
        if (!resume) return;
        sectionLoading = true;
        sectionError = null;
        try {
            await loadSections(resume.id);
        } catch (e) {
            const err = e as ApiError;
            sectionError = err.message;
        } finally {
            sectionLoading = false;
        }
    }

    function formatDateRange(start: string, end: string | null): string {
        const startDisplay = formatPartialDateLong(parsePartialDate(start));
        const endDisplay =
            end && end.trim().length > 0 ? formatPartialDateLong(parsePartialDate(end)) : 'Present';
        return `${startDisplay} - ${endDisplay}`;
    }

    async function handleExport() {
        if (!resume) return;
        exportErrorOpen = false;
        try {
            const blob = await exportResumeMarkdown(resume.id);
            downloadBlob(blob, `${resume.name}.md`);
        } catch (e) {
            const err = e as ApiError;
            exportErrorTitle = 'Export failed';
            exportErrorMessage = err.message;
            exportErrorOpen = true;
        }
    }

    function closeExportError() {
        exportErrorOpen = false;
    }

    function handleExportPdfClick() {
        if (!resume) return;
        pdfInitialCaps = readPdfCaps(resume.id);
        exportErrorOpen = false;
        pdfCapsOpen = true;
    }

    async function handlePdfExport(caps: { printProjects?: number; printExperiences?: number }) {
        if (!resume) return;
        const id = resume.id;
        const name = resume.name;
        pdfCapsOpen = false;
        pdfLoading = true;
        try {
            const pending = exportResumePdf(id, caps);
            writePdfCaps(id, caps);
            const blob = await pending;
            pdfLoading = false;
            if (!pdfMounted || page.params.id !== id) return;
            downloadBlob(blob, `${name}.pdf`);
        } catch (e) {
            pdfLoading = false;
            if (!pdfMounted || page.params.id !== id) return;
            const err = e as ApiError;
            exportErrorTitle = 'Export failed';
            exportErrorMessage = err.message;
            exportErrorOpen = true;
        }
    }

    function closePdfCaps() {
        pdfCapsOpen = false;
    }

    async function handleImportFile(file: File) {
        if (!resume) return;
        const confirmed = confirm(
            `Replace the contents of "${resume.name}" with "${file.name}"? This cannot be undone.`
        );
        if (!confirmed) return;

        importBusy = true;
        try {
            const text = await file.text();
            await importResumeMarkdownInto(resume.id, text);
            await load(resume.id);
        } catch (e) {
            importErrorTitle = 'Import failed';
            importErrorMessage = e instanceof Error ? e.message : 'Import failed';
            importErrorOpen = true;
        } finally {
            importBusy = false;
        }
    }

    function closeImportError() {
        importErrorOpen = false;
    }

    $effect(() => {
        void load(resumeId);
    });
</script>

<svelte:head>
    <title>{resume?.name} - Resume Editor</title>
</svelte:head>

{#if loading}
    <p class="stateText">Loading…</p>
{:else if notFound}
    <p class="stateText">Resume not found or is private</p>
{:else if error}
    <p class="stateText error">{error}</p>
    <Button variant="secondary" onclick={() => load(page.params.id ?? '')} disabled={loading}>
        {#snippet icon()}<RefreshCw size={16} />{/snippet}
        Retry
    </Button>
{:else if resume}
    {#snippet headerActions()}
        {#if resume?.is_variant}
            <Button variant="secondary" onclick={() => openImport?.()} disabled={importBusy}>
                {#snippet icon()}<FileUp size={16} />{/snippet}
                Import Markdown
            </Button>
        {:else}
            <Button variant="secondary" href={resolve(`/resumes/${resume?.id}/variants/new`)}>
                {#snippet icon()}<Plus size={16} />{/snippet}
                New variant
            </Button>
        {/if}
        <Button variant="secondary" href={resolve(`/resumes/${resume?.id}/revisions`)}>
            {#snippet icon()}<History size={16} />{/snippet}
            History
        </Button>
    {/snippet}
    <ResumeViewHeader
        {resume}
        canEdit={$currentUser !== null && resume.created_by === $currentUser.id}
        onExport={handleExport}
        onExportPdf={handleExportPdfClick}
        extraActions={$currentUser !== null && resume.created_by === $currentUser.id
            ? headerActions
            : undefined}
    />

    {#if resume.is_variant && resume.base_resume_id !== null}
        <div class="variantStrip">
            <span class="variantBadge">variant</span>
            {#if resume.company_name}
                <span class="badge">{resume.company_name}</span>
            {/if}
            {#if resume.role_title}
                <span class="badge">{resume.role_title}</span>
            {/if}
            {#if resume.target_date}
                <span class="badge">{formatVariantTargetDate(resume.target_date)}</span>
            {/if}
            {#if resume.variant_label}
                <span class="badge">{resume.variant_label}</span>
            {/if}
            <a class="baseLink" href={resolve(`/resumes/${resume.base_resume_id}`)}>
                Variant of {baseResumeName ?? `resume #${resume.base_resume_id}`}
            </a>
        </div>
    {/if}

    <IconTabBar tabs={tabIcons} {activeTab} onselect={selectTab} onkeydown={onTabListKeydown} />

    <ErrorDialog
        open={exportErrorOpen}
        title={exportErrorTitle}
        message={exportErrorMessage}
        onclose={closeExportError}
    />

    <PdfExportCapsDialog
        open={pdfCapsOpen}
        initialProjects={pdfInitialCaps.printProjects}
        initialExperiences={pdfInitialCaps.printExperiences}
        onexport={handlePdfExport}
        onclose={closePdfCaps}
    />

    <PdfExportLoadingDialog open={pdfLoading} />

    <ErrorDialog
        open={importErrorOpen}
        title={importErrorTitle}
        message={importErrorMessage}
        onclose={closeImportError}
    />

    <MarkdownFilePicker bind:open={openImport} onpick={handleImportFile} />

    {#if sectionError}
        <p class="sectionError">{sectionError}</p>
        {#if sectionLoading}
            <p class="stateText">Loading sections…</p>
        {:else}
            <Button variant="secondary" onclick={retryLoadSections}>
                {#snippet icon()}<RefreshCw size={16} />{/snippet}
                Retry
            </Button>
        {/if}
    {/if}

    <div
        class="panel"
        hidden={activeTab !== 'basics'}
        role="tabpanel"
        id="panel-basics"
        aria-labelledby="tab-basics"
        tabindex="0"
    >
        {#if resume.is_variant && resume.base_resume_id !== null}
            <VariantTargetingCard {resume} />
        {/if}
        {#if !resume.is_variant && $currentUser !== null && resume.created_by === $currentUser.id}
            <VariantsList resumeId={resume.id} />
        {/if}
        <ExecutiveSummaryCard summary={resume.executive_summary} />

        <div class="card">
            <FieldRow Icon={Eye} label="Visibility" value={visibilityLabel(resume.visibility)} />
            <FieldRow Icon={Mail} label="Email" value={resume.email} />
            <FieldRow
                Icon={Image}
                label="Profile Image URL"
                value={resume.profile_image_url ?? '-'}
                href={resume.profile_image_url ?? undefined}
                copyable={!!resume.profile_image_url}
            />
            <FieldRow Icon={MapPin} label="Location" value={resume.location ?? '-'} />
            <FieldRow
                Icon={Link}
                label="GitHub"
                value={resume.github_url ?? '-'}
                href={resume.github_url ?? undefined}
                copyable={!!resume.github_url}
            />
            <FieldRow
                Icon={Video}
                label="Video"
                value={resume.video ?? '-'}
                href={resume.video ?? undefined}
                copyable={!!resume.video}
            />
            <FieldRow Icon={Phone} label="Mobile" value={resume.mobile_number ?? '-'} />
        </div>
    </div>

    <div
        class="panel"
        hidden={activeTab !== 'education'}
        role="tabpanel"
        id="panel-education"
        aria-labelledby="tab-education"
        tabindex="0"
    >
        {#if educations.length === 0}
            <div class="card empty">No education entries yet.</div>
        {:else}
            <div class="stack">
                {#each educations as education (education.id)}
                    <div class="card sectionCard">
                        <div class="sectionHead">
                            <div>
                                <h2>{education.education_stage}</h2>
                                <p class="meta">{education.institution_name}</p>
                            </div>
                            <p class="date">
                                {formatDateRange(education.start_date, education.end_date)}
                            </p>
                        </div>
                        {#if education.degree}
                            <p class="bodyText">{education.degree}</p>
                        {/if}
                        {#if education.description}
                            <p class="bodyText muted">{education.description}</p>
                        {/if}
                        {#if (educationKeyPoints[education.id] ?? []).length > 0}
                            <ul class="bulletList">
                                {#each educationKeyPoints[education.id] ?? [] as keyPoint (keyPoint.id)}
                                    <li>{keyPoint.key_point}</li>
                                {/each}
                            </ul>
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}
    </div>

    <div
        class="panel"
        hidden={activeTab !== 'work'}
        role="tabpanel"
        id="panel-work"
        aria-labelledby="tab-work"
        tabindex="0"
    >
        {#if workExperiences.length === 0}
            <div class="card empty">No work experience entries yet.</div>
        {:else}
            <div class="stack">
                {#each workExperiences as workExperience (workExperience.id)}
                    <div class="card sectionCard">
                        <div class="sectionHead">
                            <div>
                                <h2>{workExperience.job_title}</h2>
                                <p class="meta">{workExperience.company_name ?? '-'}</p>
                            </div>
                            <p class="date">
                                {formatDateRange(
                                    workExperience.start_date,
                                    workExperience.end_date
                                )}
                            </p>
                        </div>
                        {#if workExperience.description}
                            <p class="bodyText muted">{workExperience.description}</p>
                        {/if}
                        {#if (workExperienceKeyPoints[workExperience.id] ?? []).length > 0}
                            <ul class="bulletList">
                                {#each workExperienceKeyPoints[workExperience.id] ?? [] as keyPoint (keyPoint.id)}
                                    <li>{keyPoint.key_point}</li>
                                {/each}
                            </ul>
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}
    </div>

    <div
        class="panel"
        hidden={activeTab !== 'portfolio'}
        role="tabpanel"
        id="panel-portfolio"
        aria-labelledby="tab-portfolio"
        tabindex="0"
    >
        {#if portfolioProjects.length === 0}
            <div class="card empty">No portfolio projects yet.</div>
        {:else}
            <div class="stack">
                {#each portfolioProjects as project (project.id)}
                    <div class="card sectionCard">
                        <div class="sectionHead">
                            <div>
                                <h2>{project.project_name}</h2>
                                {#if project.description}
                                    <p class="bodyText muted">{project.description}</p>
                                {/if}
                            </div>
                            <div class="linkGroup">
                                {#if project.project_link}
                                    <a
                                        class="link"
                                        href={project.project_link}
                                        target="_blank"
                                        rel="external"
                                    >
                                        Preview
                                    </a>
                                {/if}
                                {#if project.source_code_link}
                                    <a
                                        class="link"
                                        href={project.source_code_link}
                                        target="_blank"
                                        rel="external"
                                    >
                                        Source
                                    </a>
                                {/if}
                            </div>
                        </div>
                        {#if project.image_url}
                            <img
                                class="projectImage"
                                src={project.image_url}
                                alt={`Preview of ${project.project_name}`}
                            />
                        {/if}
                        <FieldRow
                            Icon={Video}
                            label="Video URL"
                            value={project.video_url ?? '-'}
                            href={project.video_url ?? undefined}
                            copyable={!!project.video_url}
                        />
                        {#if (portfolioTechnologies[project.id] ?? []).length > 0}
                            <div class="chips">
                                {#each portfolioTechnologies[project.id] ?? [] as technology (technology.id)}
                                    <span class="chip">{technology.technology_name}</span>
                                {/each}
                            </div>
                        {/if}
                        {#if (portfolioKeyPoints[project.id] ?? []).length > 0}
                            <ul class="bulletList">
                                {#each portfolioKeyPoints[project.id] ?? [] as keyPoint (keyPoint.id)}
                                    <li>{keyPoint.key_point}</li>
                                {/each}
                            </ul>
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}
    </div>

    <div
        class="panel"
        hidden={activeTab !== 'skills'}
        role="tabpanel"
        id="panel-skills"
        aria-labelledby="tab-skills"
        tabindex="0"
    >
        {#if skills.length === 0}
            <div class="card empty">No skills added yet.</div>
        {:else}
            <div class="card">
                <div class="skillStack">
                    {#each skills as skill (skill.id)}
                        <div class="skillRow">
                            <div>
                                <p class="skillName">{skill.skill_name}</p>
                                <p class="skillMeta">{skill.confidence_percentage}% confidence</p>
                            </div>
                            <div class="skillTrack" aria-hidden="true">
                                <div
                                    class="skillBar"
                                    style={`width: ${skill.confidence_percentage}%`}
                                ></div>
                            </div>
                        </div>
                    {/each}
                </div>
            </div>
        {/if}
    </div>

    <div
        class="panel"
        hidden={activeTab !== 'languages'}
        role="tabpanel"
        id="panel-languages"
        aria-labelledby="tab-languages"
        tabindex="0"
    >
        {#if languages.length === 0}
            <div class="card empty">No languages or frameworks added yet.</div>
        {:else}
            <div class="stack">
                {#each languages as language (language.id)}
                    <div class="card sectionCard">
                        <div class="sectionHead languageHead">
                            <h2>{language.language_name}</h2>
                            <p class="date">
                                {(frameworks[language.id] ?? []).length}
                                {(frameworks[language.id] ?? []).length === 1
                                    ? 'framework'
                                    : 'frameworks'}
                            </p>
                        </div>
                        {#if (frameworks[language.id] ?? []).length > 0}
                            <div class="chips">
                                {#each frameworks[language.id] ?? [] as framework (framework.id)}
                                    <span class="chip">{framework.framework_name}</span>
                                {/each}
                            </div>
                        {:else}
                            <p class="bodyText muted">No frameworks listed.</p>
                        {/if}
                    </div>
                {/each}
            </div>
        {/if}
    </div>
{/if}

<style>
    .stateText {
        margin: var(--space-6) 0;
        color: var(--color-muted);
    }

    .error {
        color: var(--color-danger);
    }

    .sectionError {
        color: var(--color-danger);
        margin: 0 0 var(--space-4);
    }

    .panel {
        margin-top: var(--space-2);
    }

    .card {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-card);
        overflow: hidden;
    }

    .empty {
        padding: var(--space-5);
        color: var(--color-muted);
        font-size: 14px;
    }

    .stack {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
    }

    .sectionCard {
        padding: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-3);
    }

    .sectionHead {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: var(--space-2);
        align-items: flex-start;
    }

    .languageHead {
        flex-direction: row;
        align-items: center;
    }

    .sectionHead h2 {
        margin: 0;
        font-size: 18px;
        font-weight: 700;
        color: var(--color-text);
    }

    .date {
        margin: 0;
        color: var(--color-muted);
        font-size: 13px;
        white-space: nowrap;
    }

    .meta {
        margin: 0;
        color: var(--color-muted);
        font-size: 13px;
    }

    .bodyText {
        margin: 0;
        color: var(--color-text);
        font-size: 14px;
        line-height: 1.6;
    }

    .bodyText.muted {
        color: var(--color-muted);
    }

    .bulletList {
        margin: 0;
        padding-left: var(--space-4-5);
        color: var(--color-text);
        display: flex;
        flex-direction: column;
        gap: var(--space-2);
        font-size: 14px;
    }

    .chips {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
    }

    .chip {
        padding: var(--space-1-5) var(--space-2-5);
        border-radius: var(--radius-pill);
        background: var(--color-primary-light);
        color: var(--color-primary);
        font-size: 13px;
        font-weight: 500;
    }

    .link {
        color: var(--color-primary);
        text-decoration: none;
        word-break: break-word;
        font-size: 14px;
        font-weight: 500;
    }

    .link:hover {
        text-decoration: underline;
    }

    .link:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
    }

    .linkGroup {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-3);
        justify-content: flex-end;
    }

    .projectImage {
        width: 100%;
        max-height: 260px;
        object-fit: cover;
        border-radius: var(--radius-sm);
        border: 1px solid var(--color-border);
    }

    .skillStack {
        padding: var(--space-5);
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
    }

    .skillRow {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(120px, 240px);
        gap: var(--space-4);
        align-items: center;
    }

    .skillName {
        margin: 0;
        font-weight: 600;
        color: var(--color-text);
        font-size: 14px;
    }

    .skillMeta {
        margin: var(--space-1) 0 0;
        color: var(--color-muted);
        font-size: 13px;
    }

    .skillTrack {
        height: var(--space-2-5);
        border-radius: var(--radius-pill);
        background: var(--color-border);
        overflow: hidden;
    }

    .skillBar {
        height: 100%;
        border-radius: inherit;
        background: linear-gradient(90deg, var(--color-primary), var(--color-primary-dark));
    }

    .variantStrip {
        align-items: center;
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2-5);
        margin-bottom: var(--space-4);
    }

    .variantBadge {
        background: var(--color-primary-light);
        border-radius: var(--radius-pill);
        color: var(--color-primary-dark);
        font-size: 12px;
        line-height: 1;
        padding: var(--space-1) var(--space-2);
    }

    .variantStrip .badge {
        background: var(--color-primary-light);
        border-radius: var(--radius-pill);
        color: var(--color-primary-dark);
        font-size: 12px;
        line-height: 1;
        padding: var(--space-1) var(--space-2);
        white-space: nowrap;
    }

    .variantStrip .baseLink {
        color: var(--color-primary);
        font-size: 14px;
        text-decoration: none;
    }

    .variantStrip .baseLink:hover {
        text-decoration: underline;
    }

    .variantStrip .baseLink:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
    }

    @media (max-width: 640px) {
        .sectionHead,
        .skillRow {
            grid-template-columns: 1fr;
            display: flex;
            flex-direction: column;
        }

        .languageHead {
            flex-direction: row;
        }

        .linkGroup {
            justify-content: flex-start;
        }
    }
</style>
