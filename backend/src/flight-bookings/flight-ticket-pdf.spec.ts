import { createFlightTicketPdf } from './flight-ticket-pdf';

describe('createFlightTicketPdf', () => {
  it('creates a valid single-page PDF with escaped content', () => {
    const pdf = createFlightTicketPdf(['Flight: (SPX101) \\ outbound']);
    const source = pdf.toString('latin1');

    expect(source.startsWith('%PDF-1.4')).toBe(true);
    expect(source).toContain('(Flight: \\(SPX101\\) \\\\ outbound) Tj');
    expect(source).toMatch(/startxref\n\d+\n%%EOF/);
  });

  it('splits long tickets into multiple indexed pages', () => {
    const pdf = createFlightTicketPdf(Array.from({ length: 50 }, (_, index) => `Line ${index + 1}`));
    const source = pdf.toString('latin1');

    expect(source).toContain('/Count 2');
    expect(source).toContain('/Kids [3 0 R 5 0 R]');
    expect(source).toContain('(Line 50) Tj');
  });
});
