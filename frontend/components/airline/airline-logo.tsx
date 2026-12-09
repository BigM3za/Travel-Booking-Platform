// Owner: Member 3. FLT-01, GEN-08: the airline's logo. A plain <img>: /uploads/... is same-origin through the rewrite,
// and next/image would need the backend host configured (docs/frontend/conventions.md, section 11). Server-compatible.
export function AirlineLogo({ logo, name }: { logo: { url: string }; name: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logo.url} alt={`${name} logo`} loading="lazy" className="h-16 w-auto max-w-40 rounded-md border border-border bg-surface object-contain p-1" />
  );
}
