<script lang="ts">
	import { CalendarDays, GanttChart, LayoutGrid, Table as TableIcon } from 'lucide-svelte';
	import { cn } from '$lib/utils';
	import type { ViewMode } from '$lib/composables/use-responsive-view-mode.svelte';

	interface Props {
		viewMode: ViewMode;
		onViewModeChange: (mode: ViewMode) => void;
		showCalendar?: boolean;
		showTimeline?: boolean;
		hasData?: boolean;
		class?: string;
	}

	let {
		viewMode,
		onViewModeChange,
		showCalendar = false,
		showTimeline = false,
		hasData = true,
		class: className = ''
	}: Props = $props();

	const modes = $derived<
		Array<{ id: ViewMode; icon: typeof TableIcon; label: string; lgOnly?: boolean }>
	>([
		{ id: 'table', icon: TableIcon, label: 'Table', lgOnly: true },
		{ id: 'cards', icon: LayoutGrid, label: 'Cards' },
		...(showCalendar
			? [{ id: 'calendar' as ViewMode, icon: CalendarDays, label: 'Calendar', lgOnly: true }]
			: []),
		...(showTimeline ? [{ id: 'timeline' as ViewMode, icon: GanttChart, label: 'Timeline' }] : [])
	]);
</script>

<div
	class={cn(
		'segment inline-flex h-12 w-fit shrink-0',
		modes.filter((mode) => !mode.lgOnly).length < 2 && 'max-lg:hidden!',
		className
	)}
>
	{#each modes as { id, icon: Icon, label, lgOnly }}
		<button
			type="button"
			onclick={() => onViewModeChange(id)}
			class={cn('segment-item touch-hit size-10 min-h-0! px-0! [&_svg]:size-[18px]', lgOnly && 'max-lg:hidden!')}
			title="{label} view"
			disabled={!hasData}
			aria-label="{label} view"
			aria-pressed={viewMode === id}
		>
			<Icon />
		</button>
	{/each}
</div>
