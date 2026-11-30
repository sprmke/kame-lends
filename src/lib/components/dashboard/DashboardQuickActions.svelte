<script lang="ts">
	import { buildDashboardQuickActions } from '$lib/dashboard-quick-actions';

	const actions = buildDashboardQuickActions();
</script>

<section class="space-y-3" aria-labelledby="dashboard-quick-add">
	<h2 id="dashboard-quick-add" class="section-title">Quick add</h2>
	<div class="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
		{#each actions as action (action.id)}
			<a
				href={action.href}
				class="native-press group flex w-[4.5rem] shrink-0 flex-col items-center gap-2 lg:w-24"
			>
				<span
					class="surface-control flex size-16 items-center justify-center rounded-2xl transition-[box-shadow,transform] duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[var(--shadow-elevated-lg)] lg:size-[4.5rem]"
				>
					<span class="icon-tile size-12 rounded-xl [&_svg]:size-[22px]">
						<action.icon />
					</span>
				</span>
				<span class="w-full truncate text-center text-[13px] font-semibold">{action.label}</span>
			</a>
		{/each}
	</div>
</section>
