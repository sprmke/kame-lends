<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Check, ChevronDown, Search } from 'lucide-svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Popover from '$lib/components/ui/popover';
	import * as Sheet from '$lib/components/ui/sheet';
	import { createIsMobileShell } from '$lib/composables/use-media-query.svelte';
	import {
		DROPDOWN_LIST_MAX_HEIGHT_CLASS,
		filterDropdownOptions,
		shouldShowDropdownSearch,
		type DropdownOption
	} from '$lib/dropdown-ux';
	import { cn } from '$lib/utils';
	import SelectTriggerSkeleton from '$lib/components/common/page-skeletons/SelectTriggerSkeleton.svelte';

	interface HeaderContext {
		select: (value: string) => void;
	}

	interface Props {
		options: DropdownOption[];
		value?: string;
		onValueChange?: (value: string) => void;
		placeholder?: string;
		searchPlaceholder?: string;
		emptyMessage?: string;
		disabled?: boolean;
		loading?: boolean;
		id?: string;
		ariaLabel?: string;
		class?: string;
		triggerClassName?: string;
		searchable?: boolean;
		header?: Snippet<[HeaderContext]>;
	}

	let {
		options,
		value = '',
		onValueChange,
		placeholder = 'Select...',
		searchPlaceholder = 'Search...',
		emptyMessage = 'No results found.',
		disabled = false,
		loading = false,
		id,
		ariaLabel,
		class: className,
		triggerClassName,
		searchable,
		header
	}: Props = $props();

	let open = $state(false);
	let query = $state('');
	const mobile = createIsMobileShell(
		typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
	);
	$effect(() => mobile.init());
	let searchInputRef = $state<HTMLInputElement | null>(null);

	const showSearch = $derived(shouldShowDropdownSearch(options.length, searchable));
	const filteredOptions = $derived(filterDropdownOptions(options, query));
	const displayLabel = $derived(
		options.find((option) => option.value === value)?.label ?? placeholder
	);

	function selectOption(nextValue: string) {
		onValueChange?.(nextValue);
		open = false;
	}

	$effect(() => {
		if (!open) {
			query = '';
			return;
		}
		if (showSearch && !mobile.matches) {
			requestAnimationFrame(() => searchInputRef?.focus());
		}
	});
</script>

{#snippet triggerButton(props: Record<string, unknown>)}
	<Button
		{...props}
		{id}
		type="button"
		variant="outline"
		role="combobox"
		aria-label={ariaLabel ?? placeholder}
		aria-expanded={open}
		{disabled}
		class={cn(
			'h-11 min-h-11 w-full justify-between rounded-2xl border border-transparent bg-surface-2 px-4 py-2 text-sm font-normal shadow-none hover:bg-surface-2 data-[state=open]:border-primary data-[state=open]:bg-card',
			value ? 'text-foreground' : 'text-muted-foreground',
			triggerClassName
		)}
	>
		<span class="truncate text-left">{displayLabel}</span>
		<ChevronDown class="h-4 w-4 shrink-0 text-muted-foreground" />
	</Button>
{/snippet}

{#snippet searchField(inputClass: string)}
	<div class="relative">
		<Search class="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
		<Input
			bind:ref={searchInputRef}
			value={query}
			oninput={(event) => (query = event.currentTarget.value)}
			placeholder={searchPlaceholder}
			class={cn('pl-10', inputClass)}
			onkeydown={(event) => event.stopPropagation()}
		/>
	</div>
{/snippet}

{#snippet optionList(rowClass: string)}
	{#if header}
		<div class="px-1">
			{@render header({ select: selectOption })}
		</div>
	{/if}

	{#if filteredOptions.length > 0}
		{#each filteredOptions as option (option.value)}
			{@const isSelected = value === option.value}
			<button
				type="button"
				class={cn(
					'relative flex w-full cursor-pointer items-center gap-3 rounded-xl py-2.5 pr-10 pl-3.5 text-left text-sm transition-colors',
					rowClass,
					isSelected
						? 'bg-primary-soft font-semibold text-primary-strong hover:bg-primary-soft'
						: 'hover:bg-accent'
				)}
				onclick={() => selectOption(option.value)}
			>
				<span class="truncate">{option.label}</span>
				{#if isSelected}
					<Check class="absolute end-3 h-4 w-4 shrink-0" />
				{/if}
			</button>
		{/each}
	{:else}
		<div class="px-3 py-6 text-center text-sm text-muted-foreground">{emptyMessage}</div>
	{/if}
{/snippet}

{#if loading}
	<SelectTriggerSkeleton class={triggerClassName} />
{:else if mobile.matches}
	{@render triggerButton({ onclick: () => (open = true), 'data-state': open ? 'open' : 'closed' })}
	<Sheet.Root bind:open>
		<Sheet.Content side="bottom" class="max-h-[85dvh] gap-0 p-0">
			<Sheet.Header class="px-4 pt-2 pb-3 text-left">
				<Sheet.Title>{(ariaLabel ?? placeholder).replace(/(\.\.\.|…)$/, '')}</Sheet.Title>
			</Sheet.Header>
			{#if showSearch}
				<div class="px-4 pb-3">
					{@render searchField('h-12 text-[16px]')}
				</div>
			{/if}
			<div
				class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-[max(1rem,var(--safe-area-bottom))]"
			>
				{@render optionList('min-h-12')}
			</div>
		</Sheet.Content>
	</Sheet.Root>
{:else}
	<Popover.Root bind:open>
		<Popover.Trigger {disabled}>
			{#snippet child({ props })}
				{@render triggerButton(props)}
			{/snippet}
		</Popover.Trigger>
		<Popover.Content class={cn('w-[var(--bits-popover-anchor-width)] p-0', className)} align="start">
			{#if showSearch}
				<div class="border-b border-border p-2">
					{@render searchField('h-10')}
				</div>
			{/if}
			<div class={cn('overflow-y-auto p-1', DROPDOWN_LIST_MAX_HEIGHT_CLASS)}>
				{@render optionList('min-h-11')}
			</div>
		</Popover.Content>
	</Popover.Root>
{/if}
