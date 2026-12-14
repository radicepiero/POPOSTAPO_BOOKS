---
//marp: true
---

# Roadmap attributi Edition / EditionVariant

Questo elenco raccoglie gli attributi diretti delle tabelle `editions` e `edition_variants` che possono essere esposti nell’interfaccia utente.  
Ogni riga descrive:

- ** dove** viene mostrato/modificato;
- ** come viene presentata la proposta** all’utente;
- ** cosa fa il processo di normalizzazione in background** dopo il salvataggio.

> Modello di lavoro: l’utente modifica una **proposta precompilata** costruita dal frontend e dal backend usando API, immagini e inferenze POPOSTAPO. Finché non viene salvata, la proposta e le sue provenienze sono temporanee; il salvataggio crea o aggiorna una risorsa confermata dall’utente.
>
> Esistono **due livelli di background**:
> 1. **Normalizzazione dei dati testuali** (cataloghi esterni, ISBN, autorità bibliografiche).
> 2. **Elaborazione dalle immagini** (OCR/AI vision su copertina, retro, dorso, pagine editoriali), che può confermare, correggere o arricchire la proposta.

---

## `editions`

| Stato | Attributo | UI | Proposta utente | Background |
|-------|-----------|----|-----------------|------------|
| `[x]` | Titolo | card + form | campo testo precompilato | pulizia, maiuscole, normalizzazione spazi; confronto con OCR copertina |
| `[x]` | Sottotitolo | card + form | campo testo precompilato | stessa operazione di pulizia |
| `[x]` | Editore | card + form | campo testo con autocompletamento/creazione implicita | match fuzzy con `publishers`; verifica da logo/dorso/retro immagini; creazione se mancante |
| `[x]` | Anno di pubblicazione | card + form | numero intero | validazione range, confronto con fonti esterne e colophon da immagini |
| `[x]` | Era (C.E./B.C.E.) | form | default C.E., modificabile | normalizzazione su convenzioni storiche |
| `[x]` | Lingua | card + form | select/autocomplete da codici lingua | match con `languages` |
| `[x]` | Collana | card + form | campo testo con autocomplete | match fuzzy con `series`; verifica da dorso/copertina; creazione se mancante |
| `[x]` | Numero collana | card + form | numero intero | associato alla collana selezionata |
| `[x]` | ISBN-10 / ISBN-13 | card + form | uno o due campi, canonicalizzati | validazione check-digit, cross-check, lettura barcode/retro da immagini |
| `[x]` | Pagine | card + form | numero intero precompilato quando disponibile | confronto prudente tra fonti e colophon; il valore resta modificabile dall’utente |
| `[~]` | Autori con ruoli | card + form (sola lettura nella proposta) | lista nominativa + ruolo mostrata come chips (autore, traduttore, curatore, introduzione…); ruoli composti splittati e riutilizzati da `author_roles` | match con `authors` e `author_roles`; estrazione da frontespizio/copertina; creazione ruoli se assenti |
| `[x]` | Copertine / immagini | card + editor | galleria con upload, fotocamera e ritaglio (anche su slot già riempiti) | deduplicazione per URL e per slot, normalizzazione URL, assegnazione ruoli |
| `[x]` | Opera (work) collegata | card + form | campi opera nel form (titolo/sottotitolo originali, anno, lingua); badge/link sulla card solo quando differisce dall'edizione | match con `works` (titolo + autore), fill dei campi mancanti, link `editions_works`; lingua originale dedotta dal titolo |

---

## `edition_variants`

