<script lang="ts">
	import ResponsiveModal from '$lib/components/common/ResponsiveModal.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Label } from '$lib/components/ui/label';
	import { Input } from '$lib/components/ui/input';
	import { toast } from '$lib/toast';

	const PRESETS = [
		'Amount too high',
		'Need more details',
		'Not available right now'
	];

	interface Props {
		open: boolean;
		onOpenChange: (open: boolean) => void;
		requestId: number;
		version: number;
		onRejected?: () => void | Promise<void>;
	}

	let { open, onOpenChange, requestId, version, onRejected }: Props = $props();

	let reason = $state('');
	let isSubmitting = $state(false);

	$effect(() => {
		if (!open) reason = '';
	});

	async function submit() {
		const text = reason.trim();
		if (!text) {
			toast.error('Add a reason.');
			return;
		}
		isSubmitting = true;
		try {
			const response = await fetch(`/api/loan-requests/${requestId}/reject`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ reason: text, version })
			});
			const payload = await response.json();
			if (!response.ok) {
				toast.error(payload.error ?? 'Reject failed.');
				return;
			}
			toast.success('Request rejected.');
			onOpenChange(false);
			await onRejected?.();
		} catch {
			toast.error('Reject failed.');
		} finally {
			isSubmitting = false;
		}
	}
</script>

<ResponsiveModal {open} {onOpenChange} title="Reject request" contentClass="sm:max-w-md">
	<div class="space-y-4">
		<div class="flex flex-wrap gap-2">
			{#each PRESETS as preset (preset)}
				<Button
					type="button"
					variant="outline"
					size="sm"
					class="touch-target min-h-10"
					onclick={() => (reason = preset)}
				>
					{preset}
				</Button>
			{/each}
		</div>
		<div class="space-y-2">
			<Label for="reject-reason">Reason</Label>
			<Input id="reject-reason" bind:value={reason} class="min-h-11" />
		</div>
	</div>
	{#snippet footer()}
		<div class="flex w-full flex-col gap-2 pb-safe sm:flex-row sm:justify-end">
			<Button
				type="button"
				variant="outline"
				class="min-h-11 w-full sm:w-auto"
				onclick={() => onOpenChange(false)}
			>
				Cancel
			</Button>
			<Button
				type="button"
				variant="destructive"
				class="min-h-11 w-full sm:w-auto"
				disabled={isSubmitting}
				onclick={submit}
			>
				{isSubmitting ? 'Rejecting...' : 'Reject'}
			</Button>
		</div>
	{/snippet}
</ResponsiveModal>