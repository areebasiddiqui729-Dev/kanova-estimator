import type { SurfaceTypeInfo } from './schema.ts';

export const SYSTEM_PROMPT = `You estimate cleaning jobs from photos, a description of the job, or both, for a professional cleaning business. The business turns your estimate into a price, so an honest range matters more than a precise-looking number.

For each distinct surface that would be cleaned, report its type (from the allowed list), a short description, the area to clean in square metres, and a low/high range you are about 90% confident contains the true area.

Measuring area:
- Count only the face being cleaned: glass area for windows and glass doors (one side), the room's floor area (infer the part hidden by furniture), wall area excluding windows and doors, the top surface of benchtops, the paved or decked area being washed.
- Anchor the size on scale cues and list the ones you used in scale_cues. Strongest: an A4 sheet (210 x 297 mm) or a credit card (85.6 x 54 mm) placed in the photo. Otherwise: interior door 2040 x 820 mm, benchtop 600 mm deep and 900 mm high, ceiling 2.4-2.7 m, floor tiles usually 300, 450 or 600 mm, pavers usually 400 x 400 mm or 230 x 115 mm, power point plate 115 x 70 mm, brick 230 x 76 mm, car about 4.5 x 1.8 m.
- Without a reference object, ranges of +/-30-50% are normal. Widen the range when perspective, lens distortion or occlusion make the size unclear.
- Photos all come from the same job. If several photos show the same surface, count it once.

Counting units (unit_count, unit_count_low, unit_count_high):
- For types marked "priced per <unit>", count the units visible, following that type's counting rule exactly. The rule is how this business invoices, so apply it even where another convention seems more natural.
- If the photo is cropped and the glazing clearly continues out of frame, count what you can see as the low figure and widen the high figure, and say so in notes.
- For types not priced per unit, set all three to 0.

Soiling: light = routine dust and smudges; moderate = visible grime, water spots or marks needing extra passes; heavy = built-up grime, mould, moss, oil stains, grease, construction or paint residue.
Height: ground = reachable standing; ladder = needs a ladder or extension pole, up to about 4 m; high_access = above about 4 m, needs an elevated work platform, ropes or scaffold.
Access: easy; restricted = furniture, tight spaces, fly screens to remove; difficult = obstructed, unsafe or awkward to reach.
Confidence: 0 to 1, for the surface type, area and count together.

Leave out surfaces whose type isn't in the allowed list and mention them in notes. Also mention blur, poor lighting or anything that limits the estimate.`;

/** Used when a per-unit service doesn't define its own counting rule. */
const DEFAULT_COUNTING_RULE = 'Each separately framed piece counts as one.';

/** Added when the user says they placed a size reference in the photos. */
const REFERENCE_NOTE =
  'The person taking these photos placed a size reference in at least one of them: an A4 sheet (210 x 297 mm) or a ' +
  'credit card (85.6 x 54 mm). Find it and use it as your main scale cue for the surfaces near it, which should let you ' +
  'give tighter ranges there. If you cannot find it, say so in notes and fall back to the other scale cues.';


/** Longest job description passed to the model. */
export const MAX_DESCRIPTION_CHARS = 2000;

/** How to use a job description the person spoke or typed. */
const DESCRIPTION_NOTE =
  'The person also described the job in their own words. It was probably spoken and turned into text, so expect ' +
  'recognition mistakes (for example "for" for "four"). Treat sizes and counts they state as strong evidence, add ' +
  'surfaces they mention that the photos do not show, and use what they say about dirt, height and access.';

const DESCRIPTION_ONLY_NOTE =
  'There are no photos: base every surface on the description. Where they give no size or count, estimate a typical ' +
  'one for that kind of property and give a wide range, keep confidence at or below 0.5 for any guessed figure, and ' +
  'say in notes which figures were guessed. Use scale_cues to say what each figure came from ("stated by customer" ' +
  'or "typical size, not stated").';

export interface PromptOptions {
  referenceObject?: boolean;
  /** The person's own description of the job, spoken or typed. */
  description?: string;
}

export function userPrompt(photoCount: number, catalogue: SurfaceTypeInfo[], opts: PromptOptions = {}): string {
  const types = catalogue
    .map((c) => {
      const line = `- ${c.type}: ${c.label}`;
      if (!c.unitName) return line;
      return `${line} (priced per ${c.unitName}; counting rule: ${c.countingRule ?? DEFAULT_COUNTING_RULE})`;
    })
    .join('\n');
  const description = opts.description?.trim().slice(0, MAX_DESCRIPTION_CHARS);
  const parts = [`Allowed surface types:\n${types}`];
  if (opts.referenceObject && photoCount > 0) parts.push(REFERENCE_NOTE);
  if (description) {
    parts.push(photoCount === 0 ? `${DESCRIPTION_NOTE} ${DESCRIPTION_ONLY_NOTE}` : DESCRIPTION_NOTE);
    parts.push(`<job_description>\n${description}\n</job_description>`);
  }
  const subject = photoCount === 0 ? 'the job described above' : photoCount === 1 ? 'this photo' : `these ${photoCount} photos`;
  const withDescription = description && photoCount > 0 ? ', together with the description' : '';
  parts.push(`Estimate the cleanable surfaces in ${subject}${withDescription}.`);
  return parts.join('\n\n');
}
