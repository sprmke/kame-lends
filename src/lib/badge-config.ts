import type {
  LoanStatus,
  LoanType,
  TransactionType,
  TransactionDirection,
  InterestPeriodStatus,
} from "./types";

export const loanStatusConfig: Record<
  LoanStatus,
  {
    variant: "default" | "secondary" | "destructive" | "outline";
    className?: string;
    dotColor?: string;
  }
> = {
  "Fully Funded": {
    variant: "default",
    className:
      "border-transparent bg-success-soft text-success hover:bg-success-soft",
    dotColor: "bg-success",
  },
  "Partially Funded": {
    variant: "secondary",
    className:
      "border-transparent bg-warning-soft text-warning hover:bg-warning-soft",
    dotColor: "bg-warning",
  },
  Completed: {
    variant: "default",
    className: "border-transparent bg-info-soft text-info hover:bg-info-soft",
    dotColor: "bg-info",
  },
  Overdue: {
    variant: "destructive",
    className:
      "border-transparent bg-destructive-soft text-destructive hover:bg-destructive-soft",
    dotColor: "bg-destructive",
  },
};

export const loanTypeConfig: Record<
  LoanType,
  {
    variant: "default" | "secondary" | "destructive" | "outline";
    className?: string;
  }
> = {
  "Lot Title": {
    variant: "outline",
    className:
      "border-transparent bg-primary-soft text-primary-strong hover:bg-primary-soft",
  },
  "OR/CR": {
    variant: "outline",
    className: "border-transparent bg-info-soft text-info hover:bg-info-soft",
  },
  Agent: {
    variant: "outline",
    className:
      "border-transparent bg-muted text-secondary-foreground hover:bg-muted",
  },
};

export const transactionTypeConfig: Record<
  TransactionType,
  {
    variant: "default" | "secondary" | "destructive" | "outline";
    className?: string;
  }
> = {
  Investment: {
    variant: "outline",
    className: "border-transparent bg-info-soft text-info hover:bg-info-soft",
  },
};

export const transactionDirectionConfig: Record<
  TransactionDirection,
  {
    variant: "success" | "destructive";
    className?: string;
  }
> = {
  In: {
    variant: "success",
    className:
      "border-transparent bg-success-soft text-success hover:bg-success-soft",
  },
  Out: {
    variant: "destructive",
    className:
      "border-transparent bg-destructive-soft text-destructive hover:bg-destructive-soft",
  },
};

export const interestPeriodStatusConfig: Record<
  InterestPeriodStatus,
  {
    variant: "default" | "secondary" | "destructive" | "outline";
    className?: string;
    dotColor?: string;
  }
> = {
  Pending: {
    variant: "secondary",
    className:
      "border-transparent bg-warning-soft text-warning hover:bg-warning-soft",
    dotColor: "bg-warning",
  },
  Incomplete: {
    variant: "outline",
    className:
      "border-transparent bg-primary-soft text-primary-strong hover:bg-primary-soft",
    dotColor: "bg-primary",
  },
  Completed: {
    variant: "default",
    className:
      "border-transparent bg-success-soft text-success hover:bg-success-soft",
    dotColor: "bg-success",
  },
  Overdue: {
    variant: "destructive",
    className:
      "border-transparent bg-destructive-soft text-destructive hover:bg-destructive-soft",
    dotColor: "bg-destructive",
  },
};

export function getLoanStatusBadge(status: LoanStatus) {
  return loanStatusConfig[status];
}

export function getLoanTypeBadge(type: LoanType) {
  return loanTypeConfig[type];
}

export function getTransactionTypeBadge(type: TransactionType) {
  return transactionTypeConfig[type];
}

export function getTransactionDirectionBadge(direction: TransactionDirection) {
  return transactionDirectionConfig[direction];
}

export function getInterestPeriodStatusBadge(status: InterestPeriodStatus) {
  return interestPeriodStatusConfig[status];
}
