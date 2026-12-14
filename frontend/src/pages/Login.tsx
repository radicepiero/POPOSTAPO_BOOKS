import { IDENTITY_URL, loadAuthToken, logout } from '../api/client'
import { Icon } from '../utils/icons'

function decodeClaims(token: string): { email?: string; nickname?: string } {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = part + '='.repeat((4 - (part.length % 4)) % 4)
    return JSON.parse(atob(padded))
  } catch {
    return {}
  }
}

function Login() {
  const token = loadAuthToken()
  const claims = token ? decodeClaims(token) : null

  const goToIdentity = () => {
    const returnTo = `${window.location.origin}/login`
    window.location.href = `${IDENTITY_URL}/?return_to=${encodeURIComponent(returnTo)}`
  }

  if (claims) {
    return (
      <div>
        <h2>Account</h2>
        <p>
          Accesso come <strong>{claims.nickname || claims.email}</strong>
          {claims.nickname && claims.email ? ` (${claims.email})` : ''}
        </p>
        <button
          onClick={() => (window.location.href = IDENTITY_URL + '/')}
          aria-label="Gestisci profilo"
          title="Gestisci profilo"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
        >
          <Icon name="edit" size={18} /> Gestisci profilo POPOSTAPO
        </button>
        <br />
        <button
          onClick={logout}
          aria-label="Esci"
          title="Esci"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginTop: 12 }}
        >
          <Icon name="logout" size={18} /> Esci
        </button>
      </div>
    )
  }

  return (
    <div>
      <h2>Accedi</h2>
      <p>Verrai portato alla pagina account POPOSTAPO condivisa tra le applicazioni.</p>
      <button onClick={goToIdentity} aria-label="Accedi" title="Accedi" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <Icon name="login" size={18} /> Accedi con POPOSTAPO
      </button>
    </div>
  )
}

export default Login
