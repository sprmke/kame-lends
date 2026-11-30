<script lang="ts">
	import { QUICK_TOOLS, type QuickTool } from '$lib/assistant/quick-tools';
	import { X } from 'lucide-svelte';
	import { fade, fly } from 'svelte/transition';
	import { quintOut } from 'svelte/easing';
	import { onMount } from 'svelte';

	interface Props {
		onPick: (tool: QuickTool) => void;
		onClose: () => void;
	}

	let { onPick, onClose }: Props = $props();
	let reduceMotion = $state(false);

	onMount(() => {
		const media = window.matchMedia('(prefers-reduced-motion: reduce)');
		const sync = () => (reduceMotion = media.matches);
		sync();
		media.addEventListener('change', sync);
		return () => media.removeEventListener('change', sync);
	});

	const groups = $derived.by(() => {
		const map = new Map<string, QuickTool[]>();
		for (const tool of QUICK_TOOLS) {
			const list = map.get(tool.group) ?? [];
			list.push(tool);
			map.set(tool.group, list);
		}
		return [...map.entries()];
	});

	const motionMs = $derived(reduceMotion ? 0 : 180);
</script>

<div
	data-testid="quick-tools-gallery"
	class="absolute inset-x-2 bottom-full z-20 mb-2 max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain rounded-2xl border border-border/70 bg-popover p-3.5 shadow-[var(--shadow-elevated-lg)] sm:inset-x-3"
	transition:fly={{ y: 10, duration: motionMs, easing: quintOut }}
>
	<div class="mb-3 flex items-center justify-between gap-2">
		<p class="text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
			Quick tools
		</p>
		<button
			type="button"
			class="native-press inline-flex size-9 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
			onclick={onClose}
			aria-label="Close quick tools"
		>
			<X class="size-4" />
		</button>
	</div>
	<div class="space-y-3" transition:fade={{ duration: motionMs }}>
		{#each groups as [group, tools]}
			<div>
				<p class="section-label mb-2">{group}</p>
				<div class="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
					{#each tools as tool (tool.id)}
						<button
							type="button"
							data-quick-tool={tool.id}
							class="native-press min-h-12 rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-sm font-medium leading-snug transition-colors hover:border-primary/50 hover:bg-primary-soft"
							onclick={() => onPick(tool)}
						>
							{tool.label}
							{#if tool.requires}
								<span class="mt-0.5 block text-xs font-normal text-muted-foreground"
									>needs a {tool.requires}</span
								>
							{/if}
						</button>
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>
