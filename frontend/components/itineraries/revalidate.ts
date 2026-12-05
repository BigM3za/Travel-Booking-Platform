'use server';
// Owner: Member 7. ITN-20/21: immediately refresh public itinerary and author ISR pages after owner edits.
import { revalidatePath } from 'next/cache';
import { getCurrentUser } from '@/lib/auth/current-user';

const OBJECT_ID = /^[a-f\d]{24}$/i;

export async function revalidateItineraryPages(itineraryId: string, ownerId: string): Promise<boolean> {
  const user = await getCurrentUser();
  if (!user) return false;
  if (user.role !== 'USER' || user.id !== ownerId) return false;
  if (OBJECT_ID.test(itineraryId)) {
    revalidatePath(`/explore/${itineraryId}`);
  }
  if (OBJECT_ID.test(ownerId)) {
    revalidatePath(`/authors/${ownerId}`);
    revalidatePath('/authors/[id]', 'page');
  }
  return true;
}
