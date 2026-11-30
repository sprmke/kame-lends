<script lang="ts" module>
	import { type VariantProps, tv } from "tailwind-variants";

	export const badgeVariants = tv({
		base: "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border px-2.5 py-1 text-xs leading-none font-semibold whitespace-nowrap transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 [&>svg]:pointer-events-none [&>svg]:size-3",
		variants: {
			variant: {
				default: "border-transparent bg-primary-soft text-primary-strong hover:bg-primary-tint",
				secondary: "border-transparent bg-muted text-secondary-foreground hover:bg-muted/80",
				destructive: "border-transparent bg-destructive-soft text-destructive hover:bg-destructive/15",
				outline: "border-border bg-card text-foreground",
				info: "border-transparent bg-info-soft text-info hover:bg-info/15",
				inverse: "border-transparent bg-inverse text-inverse-foreground",
				ghost: "border-transparent hover:bg-muted hover:text-muted-foreground",
				link: "border-transparent text-primary-strong underline-offset-4 hover:underline",
				success: "border-transparent bg-success-soft text-success hover:bg-success/15",
				warning: "border-transparent bg-warning-soft text-warning hover:bg-warning/15",
			},
		},
		defaultVariants: {
			variant: "default",
		},
	});

	export type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];
</script>

<script lang="ts">
	import { cn, type WithElementRef } from "$lib/utils.js";
	import type { HTMLAnchorAttributes } from "svelte/elements";

	let {
		ref = $bindable(null),
		href,
		class: className,
		variant = "default",
		children,
		...restProps
	}: WithElementRef<HTMLAnchorAttributes> & {
		variant?: BadgeVariant;
	} = $props();
</script>

<svelte:element
	this={href ? "a" : "span"}
	bind:this={ref}
	data-slot="badge"
	{href}
	class={cn(badgeVariants({ variant }), href && 'cursor-pointer', className)}
	{...restProps}
>
	{@render children?.()}
</svelte:element>
