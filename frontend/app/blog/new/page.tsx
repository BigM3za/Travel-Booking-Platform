// Owner: Member 8. BLG-01, BLG-08, BLG-10: write a post, save it as a draft or publish it, with tags and photos.
// SSR + Client: the server checks the login before the form is sent (travellers only, A-800; guests go to
// /login?returnTo=/blog/new); the form itself is a client component. The backend checks everything again.
import type { Metadata } from 'next';
import { PageContainer, PageHeader } from '@/components/layout/page';
import { Card } from '@/components/ui/card';
import { PostEditor } from '@/components/blog/post-editor';
import { requireRole } from '@/lib/auth/current-user';

export const metadata: Metadata = { title: 'Write a post', robots: { index: false } };

export default async function NewPostPage() {
  await requireRole('USER');
  return (
    <PageContainer width="prose">
      <PageHeader title="Write a post" description="Share a trip, a tip or a story. Save it as a draft until it is ready." />
      <Card>
        <PostEditor />
      </Card>
    </PageContainer>
  );
}
