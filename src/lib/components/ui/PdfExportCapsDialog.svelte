<script lang="ts">
    import Button from './Button.svelte';
    import TextInput from './TextInput.svelte';
    import X from '@lucide/svelte/icons/x';
    import FileDown from '@lucide/svelte/icons/file-down';
    import { parseCapInput } from '$lib/pdfCaps';

    let {
        open,
        initialProjects,
        initialExperiences,
        onexport,
        onclose
    }: {
        open: boolean;
        initialProjects?: number;
        initialExperiences?: number;
        onexport?: (caps: { printProjects?: number; printExperiences?: number }) => void;
        onclose?: () => void;
    } = $props();

    let projectsInput = $state('');
    let experiencesInput = $state('');
    let projectsError = $state<string | null>(null);
    let experiencesError = $state<string | null>(null);
    let seededFor = $state<string | null>(null);

    // Re-seed the inputs from the remembered values each time the dialog
    // opens; a given resume's prefill must not leak into the next one.
    $effect(() => {
        if (open && seededFor !== `${initialProjects ?? ''}/${initialExperiences ?? ''}`) {
            projectsInput = initialProjects !== undefined ? String(initialProjects) : '';
            experiencesInput = initialExperiences !== undefined ? String(initialExperiences) : '';
            projectsError = null;
            experiencesError = null;
            seededFor = `${initialProjects ?? ''}/${initialExperiences ?? ''}`;
        }
        if (!open) {
            seededFor = null;
        }
    });

    function handleBackdropClick(e: MouseEvent) {
        if (e.target === e.currentTarget) {
            onclose?.();
        }
    }

    function handleKeydown(e: KeyboardEvent) {
        // Escape must close regardless of where focus sits: focus stays on
        // the trigger outside the dialog after open, so a keydown handler on
        // the non-focusable overlay never fires. Window-level listener it is.
        if (!open) return;
        if (e.key === 'Escape') {
            onclose?.();
        }
    }

    function handleExport() {
        const projects = parseCapInput(projectsInput);
        const experiences = parseCapInput(experiencesInput);
        projectsError =
            projects.kind === 'invalid' ? 'Enter a positive whole number, or leave empty' : null;
        experiencesError =
            experiences.kind === 'invalid' ? 'Enter a positive whole number, or leave empty' : null;
        if (projects.kind === 'invalid' || experiences.kind === 'invalid') {
            return;
        }
        const caps: { printProjects?: number; printExperiences?: number } = {};
        if (projects.kind === 'ok') {
            caps.printProjects = projects.value;
        }
        if (experiences.kind === 'ok') {
            caps.printExperiences = experiences.value;
        }
        onexport?.(caps);
    }
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- svelte-ignore a11y_click_events_have_key_events -->
    <div class="overlay" onclick={handleBackdropClick}>
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="pdf-caps-dialog-title">
            <div class="dialog-header">
                <h2 id="pdf-caps-dialog-title">
                    <span class="icon"><FileDown size={20} /></span>
                    Export PDF
                </h2>
                <button class="close-button" onclick={onclose} aria-label="Close">
                    <X size={20} />
                </button>
            </div>

            <div class="dialog-content">
                <p class="hint">
                    Limit how many entries the PDF includes. Leave empty to use the defaults.
                </p>
                <div class="field">
                    <TextInput
                        bind:value={projectsInput}
                        type="text"
                        inputmode="numeric"
                        label="Portfolio projects"
                        labelVariant="above"
                        placeholder="default 6"
                    />
                    {#if projectsError}
                        <p class="fieldError">{projectsError}</p>
                    {/if}
                </div>
                <div class="field">
                    <TextInput
                        bind:value={experiencesInput}
                        type="text"
                        inputmode="numeric"
                        label="Work experiences"
                        labelVariant="above"
                        placeholder="default 2"
                    />
                    {#if experiencesError}
                        <p class="fieldError">{experiencesError}</p>
                    {/if}
                </div>
            </div>

            <div class="dialog-footer">
                <Button variant="secondary" onclick={onclose}>Cancel</Button>
                <Button variant="primary" onclick={handleExport}>Export</Button>
            </div>
        </div>
    </div>
{/if}

<style>
    .overlay {
        position: fixed;
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        background: var(--color-overlay);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 1000;
        padding: var(--space-4);
    }

    .dialog {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-card);
        max-width: 500px;
        width: 100%;
        max-height: 80vh;
        display: flex;
        flex-direction: column;
    }

    .dialog-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: var(--space-4);
        border-bottom: 1px solid var(--color-border);
    }

    .dialog-header h2 {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        margin: 0;
        font-size: 18px;
        font-weight: 600;
        color: var(--color-text);
    }

    .icon {
        flex-shrink: 0;
    }

    .close-button {
        background: none;
        border: none;
        color: var(--color-muted);
        cursor: pointer;
        padding: var(--space-1);
        border-radius: var(--radius-sm);
        display: flex;
        align-items: center;
        justify-content: center;
    }

    .close-button:hover {
        background: var(--color-background);
        color: var(--color-text);
    }

    .close-button:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
    }

    .dialog-content {
        padding: var(--space-4);
        overflow-y: auto;
        flex: 1;
    }

    .hint {
        margin: 0 0 var(--space-3) 0;
        color: var(--color-muted);
        font-size: 14px;
    }

    .field {
        margin-bottom: var(--space-3);
    }

    .fieldError {
        margin: var(--space-1) 0 0 0;
        color: var(--color-danger);
        font-size: 13px;
    }

    .dialog-footer {
        display: flex;
        justify-content: flex-end;
        gap: var(--space-2);
        padding: var(--space-4);
        border-top: 1px solid var(--color-border);
    }
</style>
