'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { z } from 'zod';
import { FormError, FormField, SubmitButton, useApiForm } from '@/components/ui/form';
import { Checkbox, Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { apiClient } from '@/lib/api/api-client';
import { loginUrl } from '@/lib/auth/routes';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(100),
  email: z.string().trim().max(254).pipe(z.email('Enter a valid email address')),
  password: z
    .string()
    .regex(/^(?=.*[a-zA-Z])(?=.*\d).{8,}$/, 'Use at least 8 characters with a letter and a number')
    .refine((value) => new TextEncoder().encode(value).length <= 72, 'Use at most 72 UTF-8 bytes'),
  acceptTerms: z.boolean().refine(Boolean, 'Accept the terms and privacy policy to register'),
});

export function RegisterForm() {
  const router = useRouter();
  const toast = useToast();
  const login = loginUrl(useSearchParams().get('returnTo'));
  const form = useApiForm({
    schema,
    defaultValues: { name: '', email: '', password: '', acceptTerms: false },
    onSubmit: async (body) => {
      await apiClient.post('/auth/register', { body });
      toast.success('Account created. You can now log in.');
      router.replace(login);
    },
  });
  const { errors } = form.formState;
  return (
    <form onSubmit={form.submit} noValidate className="space-y-5">
      <FormError form={form} />
      <FormField label="Full name" required error={errors.name?.message}>
        <Input {...form.register('name')} autoComplete="name" maxLength={100} />
      </FormField>
      <FormField label="Email" required error={errors.email?.message}>
        <Input {...form.register('email')} type="email" autoComplete="email" maxLength={254} />
      </FormField>
      <FormField
        label="Password"
        required
        hint="Use at least 8 characters, including a letter and a number."
        error={errors.password?.message}
      >
        <Input {...form.register('password')} type="password" autoComplete="new-password" />
      </FormField>
      <div>
        <Checkbox
          {...form.register('acceptTerms')}
          label="I accept the terms and privacy policy"
          required
          aria-invalid={!!errors.acceptTerms}
          aria-describedby={errors.acceptTerms ? 'consent-error' : undefined}
        />
        {errors.acceptTerms && (
          <p id="consent-error" className="text-sm text-danger">
            {errors.acceptTerms.message}
          </p>
        )}
      </div>
      <SubmitButton form={form}>Create account</SubmitButton>
      <p className="text-sm">
        Already registered?{' '}
        <Link className="text-primary underline" href={login}>
          Log in
        </Link>
      </p>
    </form>
  );
}