| Stato | Attributo | UI | Proposta utente | Background |
|-------|-----------|----|-----------------|------------|
| `[x]` | Etichetta variante | selettore | auto-generata (“Variante principale”, “Variante N”), non modificabile nel form | accettazione diretta |
| `[x]` | Anno di stampa | form | numero intero | confronto con anno edizione e colophon da immagini |
| `[x]` | Numero di stampa | form | testo libero | normalizzazione (es. “III”, “3ª”) |
| `[x]` | Collana (variante) | card + form (campo unico; specchiata su `editions.series_id` se vuota) | autocomplete | match con `series`; verifica da dorso/copertina; distinta da quella dell’edizione se necessario |
| `[x]` | Numero collana (variante) | card + form | numero intero | associato alla collana variante |
| `[x]` | Pagine | card + form | numero intero, eventualmente diverso da quello dell’edizione | confronto prudente con edizione, fonti e colophon; il valore della variante prevale quando presente |
| `[x]` | Rilegatura | card + form | select/autocomplete | match con `bindings`; verifica da visione copertina/dorso; creazione se necessario |
| `[x]` | Altezza × Larghezza × Spessore | card + form | tre campi numerici in mm | stima/estrazione da immagini se possibile; validazione, conversione unità se diversa |
| `[x]` | Peso | card + form | numero in grammi | stima/estrazione da immagini se possibile; validazione |
| `[x]` | Colore | card + form | select/autocomplete | match con `colors`; visione copertina da immagini; creazione se necessario |
| `[x]` | Nota sul formato | card + form | testo libero | conservazione come descrittivo della variante |
| `[x]` | Note generali | form | testo libero | conservazione |
| `[x]` | Immagini della variante | card + editor | galleria con upload/ritaglio | deduplicazione, assegnazione ruoli |

---

## Due livelli di background

Il background non si limita a normalizzare testi e identificativi: può anche **estrarre e verificare informazioni dalle immagini** caricate dall’utente (copertina, retro, dorso, pagine editoriali).

### Livello 1 — Normalizzazione dei dati testuali

Origine delle proposte:

- cataloghi esterni (Google Books, Open Library, ISBNdb);
- ISBN;
- inserimento manuale;
- dati OCR precedenti.

Attività:

- pulizia testo;
- canonicalizzazione ISBN;
- match con entità esistenti;
- creazione entità mancanti.

### Livello 2 — Elaborazione delle immagini

L’analisi visiva può fornire prove indipendenti per molti campi:

| Attributo | Cosa può estrarre l’analisi immagini |
|-----------|--------------------------------------|
| Titolo / Sottotitolo | OCR della copertina e del frontespizio |
| Autori / Ruoli | OCR del frontespizio, copertina, pagine editoriali |
| Editore | Logo o testo sul dorso/retro |
| Anno | Colophon, pagine editoriali |
| Collana / numero | Dorso, copertina |
| ISBN-10 / ISBN-13 | Retro copertina, pagine editoriali (barcode + testo) |
| Pagine | Può leggere il totale dal colophon o da altre pagine editoriali e presentarlo come proposta modificabile |
| Rilegatura | Visione della copertina e del dorso |
| Dimensioni | Stima dalla foto se nota la scala, oppure confronto con database dimensioni |
| Colore | Visione della copertina |
| Formato / note | Aspetto fisico, tipo di carta, brossura/rilegatura |

### Conciliazione tra i due livelli

Per ogni campo il background confronta:

1. la proposta testuale;
2. la proposta derivata dalle immagini;
3. i dati già presenti nel catalogo.

Risultati possibili:

- **Convergenza**: le fonti concordano → il sistema evidenzia una proposta più affidabile, che resta da confermare.
- **Divergenza**:
  - se una fonte è chiaramente più affidabile (es. ISBN da barcode vs. OCR errato), la presenta come proposta principale;
  - se non c’è una scelta sicura, presenta le alternative senza effettuare una scelta definitiva.
- **Assenza di fonti**: il campo rimane vuoto oppure può essere compilato direttamente dall’utente.

La conferma non deriva dalla convergenza automatica: avviene quando l’utente salva la risorsa.

---

## Provenienza durante la proposta

La provenienza serve durante la **creazione o modifica** di un’edizione o variante, per permettere all’utente di valutare i valori proposti. Sono previste quattro famiglie visive:

| Icona/famiglia | Origini raggruppate | Dettaglio contestuale |
|----------------|---------------------|-----------------------|
| **API/cataloghi** | Google Books, Open Library | Il tooltip o dettaglio indica il servizio specifico |
| **Immagini** | pagine editoriali interne, fronte, retro, dorso | Il dettaglio indica l’immagine dalla quale è stato ricavato il valore |
| **Utente** | valore digitato o modificato direttamente | Indica che il valore prevale sulle proposte automatiche |
| **POPOSTAPO** | valore ottenuto tramite elaborazione diretta o indiretta, induzione, probabilità, calcolo o convenzione | Indica che il valore non è stato semplicemente letto da una fonte (es. spessore stimato dalle pagine o formato tipico dell’editore) |

