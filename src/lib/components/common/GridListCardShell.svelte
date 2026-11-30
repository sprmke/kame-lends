<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Card from '$lib/components/ui/card';
	import ResponsiveOverflowMenu from '$lib/components/common/ResponsiveOverflowMenu.svelte';
	import { Button } from '$lib/components/ui/button';
	import { MoreVertical } from 'lucide-svelte';
	import { cn } from '$lib/utils';
	import type { RowActionItem } from '$lib/components/common/action-buttons';
	import { shouldIgnoreGridCardTap } from '$lib/components/common/grid-list-card-mobile';

	interface Props {
		viewHref: string;
		actionItems?: RowActionItem[];
		onQuickView?: () => void;
		class?: string;
		headerClass?: string;
		contentClass?: string;
		/** Extra selectors for tap-ignore (e.g. loan bulk select). */
		ignoreSelectors?: string[];
		/** Accessible name for the card open control. */
		openLabel?: string;
		header: Snippet;
		children: Snippet;
	}

	let {
		viewHref,
		actionItems = [],
		onQuickView,
		class: className,
		headerClass,
		contentClass = 'flex-1 space-y-3 px-4 pt-0 pb-4',
		ignoreSelectors = [],
		openLabel = 'Open details',
		header,
		children
	}: Props = $props();

	const hasMenu = $derived(actionItems.length > 0);
	const cardInteractive = $derived(Boolean(onQuickView));

	function handleOpen(event: MouseEvent) {
		if (shouldIgnoreGridCardTap(event, ignoreSelectors)) return;
		onQuickView?.();
	}
</script>

<Card.Root
	class={cn(
		'relative flex h-full flex-col gap-3 overflow-hidden transition-[border-color,box-shadow] hover:border-primary/25 hover:shadow-[var(--shadow-elevated-lg)]',
		cardInteractive && 'cursor-pointer native-press',
		className
	)}
>
	{#if cardInteractive}
		<!-- Sibling open control (not a wrapping role=button) so overflow menus stay valid. -->
		<button
			type="button"
			class="absolute inset-0 z-0 rounded-[inherit]"
			aria-label={openLabel}
			onclick={handleOpen}
		></button>
	{:else if viewHref}
		<a href={viewHref} class="absolute inset-0 z-0 rounded-[inherit]" aria-label={openLabel}></a>
	{/if}

	<Card.Header class={cn('relative z-10 px-4 pt-4 pb-0', headerClass)}>
		{#if hasMenu}
			<div
				class="absolute top-3 right-2 z-20"
				data-grid-card-actions
				onclick={(event) => event.stopPropagation()}
				onkeydown={(event) => event.stopPropagation()}
			>
				<ResponsiveOverflowMenu items={actionItems} ariaLabel="More actions" sheetTitle="Actions">
					{#snippet trigger({ props })}
						<Button
							{...props}
							variant="ghost"
							size="sm"
							title="More actions"
							aria-label="More actions"
							class="touch-target min-h-11 min-w-11 shrink-0 rounded-full px-0 text-muted-foreground"
						>
							<MoreVertical />
						</Button>
					{/snippet}
				</ResponsiveOverflowMenu>
			</div>
		{/if}
		<div class={cn('pointer-events-none', hasMenu && 'pr-11')}>
			{@render header()}
		</div>
	</Card.Header>
	<Card.Content class={cn('relative z-10 pointer-events-none', contentClass)}>
		{@render children()}
	</Card.Content>
</Card.Root>
