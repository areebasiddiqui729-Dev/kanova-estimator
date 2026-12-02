import { describe, expect, it } from 'vitest';
import { PILOT_RATE_CARD } from '@kanova/pricing';
import { MAX_DESCRIPTION_CHARS, userPrompt } from './prompt.ts';
import { catalogueFromRateCard } from './schema.ts';

const catalogue = catalogueFromRateCard(PILOT_RATE_CARD);

describe('userPrompt', () => {
  it('asks about photos only when there is no description', () => {
    const p = userPrompt(2, catalogue);
    expect(p).toContain('these 2 photos');
    expect(p).not.toContain('<job_description>');
  });

  it('adds the description and says to use it with the photos', () => {
    const p = userPrompt(1, catalogue, { description: '  twelve windows, pretty grimy ' });
    expect(p).toContain('<job_description>\ntwelve windows, pretty grimy\n</job_description>');
    expect(p).toContain('together with the description');
    expect(p).not.toContain('There are no photos');
  });

  it('works from the description alone, with guessed figures flagged', () => {
    const p = userPrompt(0, catalogue, { description: 'Driveway about 6 by 10 metres' });
    expect(p).toContain('There are no photos');
    expect(p).toContain('the job described above');
  });

  it('ignores the size-reference note when there are no photos, and caps the description length', () => {
    const p = userPrompt(0, catalogue, { referenceObject: true, description: 'x'.repeat(MAX_DESCRIPTION_CHARS + 500) });
    expect(p).not.toContain('A4 sheet (210 x 297 mm) or a credit card');
    expect(p).toContain('x'.repeat(MAX_DESCRIPTION_CHARS) + '\n</job_description>');
  });
});
