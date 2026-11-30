<script lang="ts">
	import { ArrowLeft } from 'lucide-svelte';
	import { formatText } from '$lib/format';
	import { cn } from '$lib/utils';
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		description?: string;
		backLabel?: string;
		onBack?: () => void;
		backHref?: string;
		titleAddon?: Snippet;
		descriptionContent?: Snippet;
		actions?: Snippet;
		class?: string;
		/** When false, hides the back control even if `backHref` or `onBack` is set. */
		showBack?: boolean;
	}

	let {
		title,
		description,
		backLabel = 'Back',
		onBack,
		backHref,
		titleAddon,
		descriptionContent,
		actions,
		class: className = '',
		showBack = true
	}: Props = $props();

	const backClass =
		'native-press surface-control inline-flex size-11 shrink-0 items-center justify-center rounded-2xl text-foreground transition-colors hover:bg-accent';

	const eyebrow = $derived(backLabel.replace(/^Back( to)?\s*/i, '').trim());
</script>

<header class={cn('space-y-3', className)}>
	<div class="flex min-w-0 items-start gap-3">
		{#if showBack && backHref}
			<a
				href={backHref}
				data-sveltekit-preload-data="tap"
				class={backClass}
				aria-label={backLabel}
				title={backLabel}
			>
				<ArrowLeft class="size-5 shrink-0" strokeWidth={2.25} />
			</a>
		{:else if showBack && onBack}
			<button type="button" class={backClass} aria-label={backLabel} title={backLabel} onclick={onBack}>
				<ArrowLeft class="size-5 shrink-0" strokeWidth={2.25} />
			</button>
		{/if}

		<div class={cn('min-w-0 flex-1 space-y-1', showBack && (backHref || onBack) && 'pt-0.5')}>
			{#if showBack && (backHref || onBack) && eyebrow}
				<p class="page-eyebrow">{eyebrow}</p>
			{/if}
			<div class="flex min-w-0 flex-wrap items-center gap-2">
				<h1
					class="min-w-0 text-[1.375rem] leading-tight font-extrabold tracking-tight line-clamp-2 lg:text-[1.625rem]"
				>
					{formatText(title)}
				</h1>
				{#if titleAddon}
					{@render titleAddon()}
				{/if}
			</div>
			{#if descriptionContent}
				<div class="text-sm leading-relaxed text-muted-foreground">
					{@render descriptionContent()}
				</div>
			{:else if description}
				<p class="text-sm leading-relaxed text-muted-foreground">{formatText(description)}</p>
			{/if}
		</div>
	</div>

	{#if actions}
		<div class="pt-1">
			{@render actions()}
		</div>
	{/if}
</header>
