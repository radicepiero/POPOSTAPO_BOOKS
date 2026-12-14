import { FieldOrigin, provenanceLabels } from '../services/provenance'
import { Icon, IconName } from '../utils/icons'

const familyIcon: Record<FieldOrigin['family'], IconName> = {
  api: 'srcApi',
  image: 'srcImage',
  user: 'srcUser',
  popostapo: 'srcPopostapo',
}

export default function OriginBadge({ origin }: { origin?: FieldOrigin }) {
  if (!origin) return null
  const label = origin.detail
    ? `${provenanceLabels[origin.family]} · ${origin.detail}`
    : provenanceLabels[origin.family]
  return (
    <span
      title={label}
      aria-label={label}
      style={{ display: 'inline-flex', alignItems: 'center', color: '#777', marginLeft: '0.35rem', verticalAlign: 'middle' }}
    >
      <Icon name={familyIcon[origin.family]} size={13} />
    </span>
  )
}
