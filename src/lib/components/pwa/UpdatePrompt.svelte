<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { isStandaloneDisplay } from '$lib/pwa/capabilities';
	import { applyServiceWorkerUpdate } from '$lib/pwa/register';

	interface Props {
		updateReady: boolean;
	}

	let { updateReady }: Props = $props();
</script>

{#if updateReady && isStandaloneDisplay()}
	<div
		class="fixed inset-x-4 z-[45] rounded-[1.5rem] border border-black/[0.04] bg-card p-4 shadow-[var(--shadow-elevated-lg)] dark:border-white/[0.08] bottom-[calc(5.5rem+var(--safe-area-bottom))] lg:inset-x-auto lg:right-4 lg:bottom-4 lg:max-w-sm"
		role="dialog"
		aria-label="Update available"
	>
		<p class="text-sm font-semibold">Update ready</p>
		<p class="mt-1 text-sm text-muted-foreground">Reload to use the latest version.</p>
		<Button type="button" class="mt-3 w-full" onclick={() => void applyServiceWorkerUpdate()}>
			Reload
		</Button>
	</div>
{/if}
