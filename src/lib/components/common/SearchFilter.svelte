<script lang="ts">
	import { Input } from '$lib/components/ui/input';
	import { Search, X } from 'lucide-svelte';
	import { cn } from '$lib/utils';

	interface Props {
		value: string;
		onChange: (value: string) => void;
		placeholder?: string;
		class?: string;
	}

	let { value, onChange, placeholder = 'Search...', class: className = '' }: Props = $props();
</script>

<div class={cn('relative flex-1', className)}>
	<Search class="pointer-events-none absolute top-1/2 left-4 z-[1] h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
	<Input
		{placeholder}
		{value}
		oninput={(e) => onChange(e.currentTarget.value)}
		class="surface-control h-12 border-black/[0.035] bg-card pr-11 pl-11 text-[16px] focus-visible:border-primary dark:border-white/[0.06]"
	/>
	{#if value}
		<button
			type="button"
			onclick={() => onChange('')}
			class="touch-target absolute top-1/2 right-1 flex -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
			aria-label="Clear search"
		>
			<X class="h-4 w-4" />
		</button>
	{/if}
</div>
