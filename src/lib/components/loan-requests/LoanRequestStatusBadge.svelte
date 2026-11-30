<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { cn } from '$lib/utils';
	import type { LoanRequestStatus } from '$lib/loan-requests/state';

	interface Props {
		status: LoanRequestStatus | string;
		class?: string;
	}

	let { status, class: className }: Props = $props();

	const config = $derived.by(() => {
		switch (status) {
			case 'pending':
				return { label: 'Pending', variant: 'secondary' as const, className: '' };
			case 'accepted':
				return { label: 'Accepted', variant: 'default' as const, className: '' };
			case 'approved':
				return { label: 'Approved', variant: 'default' as const, className: 'bg-emerald-600' };
			case 'rejected':
				return { label: 'Rejected', variant: 'destructive' as const, className: '' };
			case 'withdrawn':
				return { label: 'Withdrawn', variant: 'outline' as const, className: '' };
			default:
				return { label: String(status), variant: 'secondary' as const, className: '' };
		}
	});
</script>

<Badge variant={config.variant} class={cn('text-[10px]', config.className, className)}>
	{config.label}
</Badge>