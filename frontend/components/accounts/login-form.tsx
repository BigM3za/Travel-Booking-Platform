'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { FormError, FormField, SubmitButton, useApiForm } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { apiClient } from '@/lib/api/api-client';
import type { Account } from '@/lib/api/types';
import { useAuth } from '@/lib/auth/auth-provider';
import { homeAfterLogin, safeReturnTo } from '@/lib/auth/routes';

const schema = z.object({
  email: z.string().trim().max(254).pipe(z.email('Enter a valid email address')),
  password: z.string().min(1, 'Enter your password'),
});

export function LoginForm() {
  const router = useRouter();
  const returnTo = safeReturnTo(useSearchParams().get('returnTo'));
  const { signedIn } = useAuth();
  const form = useApiForm({
    schema,
    defaultValues: { email: '', password: '' },
    onSubmit: async (body) => {
      const account = await apiClient.post<Account>('/auth/login', { body });
      signedIn(account);
      router.replace(homeAfterLogin(account, returnTo));
    },
  });
  const { errors } = form.formState;
  return (
    <form onSubmit={form.submit} noValidate className="space-y-5">
      <FormError form={form} />
      <FormField label="Email" required error={errors.email?.message}>
        <Input {...form.register('email')} type="email" autoComplete="username" />
      </FormField>
      <FormField label="Password" required error={errors.password?.message}>
        <Input {...form.register('password')} type="password" autoComplete="current-password" />
      </FormField>
      <SubmitButton form={form}>Log in</SubmitButton>
      <p className="text-sm">
        New traveller?{' '}
        <Link
          className="text-primary underline"
          href={returnTo ? `/register?returnTo=${encodeURIComponent(returnTo)}` : '/register'}
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
