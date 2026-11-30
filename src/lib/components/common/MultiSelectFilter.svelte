<script lang="ts">
	import { ChevronDown, Search, X } from 'lucide-svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import * as Popover from '$lib/components/ui/popover';
	import * as Sheet from '$lib/components/ui/sheet';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import { createIsMobileShell } from '$lib/composables/use-media-query.svelte';
	import {
		DROPDOWN_LIST_MAX_HEIGHT_CLASS,
		filterDropdownOptions,
		shouldShowDropdownSearch,
		type DropdownOption
	} from '$lib/dropdown-ux';
	import { cn } from '$lib/utils';

	export type MultiSelectOption = DropdownOption;

	interface Props {
		options: MultiSelectOption[];
		selected: string[];
		onChange: (selected: string[]) => void;
		placeholder?: string;
		allLabel?: string;
		class?: string;
		triggerClassName?: string;
		searchable?: boolean;
		searchPlaceholder?: string;
		disabled?: boolean;
	}

	let {
		options,
		selected,
		onChange,
		placeholder = 'Select...',
		allLabel = 'All',
		class: className,
		triggerClassName,
		searchable,
		searchPlaceholder = 'Search...',
		disabled = false
	}: Props = $props();

	let open = $state(false);
	let query = $state('');
	let searchInputRef = $state<HTMLInputElement | null>(null);

	const mobile = createIsMobileShell(
		typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
	);
	$effect(() => mobile.init());

	const showSearch = $derived(shouldShowDropdownSearch(options.length, searchable));
	const filteredOptions = $derived(filterDropdownOptions(options, query));

	function handleToggle(value: string) {
		if (selected.includes(value)) {
			onChange(selected.filter((v) => v !== value));
		} else {
			onChange([...selected, value]);
		}
	}

	function handleClear(e: MouseEvent) {
		e.stopPropagation();
		onChange([]);
	}

	function handleSelectAll() {
		if (selected.length === options.length) {
			onChange([]);
		} else {
			onChange(options.map((o) => o.value));
		}
	}

	const displayText = $derived.by(() => {
		if (selected.length === 0) return allLabel;
		if (selected.length === 1) {
			return options.find((o) => o.value === selected[0])?.label ?? selected[0];
		}
		return `${selected.length} selected`;
	});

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
		type="button"
		variant="outline"
		role="combobox"
		aria-label={placeholder}
		aria-expanded={open}
		{disabled}
		data-filter-trigger
		class={cn(
			'h-11 min-h-11 shrink-0 justify-between rounded-2xl border-transparent bg-surface-2 px-4 font-normal shadow-none hover:bg-surface-2 dark:border-transparent',
			open && 'border-primary bg-card',
			selected.length > 0 && 'border-primary/50',
			triggerClassName
		)}
	>
		<span class="truncate text-sm">{displayText}</span>
		<div class="ml-2 flex items-center gap-1">
			{#if selected.length > 0}
				<span
					role="button"
					tabindex="0"
					aria-label="Clear"
					onclick={handleClear}
					onkeydown={(e) => e.key === 'Enter' && handleClear(e as unknown as MouseEvent)}
					class="flex h-4 w-4 cursor-pointer items-center justify-center rounded-full bg-muted-foreground/20 hover:bg-muted-foreground/30"
				>
					<X class="h-3 w-3" />
				</span>
			{/if}
			<ChevronDown class="h-4 w-4 shrink-0 opacity-50" />
		</div>
	</Button>
{/snippet}

{#snippet searchField(inputClass: string)}
	<div class="relative">
		<Search class="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
		<Input
			bind:ref={searchInputRef}
			value={query}
			oninput={(event) => (query = event.currentTarget.value)}
			placeholder={searchPlaceholder}
			class={cn('pl-9', inputClass)}
			onkeydown={(event) => event.stopPropagation()}
		/>
	</div>
{/snippet}

{#snippet selectAllButton()}
	<button
		type="button"
		onclick={handleSelectAll}
		class="min-h-9 cursor-pointer rounded-lg px-2 text-xs font-semibold text-primary-strong transition-colors hover:bg-primary-soft"
	>
		{selected.length === options.length ? 'Clear All' : 'Select All'}
	</button>
{/snippet}

{#snippet optionList(rowClass: string)}
	{#if filteredOptions.length > 0}
		{#each filteredOptions as option (option.value)}
			{@const isSelected = selected.includes(option.value)}
			<button
				type="button"
				class={cn(
					'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors',
					rowClass,
					isSelected ? 'bg-primary-soft font-semibold text-primary-strong' : 'hover:bg-accent'
				)}
				onclick={() => handleToggle(option.value)}
			>
				<Checkbox checked={isSelected} class="pointer-events-none" />
				<span>{option.label}</span>
			</button>
		{/each}
	{:else}
		<div class="px-3 py-6 text-center text-sm text-muted-foreground">No results found.</div>
	{/if}
{/snippet}

{#if mobile.matches}
	{@render triggerButton({ onclick: () => !disabled && (open = true) })}
	<Sheet.Root bind:open>
		<Sheet.Content side="bottom" class="max-h-[85dvh] gap-0 p-0">
			<Sheet.Header class="flex-row items-center justify-between gap-3 px-4 pt-2 pb-3 text-left">
				<Sheet.Title>{placeholder.replace(/(\.\.\.|…)$/, '')}</Sheet.Title>
				{@render selectAllButton()}
			</Sheet.Header>
			{#if showSearch}
				<div class="px-4 pb-3">
					{@render searchField('h-12 text-[16px]')}
				</div>
			{/if}
			<div
				class="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 pb-[max(1rem,var(--safe-area-bottom))]"
			>
				{@render optionList('min-h-12 text-[15px]')}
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
		<Popover.Content class={cn('min-w-60 p-0', className)} align="start">
			{#if showSearch}
				<div class="border-b border-border p-2">
					{@render searchField('h-9')}
				</div>
			{/if}
			<div class="p-1.5">
				<div class="mb-1.5 flex items-center justify-between border-b border-border/50 px-2 pb-2">
					<span class="text-xs font-medium text-muted-foreground">{placeholder}</span>
					{@render selectAllButton()}
				</div>
				<div class={cn('space-y-0.5 overflow-y-auto', DROPDOWN_LIST_MAX_HEIGHT_CLASS)}>
					{@render optionList('min-h-11 whitespace-nowrap')}
				</div>
			</div>
		</Popover.Content>
	</Popover.Root>
{/if}
