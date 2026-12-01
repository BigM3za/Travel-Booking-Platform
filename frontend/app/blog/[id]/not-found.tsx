// Owner: Member 8. A post that doesn't exist, isn't published yet or was hidden by an admin (GEN-10).
import { PageContainer } from '@/components/layout/page';
import { ButtonLink } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

export default function PostNotFound() {
  return (
    <PageContainer width="prose">
      <EmptyState
        title="Post not found"
        description="This post doesn't exist or is no longer public. If it is yours, you can still find it under My posts."
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <ButtonLink href="/blog">Browse the blog</ButtonLink>
            <ButtonLink href="/blog/mine" variant="secondary">My posts</ButtonLink>
          </div>
        }
      />
    </PageContainer>
  );
}
