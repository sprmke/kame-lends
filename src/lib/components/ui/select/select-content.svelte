<script lang="ts">
	import { Select as SelectPrimitive } from "bits-ui";
	import { cn, type WithoutChild } from "$lib/utils.js";
	import type { WithoutChildrenOrChild } from "$lib/utils.js";
	import { createIsMobileShell } from "$lib/composables/use-media-query.svelte";
	import SelectPortal from "./select-portal.svelte";
	import SelectScrollDownButton from "./select-scroll-down-button.svelte";
	import SelectScrollUpButton from "./select-scroll-up-button.svelte";
	import type { ComponentProps } from "svelte";

	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 8,
		portalProps,
		children,
		preventScroll = true,
		...restProps
	}: WithoutChild<SelectPrimitive.ContentProps> & {
		portalProps?: WithoutChildrenOrChild<ComponentProps<typeof SelectPortal>>;
	} = $props();

	const mobile = createIsMobileShell(
		typeof window !== "undefined" ? window.matchMedia("(max-width: 1023px)").matches : false
	);
	$effect(() => mobile.init());
</script>

<SelectPortal {...portalProps}>
	{#if mobile.matches}
		<!-- Phone: bottom sheet. The spread shadow doubles as a solid scrim. -->
		<SelectPrimitive.ContentStatic
			bind:ref
			{preventScroll}
			data-slot="select-content"
			class={cn(
				"fixed inset-x-0 bottom-0 z-[100] max-h-[70dvh] overflow-y-auto rounded-t-[1.75rem] bg-card px-2 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] text-popover-foreground shadow-[0_0_0_100vmax_rgb(0_0_0/0.35)] outline-none data-open:animate-in data-open:slide-in-from-bottom data-closed:animate-out data-closed:slide-out-to-bottom",
				className,
				"top-auto left-0 right-0 w-auto min-w-0 max-w-none"
			)}
			{...restProps}
		>
			<div class="mx-auto mt-1 mb-2 h-1.5 w-10 rounded-full bg-muted-foreground/25" aria-hidden="true"></div>
			<SelectPrimitive.Viewport class="w-full p-1 [&_[data-slot=select-item]]:min-h-12 [&_[data-slot=select-item]]:text-[15px]">
				{@render children?.()}
			</SelectPrimitive.Viewport>
		</SelectPrimitive.ContentStatic>
	{:else}
		<SelectPrimitive.Content
			bind:ref
			{sideOffset}
			{preventScroll}
			data-slot="select-content"
			class={cn(
				"relative isolate z-[100] max-h-64 min-w-36 overflow-x-hidden overflow-y-auto rounded-2xl border border-border bg-card p-1 shadow-[var(--shadow-elevated-lg)] text-popover-foreground duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2",
				className
			)}
			{...restProps}
		>
			<SelectScrollUpButton />
			<SelectPrimitive.Viewport
				class={cn(
					"h-(--bits-select-anchor-height) w-full min-w-(--bits-select-anchor-width) scroll-my-1 p-2"
				)}
			>
				{@render children?.()}
			</SelectPrimitive.Viewport>
			<SelectScrollDownButton />
		</SelectPrimitive.Content>
	{/if}
</SelectPortal>