Le icone sono informazioni transitorie del form di proposta, non elementi permanenti della card dopo il salvataggio.

### Conferma e persistenza

- Prima del salvataggio, ogni campo può conservare temporaneamente valore, origine, dettaglio della fonte ed eventuali alternative.
- Quando l’utente modifica direttamente un campo, questo assume provenienza visiva **Utente**.
- Quando l’utente salva, tutti i valori scelti diventano dati confermati dall’utente; nella visualizzazione ordinaria non è più necessario mostrare le icone di provenienza.
- I candidati sorgente e le alternative possono rimanere in un oggetto temporaneo lato client e non devono necessariamente essere registrati nel database.
- Nel database vengono salvati i valori finali della risorsa e le immagini effettivamente caricate; non è richiesta una cronologia per campo.
- Un’elaborazione successiva non sovrascrive silenziosamente la risorsa confermata: se individua valori diversi, invia all’utente un’apposita richiesta di modifica.

Questo modello riduce la complessità persistente e mantiene la provenienza dove è realmente utile: nel momento della decisione.

### Aggiornamento o nuova variante

Quando una proposta parte da una risorsa esistente, al salvataggio il sistema distingue questi casi:

1. Se la proposta compila soltanto campi inizialmente vuoti, assume per impostazione predefinita **Aggiorna la risorsa esistente** (senza chiedere).
2. Se modifica valori già presenti, mostra un pop-up con due scelte:
   - **Sto correggendo i dati** → PATCH edizione + variante;
   - **Il mio libro è una versione diversa** → nuova variante se cambiano solo attributi variante, nuova edizione (`force_new` su `confirm-candidate`) se cambiano i campi identità.
3. Il pop-up riassume i valori cambiati, così l’utente decide conoscendo le differenze.
4. I campi propri dell’edizione (titolo, editore, ISBN, lingua ecc.) non diventano automaticamente differenze di variante: vengono aggiornati sull’edizione oppure, quando alterano la sua identità bibliografica, richiedono un flusso distinto per una nuova edizione.
5. La scelta dell’utente produce direttamente una risorsa confermata; non viene salvata una proposta intermedia.

---

## Quando eseguire il background

Entrambi i livelli possono agire in momenti diversi del flusso: **contestualmente** (durante ricerca, scelta o modifica) o **successivamente** (dopo il salvataggio).

### Livello 1 — Normalizzazione dati testuali

| Momento | Cosa fa | Esempio |
|---------|---------|---------|
| **Contestuale** | Valida e arricchisce in tempo reale | Ricerca ISBN restituisce candidati normalizzati; autocomplete editore mostra entità esistenti; al salvataggio canonicalizza ISBN e verifica vincoli |
| **Successivo** | Elaborazione più pesante o cross-check | Cross-check ISBN-10/ISBN-13; match con autorità esterne (VIAF, Wikidata); merge di publisher/autori duplicati |

### Livello 2 — Elaborazione immagini

| Momento | Cosa fa | Esempio |
|---------|---------|---------|
| **Contestuale** | Genera proposte o evidenzia discrepanze mentre l’utente è ancora in modifica | “Analizza libro dalle foto” crea il candidato POPOSTAPO prima del salvataggio; evidenzia “L’ISBN letto dal barcode è diverso da quello di Google Books” |
| **Successivo** | Elaborazione accurata sulle immagini definitive caricate | OCR completo del colophon; lettura barcode ISBN; stima dimensioni; classificazione colore/rilegatura; confronto con altre varianti |

### Considerazioni pratiche

- Le immagini definitive sono disponibili solo **dopo il salvataggio**, quando vengono caricate su `edition_variant_images`.
- L’analisi contestuale deve quindi lavorare su **anteprime temporanee** o su immagini caricate prima della conferma.
- L’analisi successiva può essere più lenta e affidabile perché usa le immagini definitive e non blocca l’utente.

### Modello ibrido consigliato

1. **Durante la proposta**: analisi rapida delle immagini disponibili per generare/suggerire valori e segnalare discrepanze evidenti.
2. **Al salvataggio**: validazione dei dati testuali e salvataggio delle immagini.
3. **Dopo il salvataggio**: processo asincrono di normalizzazione/verifica che usa anche le immagini definitive.

---

## Meccanismo generale di normalizzazione

