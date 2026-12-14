export interface Contributor {
  id?: number
  name: string
  role?: string
}

export interface AuthorReference {
  id?: number
  display_name: string
  role?: string
}

export interface EditionUserState {
  copies_count: number
  reading_status?: string | null
  reading_start_date?: string | null
  reading_end_date?: string | null
  rating?: number | null
}

export interface WorkSummary {
  id?: number
  original_title: string
  original_subtitle?: string | null
  date?: { year?: number; era?: number; type?: string } | null
  language?: string | null
  authors?: AuthorReference[]
  related_editions?: Candidate[]
  related_editions_count?: number
}

export interface EditionVariantImage {
  id: number
  url: string
  kind: 'front' | 'back' | 'spine' | 'copyright' | 'other'
  position: number
  is_primary: boolean
}

export interface EditionVariant {
  id: number
  edition_id: number
  label?: string
  printing_year?: number | null
  printing_number?: string | null
  series?: string | null
  series_number?: number | null
  pages?: number | null
  binding?: string | null
  binding_source?: 'variant' | 'series' | null
  height_mm?: number | null
  height_source?: 'variant' | 'series' | null
  width_mm?: number | null
  width_source?: 'variant' | 'series' | null
  thickness_mm?: number | null
  weight_g?: number | null
  color?: string | null
  color_source?: 'variant' | 'series' | null
  format_note?: string | null
  format_note_source?: 'variant' | 'series' | null
  notes?: string | null
  is_default: boolean
  images?: Record<string, EditionVariantImage[]>
  covers?: string[]
}

export interface PersonalDataWarning {
  image_role?: string
  kind?: string
  description?: string
}

export interface Candidate {
  source: 'google_books' | 'open_library' | 'postgresql' | 'openai_vision' | 'manual'
  record_type: 'volume' | 'edition'
  external_id?: string
  local_edition_id?: number

  title?: string
  subtitle?: string
  edition_name?: string[]

  authors?: string[]
  author_refs?: AuthorReference[]
  contributors?: Contributor[]
  work?: WorkSummary | null
  user_state?: EditionUserState | null
  translators?: string[]
  illustrators?: string[]
  editors?: string[]

  publishers?: string[]
  publisher?: string
  publish_date?: string
  year?: number
  publish_places?: string[]
  physical_format?: string
  print_type?: string
  color?: string
  format_note?: string
  printing_year?: number
  printing_number?: string

  isbn?: string
  isbn10?: string
  isbn13?: string
  issn?: string
  lccn?: string
  oclc?: string
  other_identifiers?: Record<string, string | string[]>

  pages?: number
  default_variant_id?: number | null
  variant_label?: string | null
  variants?: EditionVariant[]
  language?: string

  series?: string[]
  series_number?: number | null
  publishing_era?: number | null
  covers?: string[]
  images?: Record<string, string | EditionVariantImage[]>
  personal_data_warnings?: PersonalDataWarning[]
  thumbnail?: string
  preview_url?: string
  info_url?: string

  ebook_access?: string
  has_fulltext?: boolean
  average_rating?: number
  ratings_count?: number

  dimensions?: { height?: string; width?: string; thickness?: string }
  weight?: string
  warnings?: string[]

  raw?: any
}

export interface CopyItem {
  copy_id: number
  edition_id: number | null
  edition_variant_id?: number | null
  variant_label?: string | null
  work_id: number | null
  status: string
  edition?: Partial<Candidate> | null
  title?: string
  author?: string
  covers?: string[] | null
  publisher?: string | null
  pages?: number | null
  isbn?: string | null
  acquisition_date?: string
  acquisition_type_name?: string
  shelf_name?: string | null
  library_name?: string | null
  condition_note?: string | null
  acquisition_friend_id?: number | null
  friend_name?: string | null
  reading_status?: string | null
  reading_id?: number | null
}

export interface ReadingItem {
  reading_id: number
  edition_id: number
  edition_variant_id?: number | null
  variant_label?: string | null
  start_date?: string
  end_date?: string
  current_page: number
  finished: boolean
  status: 'active' | 'finished' | 'abandoned'
  status_changed_at?: string
  created_at: string
  is_inactive: boolean
  rating?: number
  is_shared: boolean
  edition?: Partial<Candidate> | null
  title: string
  subtitle?: string
  pages?: number
  authors: string[]
  publisher?: string
  last_activity?: string
  bookmark_count: number
  last_note?: string
  covers?: string[] | null
}

export function copyToCandidate(copy: CopyItem): Candidate {
  const edition = copy.edition || {}
  return {
    ...edition,
    source: 'postgresql',
    record_type: 'edition',
    local_edition_id: copy.edition_id || edition.local_edition_id,
    default_variant_id: copy.edition_variant_id || edition.default_variant_id,
    variant_label: copy.variant_label || edition.variant_label,
    title: edition.title ?? copy.title,
    authors: edition.authors ?? (copy.author ? [copy.author] : []),
    publisher: edition.publisher ?? copy.publisher ?? undefined,
    pages: copy.pages || edition.pages,
    isbn: edition.isbn ?? copy.isbn ?? undefined,
    covers: copy.covers || edition.covers,
  }
}

