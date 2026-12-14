import EntityAutocomplete from './EntityAutocomplete'
import OriginBadge from './OriginBadge'
import { Icon } from '../utils/icons'
import { FieldOrigins } from '../services/provenance'
import { Contributor } from '../services/bibliographicMappers'

export interface EditionFieldValues {
  title: string
  subtitle: string
  authors: string
  publisher: string
  year: string
  era: string
  language: string
  isbn: string
}

export interface WorkFieldValues {
  originalTitle: string
  originalSubtitle: string
  originalYear: string
  originalEra: string
  originalLanguage: string
}

export interface VariantFieldValues {
  label: string
  printingYear: string
  printingNumber: string
  series: string
  seriesNumber: string
  pages: string
  binding: string
  heightMm: string
  widthMm: string
  thicknessMm: string
  weightG: string
  color: string
  formatNote: string
  notes: string
}

export const emptyEditionFields: EditionFieldValues = {
  title: '',
  subtitle: '',
  authors: '',
  publisher: '',
  year: '',
  era: '1',
  language: '',
  isbn: '',
}

export const emptyWorkFields: WorkFieldValues = {
  originalTitle: '',
  originalSubtitle: '',
  originalYear: '',
  originalEra: '1',
  originalLanguage: '',
}

export const editionFieldLabels: Record<keyof EditionFieldValues, string> = {
  title: 'Titolo',
  subtitle: 'Sottotitolo',
  authors: 'Autori',
  publisher: 'Editore',
  year: 'Anno di pubblicazione',
  era: 'Era',
  language: 'Lingua',
  isbn: 'ISBN',
}

export const workFieldLabels: Record<keyof WorkFieldValues, string> = {
  originalTitle: 'Titolo originale',
  originalSubtitle: 'Sottotitolo originale',
  originalYear: "Anno dell'opera",
  originalEra: "Era dell'opera",
  originalLanguage: 'Lingua originale',
}

export const variantFieldLabels: Record<keyof VariantFieldValues, string> = {
  label: 'Nome variante',
  printingYear: 'Anno di stampa',
  printingNumber: 'Numero di stampa',
  series: 'Collana',
  seriesNumber: 'N. collana',
  pages: 'Pagine',
  binding: 'Rilegatura',
  heightMm: 'Altezza',
  widthMm: 'Larghezza',
  thicknessMm: 'Spessore',
  weightG: 'Peso',
  color: 'Colore',
  formatNote: 'Nota sul formato',
  notes: 'Note',
}

export const emptyVariantFields: VariantFieldValues = {
  label: '',
  printingYear: '',
  printingNumber: '',
  series: '',
  seriesNumber: '',
  pages: '',
  binding: '',
  heightMm: '',
  widthMm: '',
  thicknessMm: '',
  weightG: '',
  color: '',
  formatNote: '',
  notes: '',
}

interface Props {
  edition: EditionFieldValues
  onEditionChange: (field: keyof EditionFieldValues, value: string) => void
  origins: FieldOrigins
  editionRequired?: boolean
  variant?: VariantFieldValues
  onVariantChange?: (field: keyof VariantFieldValues, value: string) => void
  work?: WorkFieldValues
  onWorkChange?: (field: keyof WorkFieldValues, value: string) => void
  contributors?: Contributor[]
  onContributorRemove?: (contributor: Contributor) => void
}

const num = 'number'

