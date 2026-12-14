import axios from 'axios'

// segue l'hostname della pagina: funziona sia su localhost che da telefono via IP LAN
export const IDENTITY_URL =
  import.meta.env.VITE_IDENTITY_URL || `http://${window.location.hostname}:9001`

const client = axios.create({
  baseURL: '/api',
})

export function setAuthToken(token: string | null) {
  if (token) {
    client.defaults.headers.common['Authorization'] = `Bearer ${token}`
    localStorage.setItem('popostapo_token', token)
  } else {
    delete client.defaults.headers.common['Authorization']
    localStorage.removeItem('popostapo_token')
  }
}

export function loadAuthToken(): string | null {
  return localStorage.getItem('popostapo_token')
}

// esce da books E dalla sessione condivisa: la pagina identity con ?logout=1
// cancella il suo access token e il cookie di refresh, poi torna su /login
export function logout() {
  setAuthToken(null)
  const returnTo = `${window.location.origin}/login`
  window.location.href = `${IDENTITY_URL}/?logout=1&return_to=${encodeURIComponent(returnTo)}`
}

// il servizio identity restituisce il token nel fragment #token=... su qualunque pagina
const hashToken = new URLSearchParams(window.location.hash.slice(1)).get('token')
if (hashToken) {
  setAuthToken(hashToken)
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
} else {
  const token = loadAuthToken()
  if (token) {
    setAuthToken(token)
  }
}

// token scaduto/invalido (401) o assente (422 senza Authorization) -> passa per la
// pagina identity condivisa che lo rinnova (cookie di refresh) e rimbalza qui col token
client.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status
    const noToken = !loadAuthToken()
    if (status === 401 || (status === 422 && noToken)) {
      setAuthToken(null)
      window.location.href = `${IDENTITY_URL}/?return_to=${encodeURIComponent(window.location.href)}`
    }
    return Promise.reject(error)
  },
)

export default client
