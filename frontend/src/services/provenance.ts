import { Candidate } from './bibliographicMappers'

/**
 * Temporary provenance of a proposed field value, shown only while
 * creating/editing an edition proposal. Never persisted to the database.
 */
export type ProvenanceFamily = 'api' | 'image' | 'user' | 'popostapo'

export interface FieldOrigin {
  family: ProvenanceFamily
  detail?: string
}

export type FieldOrigins = Record<string, FieldOrigin>

export const provenanceLabels: Record<ProvenanceFamily, string> = {
  api: 'Catalogo online',
  image: 'Dalle immagini',
  user: 'Inserito da te',
  popostapo: 'Proposta POPOSTAPO',
}

export function familyForSource(source?: Candidate['source'] | string): FieldOrigin {
  switch (source) {
    case 'google_books':
      return { family: 'api', detail: 'Google Books' }
    case 'open_library':
      return { family: 'api', detail: 'Open Library' }
    case 'openai_vision':
      return { family: 'image', detail: 'Analisi delle foto' }
    case 'postgresql':
      return { family: 'api', detail: 'Catalogo locale' }
    default:
      return { family: 'user' }
  }
}

/**
 * Mark every prefilled field with the candidate's origin.
 * `values` maps field key -> current form value; only non-empty values get an origin.
 */
export function originsFromValues(origin: FieldOrigin, values: object): FieldOrigins {
  const origins: FieldOrigins = {}
  for (const [field, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      origins[field] = origin
    }
  }
  return origins
}
