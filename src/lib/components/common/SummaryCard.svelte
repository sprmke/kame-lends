<script lang="ts">
	import type { IconComponent } from '$lib/types/icon';
	import MetricDetail from '$lib/components/common/MetricDetail.svelte';
	import * as Card from '$lib/components/ui/card';
	import { cn } from '$lib/utils';
	import { getOddLastVisibleMobileSpan, getSummaryMetricGridCols } from '$lib/summary-grid';
	import { formatCurrency, formatCount } from '$lib/format';
	import { Wallet, Activity, CheckCircle2, TrendingUp, CircleDollarSign } from 'lucide-svelte';

	export interface MetricItem {
		label: string;
		/** Short explanation of how this figure is computed. */
		detail?: string;
		value?: string;
		amount?: number;
		subValue?: string;
		subCount?: number;
		subCountSuffix?: string;
		subValueTemplate?: string;
		subAmount?: number;
		valueClassName?: string;
		icon?: IconComponent;
		accentClassName?: string;
		empty?: boolean;
	}

	interface Props {
		metrics: MetricItem[];
		class?: string;
	}

	let { metrics, class: className }: Props = $props();

	const defaultStyles = [
		{ icon: Wallet, accentClassName: 'bg-primary-tint text-primary-strong' },
		{ icon: Activity, accentClassName: 'bg-warning-soft text-warning' },
		{ icon: CheckCircle2, accentClassName: 'bg-info-soft text-info' },
		{ icon: TrendingUp, accentClassName: 'bg-success-soft text-success' },
		{ icon: CircleDollarSign, accentClassName: 'bg-primary-tint text-primary-strong' }
	];

	function isMetricEmpty(metric: MetricItem) {
		if (metric.empty !== undefined) return metric.empty;
		if (metric.amount !== undefined) return metric.amount === 0;
		return false;
	}

	function resolveValue(metric: MetricItem) {
		if (metric.amount !== undefined) return formatCurrency(metric.amount);
		return metric.value ?? '-';
	}

	function resolveSubValue(metric: MetricItem) {
		if (metric.subValueTemplate && metric.subAmount !== undefined) {
			return metric.subValueTemplate.replace('{amount}', formatCurrency(metric.subAmount));
		}
		if (metric.subCount !== undefined) {
			return `${formatCount(metric.subCount)}${metric.subCountSuffix ?? ''}`;
		}
		return metric.subValue;
	}

	const gridCols = $derived(className ?? getSummaryMetricGridCols(metrics.length));
	const visibleCount = $derived(metrics.filter((m) => !isMetricEmpty(m)).length);
	const lastVisibleIndex = $derived(metrics.findLastIndex((m) => !isMetricEmpty(m)));
</script>

<div class={cn('grid min-w-0 items-stretch gap-3 md:gap-4', gridCols, visibleCount === 0 && 'max-lg:hidden')}>
	{#each metrics as metric, index}
		{@const defaults = defaultStyles[index % defaultStyles.length]}
		{@const Icon = metric.icon ?? defaults.icon}
		{@const empty = isMetricEmpty(metric)}
		{@const subValue = resolveSubValue(metric)}
		<Card.Root
			class={cn(
				'group flex h-full min-w-0 surface-card-interactive',
				empty && 'hidden lg:block',
				getOddLastVisibleMobileSpan({
					empty,
					isLastVisible: index === lastVisibleIndex,
					visibleCount,
					gridClass: gridCols
				})
			)}
		>
			<Card.Content class="flex h-full w-full min-w-0 flex-col gap-3 p-4 md:p-5">
				<div class="flex items-start justify-between gap-2">
					<div
						class={cn(
							'inline-flex size-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105',
							metric.accentClassName ?? defaults.accentClassName
						)}
					>
						<Icon class="size-[18px]" />
					</div>
					{#if metric.detail}
						<MetricDetail label={metric.label} detail={metric.detail} />
					{/if}
				</div>
				<div class="min-w-0 space-y-0.5">
					<p
						class={cn(
							'text-lg leading-tight font-extrabold tracking-tight break-words tabular-nums lg:text-[1.375rem]',
							metric.valueClassName
						)}
					>
						{resolveValue(metric)}
					</p>
					<p class="min-w-0 text-[13px] leading-snug font-medium text-muted-foreground">
						{metric.label}
					</p>
				</div>
				{#if subValue}
					<p
						class="mt-auto w-fit rounded-full bg-muted px-2.5 py-1 text-xs leading-snug font-medium break-words text-muted-foreground"
					>
						{subValue}
					</p>
				{/if}
			</Card.Content>
		</Card.Root>
	{/each}
</div>
