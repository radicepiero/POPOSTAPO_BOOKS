import { Candidate } from './bibliographicMappers'
import {
  EditionFieldValues,
  VariantFieldValues,
  WorkFieldValues,
  editionFieldLabels,
  variantFieldLabels,
  workFieldLabels,
} from '../components/ProposalFields'
import { FieldOrigin, FieldOrigins } from './provenance'

const IMAGE_ORIGIN: FieldOrigin = { family: 'image', detail: 'Analisi delle foto' }

export interface ProposalDraft {
  edition: EditionFieldValues
  work: WorkFieldValues
  variant: VariantFieldValues
  origins: FieldOrigins
}

export interface VisionMergeResult extends ProposalDraft {
  applied: string[]
  skipped: string[]
  pagesRead?: number
}

const sameValue = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Merge a vision-analysis candidate into the current proposal draft.
 * Rules (agreed with the user):
 * - empty fields are filled with the photo-derived value (image origin);
 * - identical values are left alone;
 * - physical variant fields: the photos depict the actual copy, so they win —
 *   unless the field was manually edited (user origin always wins);
 * - identity fields (edition and work) are never overwritten, only reported;
 * - page count is never applied: the user enters it by hand.
 */
export function mergeVisionIntoProposal(vision: Candidate, draft: ProposalDraft): VisionMergeResult {
  const edition = { ...draft.edition }
  const work = { ...draft.work }
  const variant = { ...draft.variant }
  const origins = { ...draft.origins }
  const applied: string[] = []
  const skipped: string[] = []

  const fillOnly = (
    values: object,
    source: Record<string, string | undefined>,
    labels: Record<string, string>,
    originPrefix: string,
  ) => {
    const target = values as Record<string, string>
    for (const [key, raw] of Object.entries(source)) {
      const proposed = raw?.trim()
      if (!proposed) continue
      const label = labels[key] || key
      const current = (target[key] ?? '').trim()
      if (!current) {
        target[key] = proposed
        origins[`${originPrefix}${key}`] = IMAGE_ORIGIN
        applied.push(label)
      } else if (!sameValue(current, proposed)) {
        skipped.push(`${label}: «${current}» (foto: «${proposed}»)`)
      }
    }
  }

  fillOnly(
    edition,
    {
      title: vision.title,
      subtitle: vision.subtitle,
      authors: vision.authors?.length ? vision.authors.join(', ') : undefined,
      publisher: vision.publisher,
      year: vision.year ? String(vision.year) : undefined,
      language: vision.language,
      isbn: vision.isbn || vision.isbn13 || vision.isbn10,
    },
    editionFieldLabels,
    '',
  )
  fillOnly(
    work,
    {
      originalTitle: vision.work?.original_title,
      originalSubtitle: vision.work?.original_subtitle || undefined,
      originalYear: vision.work?.date?.year ? String(vision.work.date.year) : undefined,
      originalLanguage: vision.work?.language || undefined,
    },
    workFieldLabels,
    'work.',
  )

  const variantSource: Partial<Record<keyof VariantFieldValues, string | undefined>> = {
    series: vision.series?.[0],
    seriesNumber: vision.series_number ? String(vision.series_number) : undefined,
    binding: vision.physical_format,
    color: vision.color,
    formatNote: vision.format_note,
    printingYear: vision.printing_year ? String(vision.printing_year) : undefined,
    printingNumber: vision.printing_number,
    // pages deliberately excluded: the user enters it by hand
  }
  for (const key of Object.keys(variantSource) as (keyof VariantFieldValues)[]) {
    const proposed = variantSource[key]?.trim()
    if (!proposed) continue
    const label = variantFieldLabels[key]
    const current = variant[key].trim()
    const originKey = `variant.${key}`
    if (!current) {
      variant[key] = proposed
      origins[originKey] = IMAGE_ORIGIN
      applied.push(label)
    } else if (!sameValue(current, proposed)) {
      if (origins[originKey]?.family === 'user') {
        skipped.push(`${label}: mantenuto il tuo valore «${current}» (foto: «${proposed}»)`)
      } else {
        variant[key] = proposed
        origins[originKey] = IMAGE_ORIGIN
        applied.push(label)
      }
    }
  }

  return { edition, work, variant, origins, applied, skipped, pagesRead: vision.pages ?? undefined }
}

export function visionMergeMessage(result: VisionMergeResult): string {
  const parts: string[] = []
  if (result.applied.length) parts.push(`Integrato dalle foto: ${result.applied.join(', ')}.`)
  if (result.skipped.length) parts.push(`Non applicato: ${result.skipped.join('; ')}.`)
  if (result.pagesRead) parts.push(`Pagine lette dalle foto: ${result.pagesRead} — inserisci tu il valore se corretto.`)
  return parts.length ? parts.join(' ') : 'Analisi completata: nessun dato nuovo letto dalle foto.'
}
