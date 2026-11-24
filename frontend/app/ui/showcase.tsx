'use client';
// Owner: Member 1. The interactive half of the /ui showcase (development only).
import { useState } from 'react';
import { Controller } from 'react-hook-form';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { ConfirmButton } from '@/components/ui/confirm-dialog';
import { ErrorState } from '@/components/ui/error-state';
import { errorAt, FormError, FormField, SubmitButton, useApiForm } from '@/components/ui/form';
import { ImageUpload } from '@/components/ui/image-upload';
import { Checkbox, Input, Select, Textarea } from '@/components/ui/input';
import { Modal } from '@/components/ui/modal';
import { AirportPicker, CityPicker, CountryPicker, CurrencyPicker } from '@/components/ui/pickers';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { ApiError, networkError } from '@/lib/api/errors';

const schema = z.object({
  name: z.string().min(1, 'Enter a name'),
  email: z.email({ error: 'Enter a valid email' }),
  currency: z.string().min(1, 'Choose a currency'),
  notes: z.string(),
  terms: z.boolean().refine((v) => v, 'Accept the terms'),
});

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function Showcase() {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [country, setCountry] = useState('');

  // The submit simulates what the backend answers, to show where each kind of error appears.
  const form = useApiForm({
    schema,
    defaultValues: { name: '', email: '', currency: '', notes: '', terms: false },
    onSubmit: async (values) => {
      await wait(600);
      if (values.name.toLowerCase() === 'taken') {
        throw new ApiError(400, 'VALIDATION_FAILED', 'Validation failed', {
          name: ['This name is already used'],
          phone: ['phone must be a valid phone number (a field this form does not have)'],
        });
      }
      toast.success(`Saved ${values.name}`);
    },
  });
  const { errors } = form.formState;

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Card>
        <CardTitle>Buttons</CardTitle>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="ghost">Ghost</Button>
          <Button loading>Saving</Button>
          <Button size="sm" variant="secondary">
            Small
          </Button>
        </div>
      </Card>

      <Card>
        <CardTitle>Dialogs and toasts</CardTitle>
        <div className="mt-4 flex flex-wrap gap-2">
          <ConfirmButton
            title="Delete this room?"
            description="The room and its availability are removed. This can't be undone."
            confirmLabel="Delete room"
            successMessage="Room deleted"
            onConfirm={() => wait(800)}
          >
            Delete (succeeds)
          </ConfirmButton>
          <ConfirmButton
            variant="secondary"
            title="Cancel this booking?"
            confirmLabel="Cancel booking"
            onConfirm={async () => {
              await wait(600);
              throw new ApiError(409, 'NOT_CANCELLABLE', 'This booking can no longer be cancelled');
            }}
          >
            Cancel (fails)
          </ConfirmButton>
          <Button variant="secondary" onClick={() => setModalOpen(true)}>
            Open modal
          </Button>
          <Button variant="ghost" onClick={() => toast.success('Booking confirmed')}>
            Success toast
          </Button>
          <Button variant="ghost" onClick={() => toast.error('Payment was declined')}>
            Error toast
          </Button>
        </div>
        <Modal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          title="A modal"
          description="Escape, the × button or a click outside closes it."
          footer={<Button onClick={() => setModalOpen(false)}>Done</Button>}
        >
          <p className="text-sm">Any content goes here.</p>
        </Modal>
      </Card>

      <Card>
        <CardTitle>Form with backend field errors</CardTitle>
        <p className="mt-1 text-sm text-muted">Type the name &quot;taken&quot; to see a backend validation error.</p>
        <form onSubmit={form.submit} noValidate className="mt-4 space-y-4">
          <FormError form={form} />
          <FormField label="Name" error={errorAt(errors, 'name')} required>
            <Input {...form.register('name')} autoComplete="name" />
          </FormField>
          <FormField label="Email" error={errorAt(errors, 'email')} hint="We never share it." required>
            <Input type="email" {...form.register('email')} autoComplete="email" />
          </FormField>
          <Controller
            name="currency"
            control={form.control}
            render={({ field }) => (
              <FormField label="Preferred currency" error={errorAt(errors, 'currency')} required>
                <CurrencyPicker {...field} />
              </FormField>
            )}
          />
          <FormField label="Notes" error={errorAt(errors, 'notes')}>
            <Textarea {...form.register('notes')} rows={3} />
          </FormField>
          <div>
            <Checkbox label="I accept the terms" {...form.register('terms')} aria-invalid={errors.terms ? true : undefined} />
            {errorAt(errors, 'terms') && <p className="mt-1 text-sm text-danger">{errorAt(errors, 'terms')}</p>}
          </div>
          <SubmitButton form={form}>Save</SubmitButton>
        </form>
      </Card>

      <Card>
        <CardTitle>Reference pickers (live from the backend)</CardTitle>
        <div className="mt-4 space-y-4">
          <FormField label="Country">
            <CountryPicker value={country} onChange={(event) => setCountry(event.target.value)} />
          </FormField>
          <FormField label="City (in that country)">
            <CityPicker countryCode={country} disabled={!country} placeholder="Any city" />
          </FormField>
          <FormField label="Airport">
            <AirportPicker />
          </FormField>
          <FormField label="Plain select">
            <Select defaultValue="b">
              <option value="a">Option A</option>
              <option value="b">Option B</option>
            </Select>
          </FormField>
        </div>
      </Card>

      <Card>
        <CardTitle>Image upload</CardTitle>
        <p className="mt-1 text-sm text-muted">
          The browser check runs first; this demo endpoint doesn&apos;t exist, so the backend&apos;s error is shown.
        </p>
        <ImageUpload endpoint="/ui-demo/images" label="Photo" className="mt-4" />
      </Card>

      <Card>
        <CardTitle>Tabs, alerts and errors</CardTitle>
        <Tabs
          className="mt-2"
          label="Examples"
          tabs={[
            {
              id: 'alerts',
              label: 'Alerts',
              content: (
                <div className="space-y-2">
                  <Alert tone="info">Holds expire after 10 minutes.</Alert>
                  <Alert tone="success" title="Payment received">Your booking is confirmed.</Alert>
                  <Alert tone="warning">Only 2 seats left.</Alert>
                  <Alert tone="danger" title="Payment failed">The card was declined.</Alert>
                </div>
              ),
            },
            {
              id: 'error',
              label: 'Error state',
              content: <ErrorState error={networkError()} onRetry={() => toast.info('Retrying…')} />,
            },
          ]}
        />
      </Card>
    </div>
  );
}