export function readingToCandidate(reading: ReadingItem): Candidate {
  const edition = reading.edition || {}
  return {
    ...edition,
    source: 'postgresql',
    record_type: 'edition',
    local_edition_id: reading.edition_id,
    default_variant_id: reading.edition_variant_id || edition.default_variant_id,
    variant_label: reading.variant_label || edition.variant_label,
    title: edition.title ?? reading.title,
    subtitle: edition.subtitle ?? reading.subtitle,
    authors: edition.authors ?? reading.authors,
    publisher: edition.publisher ?? reading.publisher,
    pages: reading.pages || edition.pages,
    covers: reading.covers || edition.covers,
  }
}

function asString(value: any): string | undefined {
  if (value === undefined || value === null) return undefined
  if (Array.isArray(value)) return asString(value[0])
  if (typeof value === 'number') return String(value)
  return value
}

function toNumber(value: any): number | undefined {
  if (value === undefined || value === null) return undefined
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

function extractYear(publishDate: any): number | undefined {
  const raw = asString(publishDate)
  if (!raw) return undefined
  const match = raw.match(/\b(\d{4})\b/)
  return match ? Number(match[1]) : undefined
}

function ensureStringArray(value: any): string[] {
  if (value === undefined || value === null) return []
  if (Array.isArray(value)) return value.map((v: any) => String(v ?? ''))
  return [String(value)]
}

function normalizeCoverUrl(url: string | undefined): string | undefined {
  if (!url) return undefined
  return url.replace(/^http:/, 'https:')
}

function collectGoogleCovers(imageLinks: Record<string, string> | undefined): string[] {
  if (!imageLinks) return []
  for (const size of ['extraLarge', 'large', 'medium', 'small', 'thumbnail', 'smallThumbnail']) {
    const url = normalizeCoverUrl(imageLinks[size])
    if (url) return [url]
  }
  return []
}

function parseIsbns(values: string[]): { isbn?: string; isbn10?: string; isbn13?: string } {
  if (!values || values.length === 0) return {}
  const cleaned = values.map((value) => value?.replace(/-/g, '')).filter(Boolean)
  const isbn13 = cleaned.find((value) => value.length === 13)
  const isbn10 = cleaned.find((value) => value.length === 10)
  return {
    isbn: isbn13 || isbn10,
    isbn13,
    isbn10,
  }
}

function mapIndustryIdentifiers(
  identifiers: { type?: string; identifier?: string }[] | undefined,
): { mapped: Record<string, string>; isbn10?: string; isbn13?: string } {
  const mapped: Record<string, string> = {}
  let isbn10: string | undefined
  let isbn13: string | undefined
  for (const ident of identifiers || []) {
    if (!ident?.type) continue
    mapped[ident.type] = ident.identifier || ''
    if (ident.type === 'ISBN_13') isbn13 = ident.identifier
    else if (ident.type === 'ISBN_10') isbn10 = ident.identifier
  }
  return { mapped, isbn10, isbn13 }
}

function resolveLanguage(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return asString(value[0])
  return asString(value)
}

export function mapOpenLibrarySearchResponse(data: any): Candidate[] {
  const docs = data?.docs || []
  const candidates: Candidate[] = []
  for (const work of docs) {
    const editions = work?.editions?.docs || []
    for (const edition of editions) {
      const { isbn, isbn10, isbn13 } = parseIsbns(ensureStringArray(edition?.isbn))
      const coverId = edition?.cover_i
      const coverUrl = coverId ? `https://covers.openlibrary.org/b/id/${coverId}-M.jpg` : undefined
      const language = resolveLanguage(edition?.language)
      const publishers = ensureStringArray(edition?.publisher)
      const publishPlaces = ensureStringArray(edition?.publish_place || edition?.publish_places)
      candidates.push({
        source: 'open_library',
        record_type: 'edition',
        external_id: asString(edition?.key),
        title: asString(edition?.title),
        subtitle: asString(edition?.subtitle),
        edition_name: ensureStringArray(edition?.edition_name),
        authors: ensureStringArray(edition?.author_name),
        publishers,
        publisher: publishers[0],
        publish_date: asString(edition?.publish_date),
        year: extractYear(edition?.publish_date),
        publish_places: publishPlaces,
        physical_format: asString(edition?.physical_format),
        isbn,
        isbn10,
        isbn13,
        pages: toNumber(edition?.number_of_pages),
        language,
        series: ensureStringArray(edition?.series),
        covers: coverUrl ? [coverUrl] : [],
        thumbnail: coverUrl,
        info_url: edition?.key ? `https://openlibrary.org${edition.key}` : undefined,
        ebook_access: asString(edition?.ebook_access),
        has_fulltext: Boolean(edition?.has_fulltext),
        raw: edition,
      })
    }
  }
  return candidates.slice(0, 10)
}

export function mapGoogleBooksResponse(data: any): Candidate[] {
  const items = data?.items || []
  const candidates: Candidate[] = []
  for (const item of items) {
    const volumeInfo = item?.volumeInfo || {}
    const { mapped: otherIds, isbn10: gIsbn10, isbn13: gIsbn13 } = mapIndustryIdentifiers(volumeInfo?.industryIdentifiers)
    const isbn = gIsbn13 || gIsbn10
    const covers = collectGoogleCovers(volumeInfo?.imageLinks)
    const thumbnail = normalizeCoverUrl(
      volumeInfo?.imageLinks?.thumbnail || volumeInfo?.imageLinks?.smallThumbnail,
    )
    const language = resolveLanguage(volumeInfo?.language)
    const publishers = ensureStringArray(volumeInfo?.publisher)
    candidates.push({
      source: 'google_books',
      record_type: 'volume',
      external_id: asString(item?.id),
      title: asString(volumeInfo?.title),
      subtitle: asString(volumeInfo?.subtitle),
      authors: ensureStringArray(volumeInfo?.authors),
      publishers,
      publisher: publishers[0],
      publish_date: asString(volumeInfo?.publishedDate),
      year: extractYear(volumeInfo?.publishedDate),
      print_type: asString(volumeInfo?.printType),
      isbn,
      isbn10: gIsbn10,
      isbn13: gIsbn13,
      other_identifiers: otherIds,
      pages: toNumber(volumeInfo?.pageCount),
      language,
      covers,
      thumbnail,
      preview_url: normalizeCoverUrl(volumeInfo?.previewLink),
      info_url: normalizeCoverUrl(volumeInfo?.canonicalVolumeLink || volumeInfo?.infoLink),
      average_rating: toNumber(volumeInfo?.averageRating),
      ratings_count: toNumber(volumeInfo?.ratingsCount),
      dimensions: volumeInfo?.dimensions,
      raw: item,
    })
  }
  const titlesByIsbn = new Map<string, Set<string>>()
  for (const candidate of candidates) {
    const identifier = candidate.isbn13 || candidate.isbn10
    const title = candidate.title?.trim().toLocaleLowerCase()
    if (!identifier || !title) continue
    const titles = titlesByIsbn.get(identifier) || new Set<string>()
    titles.add(title)
    titlesByIsbn.set(identifier, titles)
  }
  for (const candidate of candidates) {
    const identifier = candidate.isbn13 || candidate.isbn10
    if (identifier && (titlesByIsbn.get(identifier)?.size || 0) > 1) {
      candidate.warnings = ['Google Books associa questo ISBN a titoli diversi: verifica il libro prima di selezionarlo.']
    }
  }
  return candidates.slice(0, 10)
}

export function mapOpenAIVisionResponse(data: any): Candidate {
  const authors = ensureStringArray(data?.authors)
  const contributors: Contributor[] = (data?.contributors || [])
    .map((c: any) => ({
      name: c?.name ? String(c.name) : '',
      role: c?.role ? String(c.role) : undefined,
    }))
    .filter((c: Contributor) => c.name)
  const rawIsbn = asString(data?.isbn)?.replace(/[-\s]/g, '')
  let isbn10: string | undefined
  let isbn13: string | undefined
  if (rawIsbn) {
    if (rawIsbn.length === 13 && /^97[89]\d{10}$/.test(rawIsbn)) {
      isbn13 = rawIsbn
    } else if (/^\d{9}[\dX]$/i.test(rawIsbn)) {
      isbn10 = rawIsbn.toUpperCase()
    }
  }
  const rawWork = data?.work
  const work = rawWork && typeof rawWork === 'object' && (rawWork.original_title || rawWork.original_subtitle || rawWork.publication_year || rawWork.original_language)
    ? {
        original_title: asString(rawWork.original_title) || '',
        original_subtitle: asString(rawWork.original_subtitle) || undefined,
        date: toNumber(rawWork.publication_year) ? { year: toNumber(rawWork.publication_year), type: 'publication' as const } : undefined,
        language: asString(rawWork.original_language) || undefined,
      }
    : undefined
  return {
    source: 'openai_vision',
    record_type: 'edition',
    title: asString(data?.title),
    subtitle: asString(data?.subtitle),
    authors,
    contributors,
    work,
    publisher: asString(data?.publisher),
    year: toNumber(data?.year),
    isbn: isbn13 || isbn10,
    isbn10,
    isbn13,
    language: asString(data?.language),
    series: data?.series ? [String(data.series)] : undefined,
    series_number: toNumber(data?.series_number),
    pages: toNumber(data?.pages),
    physical_format: asString(data?.binding),
    color: asString(data?.color),
    format_note: asString(data?.format_note),
    printing_year: toNumber(data?.printing_year),
    printing_number: asString(data?.printing_number),
    covers: ensureStringArray(data?.covers),
    images: data?.images || undefined,
    personal_data_warnings: Array.isArray(data?.personal_data_warnings) ? data.personal_data_warnings : [],
    raw: data,
  }
}
