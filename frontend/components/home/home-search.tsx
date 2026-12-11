'use client';
// Owner: Member 1. The home page's search card: Flights and Hotels tabs (GEN-15).
import { Tabs } from '@/components/ui/tabs';
import { FlightSearchForm } from './flight-search-form';
import { HotelSearchForm } from './hotel-search-form';

export function HomeSearch() {
  return (
    <Tabs
      label="Search"
      tabs={[
        { id: 'flights', label: 'Flights', content: <FlightSearchForm /> },
        { id: 'hotels', label: 'Hotels', content: <HotelSearchForm /> },
      ]}
    />
  );
}