export default function ProposalFields({ edition, onEditionChange, origins, editionRequired, variant, onVariantChange, work, onWorkChange, contributors, onContributorRemove }: Props) {
  return (
    <>
      <label>
        Titolo<OriginBadge origin={origins.title} />
        <input value={edition.title} required={editionRequired} onChange={(e) => onEditionChange('title', e.target.value)} />
      </label>
      <label>
        Sottotitolo<OriginBadge origin={origins.subtitle} />
        <input value={edition.subtitle} onChange={(e) => onEditionChange('subtitle', e.target.value)} />
      </label>
      <label>
        Autori (separati da virgola)<OriginBadge origin={origins.authors} />
        <input value={edition.authors} onChange={(e) => onEditionChange('authors', e.target.value)} />
      </label>
      {contributors && contributors.length > 0 && (
        <div style={{ fontSize: '0.85rem', color: '#555' }}>
          Altri contributori<OriginBadge origin={origins.contributors} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.25rem' }}>
            {contributors.map((contributor, index) => (
              <span key={`${contributor.name}-${index}`} style={{ background: '#eef1f4', borderRadius: '0.35rem', padding: '0.15rem 0.5rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                {contributor.name}{contributor.role ? ` · ${contributor.role}` : ''}
                {onContributorRemove && (
                  <button
                    type="button"
                    onClick={() => onContributorRemove(contributor)}
                    aria-label={`Rimuovi ${contributor.name}`}
                    title="Rimuovi contributore"
                    style={{ background: 'none', border: 'none', color: '#888', padding: 0, fontSize: '0.9rem', lineHeight: 1, cursor: 'pointer' }}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
      {work && onWorkChange && (
        <>
          <label>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              Titolo originale<OriginBadge origin={origins['work.originalTitle']} />
              <button
                type="button"
                onClick={() => {
                  onWorkChange('originalTitle', edition.title)
                  onWorkChange('originalSubtitle', edition.subtitle)
                }}
                disabled={!edition.title}
                aria-label="Copia dal titolo"
                title="Copia titolo e sottotitolo dell'edizione"
                style={{ background: 'none', border: 'none', color: '#0077cc', padding: 0, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}
              >
                <Icon name="copy" size={13} /> copia dal titolo
              </button>
            </span>
            <input value={work.originalTitle} onChange={(e) => onWorkChange('originalTitle', e.target.value)} />
          </label>
          <label>
            Sottotitolo originale<OriginBadge origin={origins['work.originalSubtitle']} />
            <input value={work.originalSubtitle} onChange={(e) => onWorkChange('originalSubtitle', e.target.value)} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto', gap: '0.5rem' }}>
            <label>
              Anno dell'opera<OriginBadge origin={origins['work.originalYear']} />
              <input type={num} value={work.originalYear} onChange={(e) => onWorkChange('originalYear', e.target.value)} />
            </label>
            <label>
              Lingua originale<OriginBadge origin={origins['work.originalLanguage']} />
              <EntityAutocomplete endpoint="/lookups/languages" value={work.originalLanguage} onChange={(value) => onWorkChange('originalLanguage', value)} />
            </label>
            <label>
              Era
              <select value={work.originalEra} onChange={(e) => onWorkChange('originalEra', e.target.value)}>
                <option value="1">d.C.</option>
                <option value="-1">a.C.</option>
              </select>
            </label>
          </div>
        </>
      )}
      <label>
        Editore<OriginBadge origin={origins.publisher} />
        <EntityAutocomplete endpoint="/lookups/publishers" value={edition.publisher} onChange={(value) => onEditionChange('publisher', value)} />
      </label>
      {variant && onVariantChange && (
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '0.5rem' }}>
          <label>
            Collana<OriginBadge origin={origins['variant.series']} />
            <EntityAutocomplete endpoint="/lookups/series" value={variant.series} onChange={(value) => onVariantChange('series', value)} />
          </label>
          <label>
            N. collana<OriginBadge origin={origins['variant.seriesNumber']} />
            <input type={num} value={variant.seriesNumber} onChange={(e) => onVariantChange('seriesNumber', e.target.value)} />
          </label>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '0.5rem' }}>
        <label>
          Anno di pubblicazione<OriginBadge origin={origins.year} />
          <input type={num} value={edition.year} onChange={(e) => onEditionChange('year', e.target.value)} />
        </label>
        <label>
          Era
          <select value={edition.era} onChange={(e) => onEditionChange('era', e.target.value)}>
            <option value="1">d.C.</option>
            <option value="-1">a.C.</option>
          </select>
        </label>
      </div>
      <label>
        Lingua<OriginBadge origin={origins.language} />
        <EntityAutocomplete endpoint="/lookups/languages" value={edition.language} onChange={(value) => onEditionChange('language', value)} />
      </label>
      <label>
        ISBN<OriginBadge origin={origins.isbn} />
        <input value={edition.isbn} onChange={(e) => onEditionChange('isbn', e.target.value)} />
      </label>

      {variant && onVariantChange && (
        <>
          <label>
            Pagine<OriginBadge origin={origins['variant.pages']} />
            <input type={num} value={variant.pages} onChange={(e) => onVariantChange('pages', e.target.value)} />
          </label>
          <label>
            Rilegatura<OriginBadge origin={origins['variant.binding']} />
            <EntityAutocomplete endpoint="/lookups/bindings" value={variant.binding} onChange={(value) => onVariantChange('binding', value)} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
            <label>
              Altezza (mm)<OriginBadge origin={origins['variant.heightMm']} />
              <input type={num} value={variant.heightMm} onChange={(e) => onVariantChange('heightMm', e.target.value)} />
            </label>
            <label>
              Larghezza (mm)<OriginBadge origin={origins['variant.widthMm']} />
              <input type={num} value={variant.widthMm} onChange={(e) => onVariantChange('widthMm', e.target.value)} />
            </label>
            <label>
              Spessore (mm)<OriginBadge origin={origins['variant.thicknessMm']} />
              <input type={num} value={variant.thicknessMm} onChange={(e) => onVariantChange('thicknessMm', e.target.value)} />
            </label>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <label>
              Peso (g)<OriginBadge origin={origins['variant.weightG']} />
              <input type={num} value={variant.weightG} onChange={(e) => onVariantChange('weightG', e.target.value)} />
            </label>
            <label>
              Colore<OriginBadge origin={origins['variant.color']} />
              <EntityAutocomplete endpoint="/lookups/colors" value={variant.color} onChange={(value) => onVariantChange('color', value)} />
            </label>
          </div>
          <label>
            Nota sul formato<OriginBadge origin={origins['variant.formatNote']} />
            <input value={variant.formatNote} onChange={(e) => onVariantChange('formatNote', e.target.value)} />
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <label>
              Anno di stampa<OriginBadge origin={origins['variant.printingYear']} />
              <input type={num} value={variant.printingYear} onChange={(e) => onVariantChange('printingYear', e.target.value)} />
            </label>
            <label>
              Numero di stampa<OriginBadge origin={origins['variant.printingNumber']} />
              <input value={variant.printingNumber} onChange={(e) => onVariantChange('printingNumber', e.target.value)} />
            </label>
          </div>
          <label>
            Note<OriginBadge origin={origins['variant.notes']} />
            <textarea value={variant.notes} onChange={(e) => onVariantChange('notes', e.target.value)} />
          </label>
        </>
      )}
    </>
  )
}