Per tutti i campi che fanno riferimento a entità esterne (editore, collana, rilegatura, colore, lingua, autore, opera), l’utente vede un campo semplice:

```
Editore: [Adelphi              ]
```

Il processo in background esegue i seguenti passaggi:

1. **Ricerca fuzzy** nella tabella corrispondente.
2. Se la corrispondenza è univoca e affidabile, **collega l’entità esistente**.
3. Se non esiste, **crea una nuova entità** con stato `proposed`.
4. Se esistono candidati ambigui, **lascia la proposta in stato `proposed`** e la sottopone a revisione privilegiata.

Lo stesso vale per:

- `publishers` → editore
- `series` → collana
- `bindings` → rilegatura
- `colors` → colore
- `languages` → lingua
- `authors` + `author_roles` → autori e ruoli
- `works` → opera

---

## Ordine consigliato di integrazione

1. **Collana e numero collana** su edizione e variante — utile per distinguere edizioni e varianti.
2. **Autori con ruoli** — fondamentale per traduttori, curatori, introduzioni.
3. **Rilegatura, dimensioni, peso, colore** — distingue chiaramente varianti fisiche.
4. **Collegamento all’opera (work)** — collega l’edizione all’opera sottostante.
5. **Era e nota sul formato** — meno urgenti, utili per dati storici o particolarità.

---

## Convenzioni

- Gli attributi già implementati sono marcati `[x]`.
- Gli attributi da implementare sono marcati `[ ]`.
- Aggiornare questo file man mano che i campi vengono integrati.

---

## Sistema di presentazione candidati

### Fonti supportate

Il sistema riceve candidati da più fonti, tutti mappati sul tipo comune `Candidate`:

| Fonte | Identificativo | Descrizione |
|-------|----------------|-------------|
| `google_books` | `external_id` | Dati da Google Books API |
| `open_library` | `external_id` | Dati da Open Library API |
| `openai_vision` | generato localmente | Candidato creato analizzando le immagini caricate dall’utente |
| `postgresql` | `local_edition_id` | Edizioni già presenti nel catalogo locale |
| `manual` | — | Dati inseriti a mano dall’utente |

### Fasi del flusso di ricerca

1. **Raccolta** — l’utente inserisce un ISBN, un titolo/autore o carica delle foto.
2. **Ricerca parallela** — il frontend interroga i backend corrispondenti (`/editions/search/local`, `/editions/search/google`, `/editions/search/openlibrary`, oppure l’endpoint di analisi immagini).
3. **Mappatura** — ogni risposta viene convertita in uno o più `Candidate` con la stessa struttura.
4. **Espansione varianti** — i candidati che contengono già un array `variants` vengono esplosi in tanti candidati quante sono le varianti, ognuno con i propri attributi fisici (anno, pagine, formato, copertina, dimensioni, peso).
5. **Deduplicazione** — vengono rimossi candidati con stesso ISBN o stessa chiave testuale già visti.
6. **Raggruppamento per edizione** — i candidati vengono raggruppati usando:
   - **ISBN canonicalizzato** (`isbn10To13`), se disponibile;
   - **logica fuzzy** altrimenti: titolo normalizzato, autori ordinati, editore, lingua.
7. **Ordinamento** — i gruppi vengono ordinati per punteggio; i candidati locali (`postgresql`) hanno un forte boost, seguiti dai candidati con corrispondenza ISBN esatta.
8. **Ordinamento interno delle varianti** — all’interno di ogni gruppo la variante più **generica** (meno attributi distintivi) viene messa per prima.
9. **Presentazione** — l’utente vede un’edizione con sotto le sue varianti; ogni variante ha il proprio controllo di selezione.

### Selezione

| Tipo di candidato | Azione su selezione |
|-------------------|---------------------|
| **Locale** (`postgresql`) | Navigazione a `/editions/{edition_id}?variant_id={variant_id}`; la variante è preselezionata per copia/lettura |
| **Esterno** (`google_books`, `open_library`, `openai_vision`, `manual`) | Apertura del form “Conferma e modifica dati” con i campi precompilati |

### Salvataggio e immagini

