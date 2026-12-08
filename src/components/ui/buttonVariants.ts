import { cva } from 'class-variance-authority';

/**
 * Definition of button variants with class-variance-authority
 */
export const buttonVariants = cva(
  'inline-flex items-center justify-center rounded-md text-sm font-medium cursor-pointer select-none transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/85 active:bg-primary/75',
        destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/85 active:bg-destructive/75',
        outline: 'border border-border bg-transparent text-foreground hover:bg-muted/60 active:bg-muted',
        secondary: 'bg-muted text-foreground hover:bg-muted/70 active:bg-muted/60',
        ghost: 'text-foreground hover:bg-muted/60 active:bg-muted',
        link: 'underline-offset-4 text-primary hover:underline',
      },
      size: {
        default: 'h-10 py-2 px-4',
        sm: 'h-9 px-3 rounded-md',
        lg: 'h-11 px-8 rounded-md',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
); 