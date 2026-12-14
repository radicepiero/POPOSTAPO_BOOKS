import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import client from '../api/client'
import CopyFormModal from '../components/CopyFormModal'
import EditionCard from '../components/EditionCard'
import EditionImagesEditor, { EditionImageFiles, ExistingEditionImage, emptyFiles } from '../components/EditionImagesEditor'
import ProposalFields, { EditionFieldValues, VariantFieldValues, WorkFieldValues, editionFieldLabels, emptyEditionFields, emptyVariantFields, emptyWorkFields, variantFieldLabels, workFieldLabels } from '../components/ProposalFields'
import StartReadingModal from '../components/StartReadingModal'
import { AuthorReference, Candidate, Contributor, EditionVariant, mapOpenAIVisionResponse } from '../services/bibliographicMappers'
import { FieldOrigins } from '../services/provenance'
import { mergeVisionIntoProposal, visionMergeMessage } from '../services/visionMerge'
import { buttonLabels } from '../utils/labels'
import { Icon } from '../utils/icons'

interface EditionPermissions {
  can_edit: boolean
  can_delete: boolean
  own_copies: number
  own_readings: number
  other_copies: number
  other_readings: number
}

interface FieldChange {
  scope: 'edition' | 'variant'
  label: string
  from: string
  to: string
}

const toInt = (value: string) => (value.trim() ? parseInt(value, 10) : undefined)

