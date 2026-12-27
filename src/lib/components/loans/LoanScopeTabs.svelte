<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { addressBarUrl } from '$lib/address-bar-url';
	import { cn } from '$lib/utils';
	import {
		LOAN_SCOPE_TABS,
		resolveLoanScopeTab,
		type LoanScopeParam
	} from '$lib/loans/loan-list-scope-nav';

	interface Props {
		class?: string;
	}

	let { class: className = '' }: Props = $props();

	const activeParam = $derived(
		resolveLoanScopeTab(page.url.searchParams.get('scope')).param
	);

	function selectScope(param: LoanScopeParam) {
		const url = addressBarUrl(page.url);
		if (param === 'mine') {
			url.searchParams.delete('scope');
		} else {
			url.searchParams.set('scope', param);
		}
		void goto(`${url.pathname}${url.search}`, {
			keepFocus: true,
			noScroll: true,
			replaceState: true
		});
	}
</script>

<div
	class={cn(
		'segment w-full lg:w-fit',
		className
	)}
	role="tablist"
	aria-label="Loan list"
>
	{#each LOAN_SCOPE_TABS as tab (tab.param)}
		<button
			type="button"
			role="tab"
			aria-selected={activeParam === tab.param}
			class="segment-item flex-1 lg:flex-none"
			onclick={() => selectScope(tab.param)}
		>
			{tab.label}
		</button>
	{/each}
</div>
