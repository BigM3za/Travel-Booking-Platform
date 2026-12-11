// Owner: Member 1. PAY-04, A-67: the single platform currency of every flight and hotel price, payment and refund.
// It matches the backend's PLATFORM_CURRENCY (backend/src/common/constants.ts). It is a constant, not a setting
// fetched from the backend, so pages keep their rendering strategies and the build needs no backend.
// Itinerary budgets can use any supported currency; their forms start with this one.
export const PLATFORM_CURRENCY = 'EGP';
