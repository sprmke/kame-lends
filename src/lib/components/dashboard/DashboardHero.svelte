<script lang="ts">
	import MetricDetail from '$lib/components/common/MetricDetail.svelte';
	import { formatCurrency } from '$lib/format';
	import { dashboardMetricDetails } from '$lib/summary-metric-details';
	import { ArrowUpRight } from 'lucide-svelte';

	interface Props {
		totalPrincipal: number;
		activePrincipal: number;
		interestEstimate: number;
		interestEarned: number;
	}

	let { totalPrincipal, activePrincipal, interestEstimate, interestEarned }: Props = $props();

	const cells = $derived([
		{
			label: 'Total Principal',
			detail: dashboardMetricDetails.totalPrincipal,
			amount: totalPrincipal
		},
		{
			label: 'Interest Estimate',
			detail: dashboardMetricDetails.interestEstimate,
			amount: interestEstimate
		},
		{
			label: 'Interest Collected',
			detail: dashboardMetricDetails.interestEarned,
			amount: interestEarned
		}
	]);
</script>

<section class="hero-orange p-5 lg:p-7" aria-label="Portfolio">
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0">
			<div class="flex items-center gap-1 text-[13px] font-medium text-white/85">
				<span>Active</span>
				<span class="-my-2 [&_button]:text-white/80 [&_button:hover]:bg-white/15 [&_button:hover]:text-white">
					<MetricDetail label="Active" detail={dashboardMetricDetails.active} />
				</span>
			</div>
			<p
				class="mt-1 text-[1.875rem] leading-none font-extrabold tracking-tight break-words tabular-nums lg:text-[2.5rem]"
			>
				{formatCurrency(activePrincipal)}
			</p>
		</div>
		<a
			href="/loans"
			class="native-press inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-primary-strong shadow-[0_8px_18px_-10px_rgb(120_40_0/0.45)] transition-transform hover:scale-105"
			aria-label="Open loans"
		>
			<ArrowUpRight class="size-5" />
		</a>
	</div>

	<div
		class="hero-glass mt-5 divide-y divide-white/20 sm:grid sm:grid-cols-3 sm:gap-3 sm:divide-y-0 sm:rounded-none sm:border-0 sm:bg-transparent lg:mt-6"
	>
		{#each cells as cell (cell.label)}
			<div
				class="flex min-w-0 items-center justify-between gap-2 px-3.5 py-2.5 sm:block sm:rounded-2xl sm:border sm:border-white/25 sm:bg-white/15 sm:py-3"
			>
				<div class="flex items-center gap-1 text-xs font-medium text-white/85">
					<span class="truncate">{cell.label}</span>
					<span
						class="-my-2 hidden sm:inline-flex [&_button]:text-white/80 [&_button:hover]:bg-white/15 [&_button:hover]:text-white"
					>
						<MetricDetail label={cell.label} detail={cell.detail} />
					</span>
				</div>
				<p class="text-[15px] font-bold break-words tabular-nums sm:mt-1 sm:text-base lg:text-lg">
					{formatCurrency(cell.amount)}
				</p>
			</div>
		{/each}
	</div>
</section>
