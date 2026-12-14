import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import client from '../api/client'
import AuthorCard from '../components/AuthorCard'
import EditionCard from '../components/EditionCard'
import EntityBadge from '../components/EntityBadge'

interface AuthorEdition {
  edition_id: number
  title: string
  subtitle?: string | null
  cover?: string | null
  reading_status?: string | null
  reading_id?: number | null
  has_copy: boolean
  copy_id?: number | null
}

interface AuthorWork {
  work_id: number
  title: string
  editions: AuthorEdition[]
}

interface AuthorData {
  author_id: number
  name: string
  given_name?: string | null
  family_name?: string | null
  birth_date?: string | null
  death_date?: string | null
  works: AuthorWork[]
}

function WorkRow({ work }: { work: AuthorWork }) {
  const navigate = useNavigate()
  return (
    <div className="card" style={{ marginBottom: '0.75rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
        <EntityBadge type="work" size="1.5rem" />
        <strong>{work.title || 'Opera senza titolo'}</strong>
      </div>
      {work.editions.length === 0 ? (
        <p style={{ margin: 0, color: '#666', fontSize: '0.85rem' }}>Nessuna edizione collegata.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          {work.editions.map((edition) => (
            <EditionCard
              key={edition.edition_id}
              variant="mini"
              onSelect={() => navigate(`/editions/${edition.edition_id}`)}
              candidate={{
                source: 'postgresql',
                record_type: 'edition',
                local_edition_id: edition.edition_id,
                title: edition.title,
                subtitle: edition.subtitle || undefined,
                covers: edition.cover ? [edition.cover] : undefined,
                user_state: (edition.has_copy || edition.reading_status)
                  ? { copies_count: edition.has_copy ? 1 : 0, reading_status: edition.reading_status }
                  : null,
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function AuthorPage() {
  const { authorId } = useParams<{ authorId: string }>()
  const navigate = useNavigate()
  const [author, setAuthor] = useState<AuthorData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const load = async () => {
      setLoading(true)
      setError(null)
      try {
        let resolvedId = authorId
        if (authorId === 'latest') {
          const { data } = await client.get('/authors/latest/reading')
          resolvedId = String(data.author_id)
          if (resolvedId !== 'latest') {
            navigate(`/authors/${resolvedId}`, { replace: true })
            return
          }
        }
        const { data } = await client.get(`/authors/${resolvedId}`)
        setAuthor(data)
      } catch (err: any) {
        setError(err.response?.data?.detail || err.message)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [authorId, navigate])

  if (loading) return <p>Caricamento autore...</p>
  if (error) return <div className="error">{error}</div>
  if (!author) return <p>Nessun dato disponibile.</p>

  return (
    <div>
      <AuthorCard author={author} />
      <h3>Opere</h3>
      {author.works.length === 0 && <p>Nessuna opera trovata per questo autore.</p>}
      {author.works.map((work) => (
        <WorkRow key={work.work_id} work={work} />
      ))}
    </div>
  )
}

export default AuthorPage
