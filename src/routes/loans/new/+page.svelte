<script lang="ts">
	import DashboardPage from '$lib/components/common/DashboardPage.svelte';
	import LoanForm from '$lib/components/loans/LoanForm.svelte';
	import LoanRequestForm from '$lib/components/loan-requests/LoanRequestForm.svelte';
	import FormPageSkeleton from '$lib/components/common/FormPageSkeleton.svelte';
	import { Button } from '$lib/components/ui/button';
	import { onMount } from 'svelte';
	import { page } from '$app/stores';
	import { loadPartyOptions } from '$lib/composables/party-options';
	import type { DuplicateLoanData } from '$lib/loan-duplicate';
	import type { Borrower, Investor } from '$lib/types';
	import { SHOW_LOAN_REQUESTS_UI } from '$lib/feature-flags';

	let { data } = $props();

	let investors = $state<Investor[]>([]);
	let borrowers = $state<Borrower[]>([]);
	let loading = $state(true);
	let duplicateData = $state<DuplicateLoanData | null>(null);
	let showRequestForm = $state(false);

	$effect(() => {
		if (!duplicateData) {
			showRequestForm = data.preferRequestForm;
		}
	});

	const preselectedInvestorId = $derived(
		Number($page.url.searchParams.get('investorId')) || undefined
	);

	const pageTitle = $derived(
		showRequestForm
			? 'Request a loan'
			: duplicateData
				? 'Duplicate Loan'
				: 'Create Loan'
	);

	onMount(async () => {
		const duplicateParam = $page.url.searchParams.get('duplicate');
		if (duplicateParam) {
			try {
				duplicateData = JSON.parse(atob(decodeURIComponent(duplicateParam))) as DuplicateLoanData;
				showRequestForm = false;
			} catch (error) {
				console.error('Failed to parse duplicate loan data', error);
			}
		}

		if (!showRequestForm) {
			try {
				const options = await loadPartyOptions();
				investors = options.investors;
				borrowers = options.borrowers;
			} catch (error) {
				console.error('Failed to load form data', error);
			}
		}
		loading = false;
	});
</script>

<svelte:head><title>{pageTitle}</title></svelte:head>

<DashboardPage class="max-w-4xl">
	{#if SHOW_LOAN_REQUESTS_UI && data.hasRequestTargets && data.isAdminWorkspace && !duplicateData}
		<div class="mb-4 flex flex-wrap gap-2">
			<Button
				variant={showRequestForm ? 'default' : 'outline'}
				class="min-h-11"
				onclick={() => (showRequestForm = true)}
			>
				Request a loan
			</Button>
			<Button
				variant={!showRequestForm ? 'default' : 'outline'}
				class="min-h-11"
				onclick={() => (showRequestForm = false)}
			>
				Add loan
			</Button>
		</div>
	{/if}

	{#if loading}
		<FormPageSkeleton sections={2} />
	{:else if showRequestForm}
		<LoanRequestForm onCancel={() => history.back()} />
	{:else}
		<LoanForm {investors} {borrowers} {preselectedInvestorId} {duplicateData} />
	{/if}
</DashboardPage>