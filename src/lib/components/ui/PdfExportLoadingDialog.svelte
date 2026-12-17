<script lang="ts">
    import LoaderCircle from '@lucide/svelte/icons/loader-circle';

    let { open }: { open: boolean } = $props();
</script>

{#if open}
    <!-- Blocking wait dialog: no close button, no backdrop dismiss, no Escape
         dismiss — it closes only when the export request resolves. -->
    <div class="overlay">
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="pdf-loading-title">
            <div class="dialog-content">
                <span class="spinner"><LoaderCircle size={28} /></span>
                <h2 id="pdf-loading-title">Rendering PDF…</h2>
                <p class="message">
                    The server renders one PDF at a time, so this can take a few minutes when other
                    exports are ahead of yours. The download starts automatically when the file is
                    ready.
                </p>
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
        z-index: 1001;
        padding: var(--space-4);
    }

    .dialog {
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-card);
        max-width: 420px;
        width: 100%;
    }

    .dialog-content {
        padding: var(--space-5);
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        gap: var(--space-3);
    }

    .spinner {
        color: var(--color-primary);
        display: flex;
        animation: spin 1s linear infinite;
    }

    @keyframes spin {
        from {
            transform: rotate(0deg);
        }
        to {
            transform: rotate(360deg);
        }
    }

    h2 {
        margin: 0;
        font-size: 18px;
        font-weight: 600;
        color: var(--color-text);
    }

    .message {
        margin: 0;
        color: var(--color-muted);
        font-size: 14px;
    }
</style>
