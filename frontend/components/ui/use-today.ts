'use client';
// Owner: Member 1. Today's date (YYYY-MM-DD, browser zone) for date inputs: <Input type="date" min={today} />.
// It is undefined during server rendering and the first paint, because a static page is rendered at build
// time, when "today" was another day; using it there would make the server and browser HTML differ.
import { useSyncExternalStore } from 'react';
import { todayIn } from '@/lib/format/datetime';

const subscribe = () => () => {};

export function useToday(): string | undefined {
  return useSyncExternalStore(subscribe, () => todayIn(), () => undefined);
}
