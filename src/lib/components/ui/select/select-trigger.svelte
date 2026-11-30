<script lang="ts">
	import { Select as SelectPrimitive } from "bits-ui";
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import { cn, type WithoutChild } from "$lib/utils.js";

	let {
		ref = $bindable(null),
		class: className,
		children,
		size = "default",
		...restProps
	}: WithoutChild<SelectPrimitive.TriggerProps> & {
		size?: "sm" | "default";
	} = $props();
</script>

<SelectPrimitive.Trigger
	bind:ref
	data-slot="select-trigger"
	data-size={size}
	class={cn(
		"flex !w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-2xl border border-transparent bg-surface-2 px-4 py-2 text-sm whitespace-nowrap outline-none transition-[border-color,box-shadow] select-none data-placeholder:text-muted-foreground data-[size=default]:h-11 data-[size=sm]:h-11 data-[size=sm]:rounded-xl focus-visible:border-primary focus-visible:bg-card focus-visible:ring-4 focus-visible:ring-primary/12 data-[state=open]:border-primary data-[state=open]:bg-card disabled:cursor-not-allowed disabled:opacity-50 *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
		className
	)}
	{...restProps}
>
	{@render children?.()}
	<ChevronDownIcon class="size-4 text-muted-foreground pointer-events-none" />
</SelectPrimitive.Trigger>
