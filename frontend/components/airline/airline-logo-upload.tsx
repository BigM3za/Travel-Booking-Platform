'use client';
// Owner: Member 3. FLT-01, GEN-08: upload the airline logo. One logo per airline: a new upload replaces the old one.
import { useRouter } from 'next/navigation';
import { ImageUpload } from '@/components/ui/image-upload';

export function AirlineLogoUpload({ airlineId, hasLogo }: { airlineId: string; hasLogo: boolean }) {
  const router = useRouter();
  return (
    <ImageUpload
      endpoint={`/airlines/${airlineId}/logo`}
      label={hasLogo ? 'Replace the logo' : 'Upload a logo'}
      hint="A new logo replaces the current one."
      buttonLabel="Upload logo"
      successMessage="Logo saved"
      onUploaded={() => router.refresh()}
    />
  );
}