function EditionDetail() {
  const { editionId } = useParams<{ editionId: string }>()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [edition, setEdition] = useState<Candidate & { permissions?: EditionPermissions } | null>(null)
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(() => {
    const queryVariantId = searchParams.get('variant_id')
    return queryVariantId ? Number(queryVariantId) : null
  })
  const [action, setAction] = useState<'copy' | 'reading' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [mergeNotice, setMergeNotice] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [imageFiles, setImageFiles] = useState<EditionImageFiles>(emptyFiles)
  // Contributors merged from photo analysis, pending save
  const [visionContributors, setVisionContributors] = useState<Contributor[]>([])
  // Persisted contributors the user removed in this edit session
  const [removedContributors, setRemovedContributors] = useState<Contributor[]>([])

  const [form, setForm] = useState<EditionFieldValues>(emptyEditionFields)
  const [workForm, setWorkForm] = useState<WorkFieldValues>(emptyWorkFields)
  const [variantForm, setVariantForm] = useState<VariantFieldValues>(emptyVariantFields)
  const [origins, setOrigins] = useState<FieldOrigins>({})
  const [initialForm, setInitialForm] = useState<EditionFieldValues | null>(null)
  const [initialWorkForm, setInitialWorkForm] = useState<WorkFieldValues | null>(null)
  const [initialVariantForm, setInitialVariantForm] = useState<VariantFieldValues | null>(null)
  const [pendingSave, setPendingSave] = useState<FieldChange[] | null>(null)

  const variants = useMemo(() => edition?.variants || [], [edition?.variants])
  const selectedVariant = useMemo(
    () => variants.find((variant) => variant.id === selectedVariantId) || variants.find((variant) => variant.is_default) || variants[0],
    [variants, selectedVariantId],
  )
  const existingImages = useMemo<ExistingEditionImage[]>(
    () => Object.values(selectedVariant?.images || {}).flat(),
    [selectedVariant],
  )
  // Non-author contributors, same derivation as EditionCard
  const editionContributors = useMemo<Contributor[]>(() => {
    if (!edition) return []
    const authorKeys = new Set(
      (edition.author_refs?.length
        ? edition.author_refs
        : (edition.authors || []).map((name): AuthorReference => ({ display_name: name, role: 'author' })))
        .map((author) => String(author.id || author.display_name)),
    )
    const refs: Contributor[] = (edition.contributors || [])
      .map((contributor) => ({ name: contributor.name, role: contributor.role }))
      .filter((contributor) => contributor.role && !['author', 'co_author'].includes(contributor.role) && !authorKeys.has(contributor.name))
    const legacy: Contributor[] = []
    for (const [key, role] of [['translators', 'translator'], ['illustrators', 'illustrator'], ['editors', 'editor']] as const) {
      for (const name of (edition[key] as string[] | undefined) || []) {
        if (!refs.some((ref) => ref.name === name)) legacy.push({ name, role })
      }
    }
    return [...refs, ...legacy]
  }, [edition])

  const contributorKey = (c: Contributor) => `${c.name.toLowerCase()}|${(c.role || '').toLowerCase()}`

  const displayedContributors = useMemo(() => {
    const removedKeys = new Set(removedContributors.map(contributorKey))
    return [...editionContributors, ...visionContributors].filter((c) => !removedKeys.has(contributorKey(c)))
  }, [editionContributors, visionContributors, removedContributors])

  const removeContributor = (contributor: Contributor) => {
    const key = contributorKey(contributor)
    if (visionContributors.some((c) => contributorKey(c) === key)) {
      // Not yet persisted: just drop it
      setVisionContributors((prev) => prev.filter((c) => contributorKey(c) !== key))
    } else {
      setRemovedContributors((prev) => [...prev, contributor])
    }
  }

  const applyVariantForm = (variant?: EditionVariant, editionData?: Candidate | null) => {
    const num = (value?: number | null) => (value ? String(value) : '')
    const editionRef = editionData ?? edition
    const values: VariantFieldValues = {
      label: variant?.label || '',
      printingYear: num(variant?.printing_year),
      printingNumber: variant?.printing_number || '',
      series: variant?.series || editionRef?.series?.[0] || '',
      seriesNumber: num(variant?.series_number ?? editionRef?.series_number),
      pages: num(variant?.pages),
      binding: variant?.binding || '',
      heightMm: num(variant?.height_mm),
      widthMm: num(variant?.width_mm),
      thicknessMm: num(variant?.thickness_mm),
      weightG: num(variant?.weight_g),
      color: variant?.color || '',
      formatNote: variant?.format_note || '',
      notes: variant?.notes || '',
    }
    setVariantForm(values)
    setInitialVariantForm(values)
  }

  const setEditionField = (field: keyof EditionFieldValues, value: string) => {
    setForm((current) => ({ ...current, [field]: value }))
    setOrigins((current) => ({ ...current, [field]: { family: 'user' } }))
  }

  const setVariantField = (field: keyof VariantFieldValues, value: string) => {
    setVariantForm((current) => ({ ...current, [field]: value }))
    setOrigins((current) => ({ ...current, [`variant.${field}`]: { family: 'user' } }))
  }

  const setWorkField = (field: keyof WorkFieldValues, value: string) => {
    setWorkForm((current) => ({ ...current, [field]: value }))
    setOrigins((current) => ({ ...current, [`work.${field}`]: { family: 'user' } }))
  }

  const load = async () => {
    if (!editionId) return
    setError(null)
    setPendingSave(null)
    try {
      const { data } = await client.get(`/editions/${editionId}`)
      setEdition(data)
      const queryVariantId = searchParams.get('variant_id')
      const requestedVariantId = queryVariantId ? Number(queryVariantId) : selectedVariantId
      const nextVariant = (data.variants || []).find((variant: EditionVariant) => variant.id === requestedVariantId)
        || (data.variants || []).find((variant: EditionVariant) => variant.id === data.default_variant_id)
        || data.variants?.[0]
      setSelectedVariantId(nextVariant?.id || null)
      setImageFiles(emptyFiles)
      setOrigins({})
      const editionValues: EditionFieldValues = {
        ...emptyEditionFields,
        title: data.title || '',
        subtitle: data.subtitle || '',
        authors: (data.authors || []).join(', '),
        publisher: data.publisher || '',
        year: data.year ? String(data.year) : '',
        era: String(data.publishing_era ?? 1),
        language: data.language || '',
        isbn: data.isbn || data.isbn13 || data.isbn10 || '',
      }
      setForm(editionValues)
      setInitialForm(editionValues)
      const workValues: WorkFieldValues = {
        ...emptyWorkFields,
        originalTitle: data.work?.original_title || '',
        originalSubtitle: data.work?.original_subtitle || '',
        originalYear: data.work?.date?.year ? String(data.work.date.year) : '',
        originalEra: String(data.work?.date?.era ?? 1),
        originalLanguage: data.work?.language || '',
      }
      setWorkForm(workValues)
      setInitialWorkForm(workValues)
      applyVariantForm(nextVariant, data)
    } catch (err: any) {
      setError(err.response?.data?.detail || err.message)
    }
  }

  useEffect(() => {
    load()
  }, [editionId])

  useEffect(() => {
    if (!editing) applyVariantForm(selectedVariant)
  }, [selectedVariantId, editing])

  const addToWishlist = async () => {
    if (!edition) return
    try {
      await client.post('/wishlist', {
        work_id: edition.work?.id,
        title: edition.title,
        author: (edition.authors || []).join(', ') || undefined,
      })
      navigate('/readings?status=wishlist')
    } catch (err: any) {
      setError(err.response?.data?.detail || err.message)
    }
  }

  const handleReadingSaved = () => {
    setAction(null)
    navigate('/readings')
  }

  const uploadVariantImage = async (variantId: number, file: File, kind: string, position = 0) => {
    const upload = new FormData()
    upload.append('image', file)
    upload.append('kind', kind)
    upload.append('position', String(position))
    await client.post(`/variants/${variantId}/images`, upload)
  }

  const deleteVariantImage = async (image: ExistingEditionImage) => {
    if (!selectedVariant) return
    try {
      await client.delete(`/variants/${selectedVariant.id}/images/${image.id}`)
      await load()
    } catch (err: any) {
      setError(err.response?.data?.detail || err.message)
    }
  }

  const computeChanges = (): FieldChange[] => {
    const changes: FieldChange[] = []
    if (initialForm) {
      for (const key of Object.keys(editionFieldLabels) as (keyof EditionFieldValues)[]) {
        const from = initialForm[key].trim()
        const to = form[key].trim()
        if (from !== to) changes.push({ scope: 'edition', label: editionFieldLabels[key], from, to })
      }
    }
    if (initialWorkForm) {
      for (const key of Object.keys(workFieldLabels) as (keyof WorkFieldValues)[]) {
        const from = initialWorkForm[key].trim()
        const to = workForm[key].trim()
        if (from !== to) changes.push({ scope: 'edition', label: workFieldLabels[key], from, to })
      }
    }
    if (initialVariantForm) {
      for (const key of Object.keys(variantFieldLabels) as (keyof VariantFieldValues)[]) {
        const from = initialVariantForm[key].trim()
        const to = variantForm[key].trim()
        if (from !== to) changes.push({ scope: 'variant', label: variantFieldLabels[key], from, to })
      }
    }
    return changes
  }

  const patchEdition = async () => {
    await client.patch(`/editions/${editionId}`, {
      title: form.title || undefined,
      subtitle: form.subtitle,
      authors: form.authors.split(',').map((a) => a.trim()).filter(Boolean),
      publisher: form.publisher,
      year: toInt(form.year),
      publishing_era: toInt(form.era),
      language: form.language,
      isbn: form.isbn,
      work: {
        original_title: workForm.originalTitle,
        original_subtitle: workForm.originalSubtitle,
        publication_year: toInt(workForm.originalYear),
        publishing_era: toInt(workForm.originalEra),
        original_language: workForm.originalLanguage,
      },
      // Contributors already on the edition are deduplicated server-side;
      // send only the ones merged from photo analysis this session.
      contributors: visionContributors.length
        ? visionContributors.map((c) => ({ name: c.name, role: c.role }))
        : undefined,
      contributors_remove: removedContributors.length
        ? removedContributors.map((c) => ({ name: c.name, role: c.role }))
        : undefined,
    })
  }

  const patchVariant = async (variantId: number) => {
    await client.patch(`/variants/${variantId}`, {
      label: variantForm.label || undefined,
      printing_year: toInt(variantForm.printingYear),
      printing_number: variantForm.printingNumber,
      series: variantForm.series,
      series_number: toInt(variantForm.seriesNumber),
      pages: toInt(variantForm.pages),
      binding: variantForm.binding,
      height_mm: toInt(variantForm.heightMm),
      width_mm: toInt(variantForm.widthMm),
      thickness_mm: toInt(variantForm.thicknessMm),
      weight_g: toInt(variantForm.weightG),
      color: variantForm.color,
      format_note: variantForm.formatNote,
      notes: variantForm.notes,
    })
  }

  const uploadImagesToVariant = async (variantId: number) => {
    if (imageFiles.front) await uploadVariantImage(variantId, imageFiles.front, 'front')
    if (imageFiles.back) await uploadVariantImage(variantId, imageFiles.back, 'back')
    if (imageFiles.spine) await uploadVariantImage(variantId, imageFiles.spine, 'spine')
    for (const [index, file] of imageFiles.copyright.entries()) {
      await uploadVariantImage(variantId, file, 'copyright', index)
    }
  }

  // Analyze the photos attached in the edit form and merge the extracted data
  // into the current draft (photos win on physical fields, user edits win always).
  const analyzeAndIntegrate = async () => {
    const files = [imageFiles.front, imageFiles.back, imageFiles.spine, ...imageFiles.copyright]
      .filter((file): file is File => Boolean(file))
    if (!files.length) return
    setAnalyzing(true)
    setError(null)
    setMergeNotice(null)
    try {
      const payload = new FormData()
      if (imageFiles.front) payload.append('image', imageFiles.front)
      if (imageFiles.back) payload.append('back_image', imageFiles.back)
      imageFiles.copyright.forEach((file) => payload.append('copyright_pages', file))
      if (imageFiles.spine) payload.append('spine_image', imageFiles.spine)
      // When no front photo is attached, use the catalog/saved cover as context.
      const catalogCover = selectedVariant?.covers?.[0] || edition?.covers?.[0]
      if (!imageFiles.front && catalogCover) payload.append('cover_urls', catalogCover)
      const { data } = await client.post('/editions/search/cover', payload)
      const vision = mapOpenAIVisionResponse(data)
      const merged = mergeVisionIntoProposal(vision, {
        edition: form,
        work: workForm,
        variant: variantForm,
        origins,
      })
      setForm(merged.edition)
      setWorkForm(merged.work)
      setVariantForm(merged.variant)
      setOrigins(merged.origins)

      // Contributors are chips, not form fields: merge them separately.
      // Removed ones stay removed — a new analysis must not resurrect them.
      const knownKeys = new Set(
        [...displayedContributors, ...removedContributors].map(contributorKey),
      )
      const newContributors = (vision.contributors || []).filter((c) => {
        const key = contributorKey(c)
        if (knownKeys.has(key)) return false
        knownKeys.add(key)
        return true
      })
      if (newContributors.length) setVisionContributors((prev) => [...prev, ...newContributors])

      const notice = visionMergeMessage(merged)
      setMergeNotice(newContributors.length
        ? `${notice} Contributori integrati: ${newContributors.map((c) => c.role ? `${c.name} (${c.role})` : c.name).join(', ')}.`
        : notice)
    } catch (err: any) {
      const detail = err.response?.data?.detail || err.message || 'Errore analisi immagini'
      setError(typeof detail === 'string' ? detail : JSON.stringify(detail))
    } finally {
      setAnalyzing(false)
    }
  }

  const uploadImagesToEditionDefaultVariant = async (targetEditionId: number) => {
    const { data } = await client.get(`/editions/${targetEditionId}/variants`)
    const items = Array.isArray(data) ? data : data.items || []
    const variant = items.find((item: any) => item.is_default) || items[0]
    if (variant) await uploadImagesToVariant(variant.id)
  }

  const saveChanges = async () => {
    await patchEdition()
    if (selectedVariant) {
      await patchVariant(selectedVariant.id)
      await uploadImagesToVariant(selectedVariant.id)
    }
    setPendingSave(null)
    setEditing(false)
    setVisionContributors([])
    setRemovedContributors([])
    await load()
  }

  const createDifferentVersion = async () => {
    if (!editionId) return
    setSaving(true)
    setError(null)
    try {
      const editionChanged = (pendingSave || []).some((change) => change.scope === 'edition' && change.from !== '')
      if (editionChanged) {
        // Different bibliographic identity: create a separate edition
        const resp = await client.post('/editions/confirm-candidate', {
          source: 'manual',
          record_type: 'edition',
          force_new: true,
          title: form.title || undefined,
          subtitle: form.subtitle || undefined,
          authors: form.authors.split(',').map((a) => a.trim()).filter(Boolean),
          contributors: [...editionContributors, ...visionContributors].map((c) => ({ name: c.name, role: c.role })),
          publisher: form.publisher || undefined,
          year: toInt(form.year),
          publishing_era: toInt(form.era),
          language: form.language || undefined,
          series: variantForm.series ? [variantForm.series] : undefined,
          series_number: toInt(variantForm.seriesNumber),
          isbn: form.isbn || undefined,
          pages: toInt(variantForm.pages),
          variant: {
            label: variantForm.label || undefined,
            printing_year: toInt(variantForm.printingYear),
            printing_number: variantForm.printingNumber || undefined,
            series: variantForm.series || undefined,
            series_number: toInt(variantForm.seriesNumber),
            pages: toInt(variantForm.pages),
            binding: variantForm.binding || undefined,
            height_mm: toInt(variantForm.heightMm),
            width_mm: toInt(variantForm.widthMm),
            thickness_mm: toInt(variantForm.thicknessMm),
            weight_g: toInt(variantForm.weightG),
            color: variantForm.color || undefined,
            format_note: variantForm.formatNote || undefined,
            notes: variantForm.notes || undefined,
          },
          work: {
            original_title: workForm.originalTitle || undefined,
            original_subtitle: workForm.originalSubtitle || undefined,
            publication_year: toInt(workForm.originalYear),
            publishing_era: toInt(workForm.originalEra),
            original_language: workForm.originalLanguage || undefined,
          },
        })
        await uploadImagesToEditionDefaultVariant(resp.data.edition_id)
        setPendingSave(null)
        setEditing(false)
        setVisionContributors([])
    setRemovedContributors([])
        navigate(`/editions/${resp.data.edition_id}`)
      } else {
        // Same edition, different physical variant
        await patchEdition()
        const label = variantForm.label && variantForm.label !== initialVariantForm?.label
          ? variantForm.label
          : `Variante ${variants.length + 1}`
        const resp = await client.post(`/editions/${editionId}/variants`, {
          label,
          printing_year: toInt(variantForm.printingYear),
          printing_number: variantForm.printingNumber || undefined,
          series: variantForm.series || undefined,
          series_number: toInt(variantForm.seriesNumber),
          pages: toInt(variantForm.pages),
          binding: variantForm.binding || undefined,
          height_mm: toInt(variantForm.heightMm),
          width_mm: toInt(variantForm.widthMm),
          thickness_mm: toInt(variantForm.thicknessMm),
          weight_g: toInt(variantForm.weightG),
          color: variantForm.color || undefined,
          format_note: variantForm.formatNote || undefined,
          notes: variantForm.notes || undefined,
        })
        const newVariantId = resp.data?.id
        if (newVariantId) await uploadImagesToVariant(newVariantId)
        setPendingSave(null)
        setEditing(false)
        setVisionContributors([])
    setRemovedContributors([])
        setSelectedVariantId(newVariantId || null)
        await load()
      }
    } catch (err: any) {
      const detail = err.response?.data?.detail
      setError(typeof detail === 'string' ? detail : err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleCorrectData = async () => {
    setSaving(true)
    setError(null)
    try {
      await saveChanges()
    } catch (err: any) {
      const detail = err.response?.data?.detail
      setError(typeof detail === 'string' ? detail : err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editionId) return
    // Filling empty fields is a plain update; overwriting existing values
    // requires the user to choose between correction and different version.
    const overwrites = computeChanges().filter((change) => change.from !== '')
    if (overwrites.length > 0) {
      setPendingSave(overwrites)
      return
    }
    setSaving(true)
    setError(null)
    try {
      await saveChanges()
    } catch (err: any) {
      const detail = err.response?.data?.detail
      setError(typeof detail === 'string' ? detail : err.message)
    } finally {
      setSaving(false)
    }
  }

  const cancelEditing = async () => {
    setEditing(false)
    setVisionContributors([])
    setRemovedContributors([])
    await load()
  }

  const handleDelete = async (force: boolean) => {
    if (!editionId) return
    setDeleting(true)
    setError(null)
    try {
      await client.delete(`/editions/${editionId}`, { params: { force } })
      navigate('/library')
    } catch (err: any) {
      const status = err.response?.status
      const data = err.response?.data
      if (status === 409 && data?.detail?.confirm_required) {
        setShowDeleteConfirm(true)
        setError(null)
      } else {
        const detail = data?.detail
        setError(typeof detail === 'string' ? detail : err.message)
      }
    } finally {
      setDeleting(false)
    }
  }

  if (error && !edition) return <div className="error">{error}</div>
  if (!edition) return <p>Caricamento edizione...</p>

  const perms = (edition.permissions || {}) as EditionPermissions
  const sourceLabel = (source?: string | null) => source === 'series' ? ' · da collana' : ''
  const variantImageUrls = selectedVariant?.images
    ? Object.values(selectedVariant.images).flat().map((image) => image.url)
    : []
  const displayedCovers = selectedVariant?.covers?.length
    ? [...selectedVariant.covers]
    : (edition.covers ? [...edition.covers] : [])
  for (const url of variantImageUrls) {
    if (!displayedCovers.includes(url)) displayedCovers.push(url)
  }
  const displayedEdition = displayedCovers.length ? { ...edition, covers: displayedCovers } : edition

  return (
    <div>
      <EditionCard candidate={displayedEdition} variant="detail" />

      {variants.length > 0 && (
        <section className="card" style={{ marginBottom: '1rem' }}>
          {variants.length > 1 && !editing && (
            <label>Variante selezionata
              <select value={selectedVariant?.id || ''} onChange={(event) => setSelectedVariantId(Number(event.target.value))}>
                {variants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {variant.label || `Variante ${variant.id}`}{variant.is_default ? ' · predefinita' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          {selectedVariant && (
            <p style={{ color: '#666', fontSize: '0.9rem' }}>
              {[
                // Hide values identical to the edition-level ones already shown on the card
                selectedVariant.pages && selectedVariant.pages !== edition.pages ? `${selectedVariant.pages} pagine` : null,
                selectedVariant.series && !(selectedVariant.series === edition.series?.[0] && (selectedVariant.series_number ?? null) === (edition.series_number ?? null))
                  ? `Collana ${selectedVariant.series}${selectedVariant.series_number ? ` n. ${selectedVariant.series_number}` : ''}`
                  : null,
                selectedVariant.binding ? `${selectedVariant.binding}${sourceLabel(selectedVariant.binding_source)}` : null,
                selectedVariant.height_mm && selectedVariant.width_mm ? `${selectedVariant.height_mm} × ${selectedVariant.width_mm}${selectedVariant.thickness_mm ? ` × ${selectedVariant.thickness_mm}` : ''} mm${sourceLabel(selectedVariant.height_source || selectedVariant.width_source)}` : null,
                selectedVariant.weight_g ? `${selectedVariant.weight_g} g` : null,
                selectedVariant.color ? `${selectedVariant.color}${sourceLabel(selectedVariant.color_source)}` : null,
                selectedVariant.format_note ? `${selectedVariant.format_note}${sourceLabel(selectedVariant.format_note_source)}` : null,
                selectedVariant.printing_year || selectedVariant.printing_number ? `Stampa ${[selectedVariant.printing_number, selectedVariant.printing_year].filter(Boolean).join(' ')}` : null,
              ].filter(Boolean).join(' · ')}
            </p>
          )}
          {selectedVariant?.notes && (
            <p style={{ color: '#666', fontSize: '0.85rem', fontStyle: 'italic' }}>{selectedVariant.notes}</p>
          )}
        </section>
      )}

      {perms.can_edit && !editing && (
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <button onClick={() => { setAction(null); setEditing(true) }} aria-label={buttonLabels.modify} title={buttonLabels.modify} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
            <Icon name="edit" size={16} />
          </button>
          {perms.can_delete && (
            <button onClick={() => setShowDeleteConfirm(true)} disabled={deleting} aria-label={buttonLabels.delete} title={buttonLabels.delete} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', background: '#b00020' }}>
              <Icon name="delete" size={16} />
            </button>
          )}
        </div>
      )}

      {editing && (
        <form onSubmit={handleSave} className="card" style={{ marginBottom: '1rem' }}>
          <h3>Modifica edizione</h3>
          <ProposalFields
            edition={form}
            onEditionChange={setEditionField}
            origins={origins}
            editionRequired
            variant={variantForm}
            onVariantChange={setVariantField}
            work={workForm}
            onWorkChange={setWorkField}
            contributors={displayedContributors}
            onContributorRemove={removeContributor}
          />
          {selectedVariant && (
            <EditionImagesEditor existingImageRecords={existingImages} onDeleteExistingImage={deleteVariantImage} onChange={setImageFiles} />
          )}
          <button
            type="button"
            onClick={analyzeAndIntegrate}
            disabled={analyzing || !(imageFiles.front || imageFiles.back || imageFiles.spine || imageFiles.copyright.length)}
            title="Legge le foto allegate e integra i dati della proposta"
            style={{ width: '100%', marginTop: '0.5rem', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
          >
            <Icon name="srcImage" size={16} /> {analyzing ? 'Analisi in corso…' : 'Analizza e integra'}
          </button>
          {mergeNotice && (
            <div style={{ background: '#e8f4fd', color: '#174a6e', padding: '0.75rem', borderRadius: '0.5rem', marginTop: '0.5rem', fontSize: '0.9rem' }}>
              {mergeNotice}
            </div>
          )}
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
            <button type="submit" disabled={saving} aria-label={buttonLabels.save} title={buttonLabels.save} style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{saving ? 'Salvataggio…' : <Icon name="save" size={18} />}</button>
            <button type="button" onClick={cancelEditing} aria-label={buttonLabels.cancel} title={buttonLabels.cancel} style={{ flex: 1, background: '#555', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="cancel" size={18} /></button>
          </div>
        </form>
      )}

      {pendingSave && (
        <div className="modal-overlay" onClick={() => setPendingSave(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3>Valori modificati</h3>
            <p>Stai correggendo i dati oppure il tuo libro è una versione diversa?</p>
            <ul style={{ fontSize: '0.85rem', color: '#555', paddingLeft: '1.2rem' }}>
              {pendingSave.map((change, index) => (
                <li key={`${change.scope}-${change.label}-${index}`}>
                  <strong>{change.label}</strong>: {change.from || '—'} → {change.to || '—'}
                </li>
              ))}
            </ul>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <button onClick={handleCorrectData} disabled={saving}>
                {saving ? 'Salvataggio…' : 'Sto correggendo i dati'}
              </button>
              <button onClick={createDifferentVersion} disabled={saving} style={{ background: '#1769aa' }}>
                {saving ? 'Salvataggio…' : 'Il mio libro è una versione diversa'}
              </button>
              <button onClick={() => setPendingSave(null)} disabled={saving} style={{ background: '#555' }}>
                Annulla
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="modal-overlay" onClick={() => setShowDeleteConfirm(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <h3>Conferma eliminazione</h3>
            <p>Vuoi cancellare questa edizione?</p>
            {(perms.own_copies > 0 || perms.own_readings > 0 || perms.other_copies > 0 || perms.other_readings > 0) && (
              <div className="error" style={{ margin: '0.5rem 0' }}>
                <strong>Verranno eliminate:</strong>
                {perms.own_copies > 0 && <div>{perms.own_copies} copie tue</div>}
                {perms.own_readings > 0 && <div>{perms.own_readings} letture tue</div>}
                {perms.other_copies > 0 && <div>{perms.other_copies} copie di altri utenti</div>}
                {perms.other_readings > 0 && <div>{perms.other_readings} letture di altri utenti</div>}
              </div>
            )}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button onClick={() => handleDelete(true)} disabled={deleting} style={{ flex: 1, background: '#b00020' }}>{deleting ? 'Eliminazione…' : 'Conferma eliminazione'}</button>
              <button onClick={() => setShowDeleteConfirm(false)} aria-label={buttonLabels.cancel} title={buttonLabels.cancel} style={{ flex: 1, background: '#555', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><Icon name="cancel" size={18} /></button>
            </div>
          </div>
        </div>
      )}

      {!editing && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
          <button onClick={() => setAction('reading')} aria-label={buttonLabels.addReading} title={buttonLabels.addReading} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Icon name="addReading" size={16} /></button>
          <button onClick={addToWishlist} aria-label={buttonLabels.addWishlist} title={buttonLabels.addWishlist} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Icon name="addWishlist" size={16} /></button>
          <button onClick={() => setAction('copy')} aria-label={buttonLabels.addCopy} title={buttonLabels.addCopy} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}><Icon name="addCopy" size={16} /></button>
        </div>
      )}
      {!editing && action === 'reading' && (
        <StartReadingModal
          editionId={Number(editionId)}
          editionVariantId={selectedVariant?.id}
          editionTitle={edition.title}
          onClose={() => setAction(null)}
          onSaved={handleReadingSaved}
        />
      )}
      {!editing && action === 'copy' && (
        <CopyFormModal
          editionId={Number(editionId)}
          editionVariantId={selectedVariant?.id}
          onClose={() => setAction(null)}
          onSaved={() => navigate('/library')}
        />
      )}
      {error && !showDeleteConfirm && <div className="error">{error}</div>}
    </div>
  )
}

export default EditionDetail