- La conferma crea/aggiorna l’edizione e la variante principale tramite `POST /editions/confirm-candidate`; il payload include il sotto-oggetto `variant` e la mappa `images` ruolo→URL.
- Le foto inviate ad `/editions/search/cover` sono già sul server: il candidato vision le porta in `images`, che il backend persiste una sola volta con i ruoli corretti (`front`, `back`, `spine`, `copyright`).
- Il frontend ricarica su `/variants/{variant_id}/images` solo i file **non** già analizzati (es. allegati dopo l’analisi o da un candidato diverso).
- La fusione delle immagini sulla variante predefinita deduplica per URL e non crea mai un secondo `front`/`back`/`spine`.

### Modello mentale

L’utente non deve scegliere tra “nuova edizione”, “nuova variante” o “correzione” a priori. Sceglie semplicemente:

- **Usa questa** — corrispondenza trovata, collega copia/lettura.
- **Modifica** — il mio libro è diverso; al salvataggio il sistema distingue automaticamente aggiornamento, nuova variante o nuova edizione (vedi *Aggiornamento o nuova variante*).

---

## Stato implementazione (2026-10)

Realizzato:

- **Form unificato** (`ProposalFields`) usato sia in conferma (Scan) sia in modifica (EditionDetail); campi ordinati per affinità (identità → pubblicazione → fisico → stampa → note), senza distinzione visibile edizione/variante e senza intestazioni di gruppo.
- **Campo Collana unico** sulla variante (`edition_variants.series_id`); `editions.series_id` è uno specchio riempito automaticamente quando vuoto (`_mirror_variant_series_to_edition`, ripiego in `_enrich_edition_entities`).
- **Lookup e find-or-create**: `GET /lookups/{publishers,series,bindings,colors,languages}` + `EntityAutocomplete`; il backend risolve nomi in `*_id` su edizione e variante.
- **Provenienze temporanee** per campo (API, immagini, utente, POPOSTAPO) con badge nel solo form; mai persistite né mostrate sulla card.
- **Pop-up decisionale** al salvataggio in EditionDetail: compilare campi vuoti aggiorna direttamente; sovrascrivere chiede “Sto correggendo i dati” vs “Il mio libro è una versione diversa” → PATCH / nuova variante / nuova edizione.
- **Variante trasparente in visualizzazione**: niente titolo “Variante”, etichetta o pulsante “Aggiungi variante”; il selettore compare solo con più varianti; pagine e collana non vengono ripetute se uguali a quelle dell’edizione.
- **Contributori non-autori** mostrati come chips nella proposta e persistiti con ruolo; ruoli composti da cataloghi esterni splittati (`split_roles`); `author_roles.role/name_ita` allargati a `VARCHAR(50)`.
- **Immagini**: upload + fotocamera con fallback a file, ritaglio anche su slot esistenti, nessuna duplicazione tra foto analizzate e upload di conferma.
- **Opera (`works`) collegata**: l'analisi immagini estrae titolo/sottotitolo originali, anno di prima pubblicazione e lingua originale (dedotta dal titolo quando coincide con l'edizione); `find_or_create_work` fa match per titolo+autore e riempie solo i campi mancanti; l'opera viene creata/collegata solo quando il titolo originale è presente in modo esplicito — mai dedotto dal titolo dell'edizione; PATCH edizione può sostituire/scollegare l'opera; la card mostra il blocco opera solo quando aggiunge informazione.
- **Integrazione foto nella proposta** («Analizza e integra», in conferma e in modifica): le foto allegate vengono analizzate e fuse nel form corrente — riempiono i campi vuoti, prevalgono sui dati fisici (rilegatura, collana, formato, stampa, colore) tranne i valori inseriti dall'utente, non toccano mai identità (titolo, autori, editore, ISBN, anno) né le pagine (solo inserimento manuale); un messaggio riassume integrazioni e divergenze non applicate. Le foto analizzate sono persistite una sola volta sulla variante.
- **Diagnostica fonti**: errori Google/OpenLibrary propagati con motivo reale (es. quota 429) e log `BIBLIOGRAPHIC_REQUEST`/`BIBLIOGRAPHIC_RESPONSE` con chiave mascherata.

Ancora da fare:

- Modifica dei ruoli dei contributori nel form (oggi read-only).
- Provenienza `POPOSTAPO` attiva con valori dedotti (spessore stimato, formato tipico, …).
- Elaborazione **post-salvataggio** in background con richieste di modifica all’utente (mai sovrascrittura silenziosa).
