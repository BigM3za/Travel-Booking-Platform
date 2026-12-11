// Owner: Member 8. An unknown or deactivated author (A-50): no public page.
import { PageContainer } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

export default function AuthorNotFound() {
  return (
    <PageContainer width="prose">
      <EmptyState
        title="Author not found"
        description="This traveller doesn't exist or no longer has a public page."
        action={<ButtonLink href="/blog">Browse the blog</ButtonLink>}
      />
    </PageContainer>
  );
}
