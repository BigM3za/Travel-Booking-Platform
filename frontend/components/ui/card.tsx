// Owner: Member 1. A white panel with a border (GEN-17). Server-compatible.
//
//   <Card>
//     <CardTitle>Baggage</CardTitle>
//     <p>1 bag, 23 kg</p>
//   </Card>
import type { ComponentProps } from 'react';
import { cx } from './cx';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cx('rounded-lg border border-border bg-surface p-4 shadow-xs sm:p-5', className)} {...props} />;
}

export function CardTitle({ className, ...props }: ComponentProps<'h2'>) {
  return <h2 className={cx('text-base font-semibold', className)} {...props} />;
}
