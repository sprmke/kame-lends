<script lang="ts">
	import { Activity, CheckCircle2, CircleDollarSign, TrendingUp, Wallet } from 'lucide-svelte';
	import BrowserFrame from './BrowserFrame.svelte';

	interface Props {
		glow?: boolean;
	}

	let { glow = true }: Props = $props();

	const metrics = [
		{
			label: 'Total Principal',
			value: '₱4,850,000',
			icon: Wallet,
			accent: 'bg-primary/12 text-primary-strong'
		},
		{
			label: 'Active Loans',
			value: '127',
			icon: Activity,
			accent: 'bg-chart-5/15 text-chart-5'
		},
		{
			label: 'Collected',
			value: '₱892,400',
			icon: CheckCircle2,
			accent: 'bg-chart-4/12 text-chart-4'
		},
		{
			label: 'Interest Due',
			value: '₱156,200',
			icon: TrendingUp,
			accent: 'bg-chart-2/12 text-chart-2'
		},
		{
			label: 'Investors',
			value: '24',
			icon: CircleDollarSign,
			accent: 'bg-chart-1/12 text-chart-1'
		}
	];

	const cashflow = [
		{ day: 'M', in: 28, out: 18 },
		{ day: 'T', in: 42, out: 22 },
		{ day: 'W', in: 34, out: 26 },
		{ day: 'T', in: 55, out: 20 },
		{ day: 'F', in: 38, out: 30 },
		{ day: 'S', in: 62, out: 24 },
		{ day: 'S', in: 48, out: 16 }
	];

	const loanTypes = [
		{ label: 'Lot Title', pct: 42, color: '#ff7a1b' },
		{ label: 'OR/CR', pct: 31, color: '#22a35a' },
		{ label: 'Agent', pct: 27, color: '#f2b84b' }
	];

	const activity = [
		{ label: 'Past Due', count: 3 },
		{ label: 'Maturing', count: 8 },
		{ label: 'Pending', count: 2 }
	];

	const donutR = 22;
	const donutC = 2 * Math.PI * donutR;
	const donutSegments = $derived.by(() => {
		let offset = 0;
		return loanTypes.map((type) => {
			const length = (type.pct / 100) * donutC;
			const segment = { ...type, length, offset: -offset };
			offset += length;
			return segment;
		});
	});
</script>

<BrowserFrame title="dashboard" {glow}>
	<div class="space-y-4 p-4 sm:p-5">
		<div class="min-w-0">
			<p class="text-[10px] font-semibold tracking-wider text-primary-strong uppercase">Overview</p>
			<h3 class="text-sm font-bold text-foreground">Dashboard</h3>
			<p class="mt-0.5 text-[10px] text-muted-foreground">Your lending portfolio at a glance</p>
		</div>

		<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
			{#each metrics.slice(0, 3) as m (m.label)}
				<div class="min-w-0 rounded-xl border border-border/40 bg-card p-2.5 shadow-sm">
					<div class="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-lg {m.accent}">
						<m.icon class="h-3.5 w-3.5" />
					</div>
					<p class="truncate text-[9px] text-muted-foreground">{m.label}</p>
					<p class="truncate text-xs font-bold tabular-nums">{m.value}</p>
				</div>
			{/each}
		</div>

		<div class="grid grid-cols-2 gap-2">
			{#each metrics.slice(3) as m (m.label)}
				<div class="min-w-0 rounded-xl border border-border/40 bg-card p-2.5 shadow-sm">
					<div class="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-lg {m.accent}">
						<m.icon class="h-3.5 w-3.5" />
					</div>
					<p class="truncate text-[9px] text-muted-foreground">{m.label}</p>
					<p class="truncate text-xs font-bold tabular-nums">{m.value}</p>
				</div>
			{/each}
		</div>

		<div class="grid gap-2 sm:grid-cols-2">
			<div class="rounded-xl border border-border/40 bg-card p-3">
				<div class="mb-2 flex items-center justify-between gap-2">
					<p class="text-[10px] font-semibold">Weekly Cashflow</p>
					<div class="flex items-center gap-2 text-[8px] text-muted-foreground">
						<span class="inline-flex items-center gap-1">
							<span class="size-1.5 rounded-full bg-primary"></span>
							In
						</span>
						<span class="inline-flex items-center gap-1">
							<span class="size-1.5 rounded-full bg-primary/35"></span>
							Out
						</span>
					</div>
				</div>
				<svg viewBox="0 0 168 72" class="h-[4.5rem] w-full" aria-hidden="true">
					{#each [18, 36, 54] as y (y)}
						<line
							x1="8"
							y1={y}
							x2="160"
							y2={y}
							class="stroke-border/70"
							stroke-width="1"
							stroke-dasharray="2 3"
						/>
					{/each}
					{#each cashflow as bar, i (bar.day + i)}
						{@const x = 14 + i * 22}
						{@const inH = (bar.in / 70) * 48}
						{@const outH = (bar.out / 70) * 48}
						<rect
							x={x}
							y={58 - outH}
							width="7"
							height={outH}
							rx="2"
							class="fill-primary/30"
						/>
						<rect
							x={x + 8}
							y={58 - inH}
							width="7"
							height={inH}
							rx="2"
							class="fill-primary"
						/>
						<text
							x={x + 7.5}
							y="68"
							text-anchor="middle"
							class="fill-muted-foreground"
							font-size="7"
							font-weight="600"
						>
							{bar.day}
						</text>
					{/each}
				</svg>
			</div>
			<div class="rounded-xl border border-border/40 bg-card p-3">
				<p class="mb-2 text-[10px] font-semibold">Loan Types</p>
				<div class="flex items-center gap-3">
					<svg viewBox="0 0 56 56" class="size-14 shrink-0" aria-hidden="true">
						<circle
							cx="28"
							cy="28"
							r={donutR}
							fill="none"
							class="stroke-muted"
							stroke-width="8"
						/>
						{#each donutSegments as seg (seg.label)}
							<circle
								cx="28"
								cy="28"
								r={donutR}
								fill="none"
								stroke={seg.color}
								stroke-width="8"
								stroke-linecap="butt"
								stroke-dasharray="{seg.length} {donutC - seg.length}"
								stroke-dashoffset={seg.offset}
								transform="rotate(-90 28 28)"
							/>
						{/each}
						<circle cx="28" cy="28" r="13" class="fill-card" />
						<text
							x="28"
							y="30"
							text-anchor="middle"
							class="fill-foreground"
							font-size="8"
							font-weight="700"
						>
							3
						</text>
					</svg>
					<div class="min-w-0 space-y-1.5 text-[9px]">
						{#each loanTypes as type (type.label)}
							<p class="flex items-center gap-1.5">
								<span
									class="size-1.5 shrink-0 rounded-full"
									style="background:{type.color}"
								></span>
								<span class="truncate text-muted-foreground">{type.label}</span>
								<span class="ml-auto font-semibold tabular-nums">{type.pct}%</span>
							</p>
						{/each}
					</div>
				</div>
			</div>
		</div>

		<div class="grid grid-cols-3 gap-2">
			{#each activity as item (item.label)}
				<div class="min-w-0 rounded-xl border border-border/40 bg-muted/30 px-2 py-2 sm:px-3">
					<p class="truncate text-[9px] font-medium text-muted-foreground">{item.label}</p>
					<p class="text-sm font-bold whitespace-nowrap">
						{item.count}
						<span class="text-[10px] font-medium text-muted-foreground">loans</span>
					</p>
				</div>
			{/each}
		</div>
	</div>
</BrowserFrame>
