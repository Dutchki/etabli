// Les exemplaires, à l'écran : en faire un pour quelqu'un, revoir à qui on en a donné, dire à qui est celui qu'on a retrouvé.

import { confirmer, message, passerDevant, patienter, saisir, tenter } from '../commun/dialogue.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { tenir, uneSeule } from './fiche.js'
import { demander, gardien, le, poids, visionneuse } from './liens.js'
import { HAUTEUR, LARGEUR, dessin, enClair } from './marque.js'
import { nomPour } from './noms.js'

/** La marque, dessinée pour l'écran. */
const image = (ref) => { const { carres, traits, trait } = dessin(ref); return html`<svg class="co-marque-imprimee" viewBox="0 0 ${LARGEUR.toFixed(2)} ${HAUTEUR.toFixed(2)}" role="img" aria-label="La marque ${enClair(ref)}"><path d="${carres.map(([x, y, l, h]) => `M${x} ${y}h${l}v${h}h${-l}z`).join('')}"/><path d="${traits.map(([o, v]) => o + v.join(' ')).join('')}" fill="none" stroke="currentColor" stroke-width="${trait}" stroke-linecap="round" stroke-linejoin="round"/></svg><small>Sa marque, agrandie deux fois</small>` }

const MARQUES = [
  ['imprimee', 'Une petite marque imprimée', 'Un carré de 5 mm et dix chiffres, sur chaque page. Elle se relit sur un scan, une photocopie ou une photo.'],
  ['cachee', 'Une référence cachée', 'Rien ne se voit. Elle suit le fichier, et part s’il est imprimé ou refait.'],
  ['filigrane', 'Un filigrane', 'En biais sur toute la page, fondu dans l’image : pour une pièce d’identité.'],
]
const PREUVES = [
  ['signature', 'Votre signature', 'Le fichier ne peut plus changer sans que cela se voie. Acrobat préviendra qu’il ne connaît pas le signataire.'],
  ['date', 'Une date prouvée', 'Une empreinte, jamais le document, part vers des serveurs publics. La preuve se complète en quelques heures.'],
]
/** Une page n'en demande jamais autant : au-delà, le document ne répond plus. */
const PATIENCE = { patience: 60000, attendu: true }
/** Ce qui est coché au départ : les deux marques, comme la dernière fois. Le filigrane, la signature et la date tiennent au papier, pas à l'habitude. */
const depart = (avant, prudent) => ({ imprimee: avant?.imprimee ?? true, cachee: avant?.cachee ?? true, filigrane: !!prudent })
const choix = (liste, coche) => liste.map(([id, titre, dit]) => html`<label class="as-case co-choix"><input type="checkbox" name="${id}" ${coche[id] ? 'checked' : ''}><span><b>${titre}</b><small>${dit}</small></span></label>`)
const sur = (x) => x.comment !== 'ressemble'
/** Le fichier lui-même, tel qu'on l'avait donné, ou avec quelque chose à la suite. */
const tel = (x) => x.comment === 'exact' || x.comment === 'suite'

// ---------- à qui est ce fichier ? ----------
/** Pour regarder une longue liste sans attendre la fin : son début, son milieu, ses quarts, de plus en plus serré. */
function etaler(l) {
  const bits = Math.ceil(Math.log2(l.length || 1)), envers = (i) => { let j = 0; for (let k = 0; k < bits; k++) j |= ((i >> k) & 1) << (bits - 1 - k); return j }
  return Array.from({ length: 2 ** bits }, (_, i) => envers(i)).filter((i) => i < l.length).map((i) => l[i])
}
/**
 * Regarde un fichier : lui-même, ce qu'il cache, puis ses pages une à une. S'arrête dès qu'une marque dit sûrement à qui il est ;
 * avec `tout`, va au bout, et réunit ce que chaque page porte.
 * @param {{ octets: Uint8Array, type: string, nom: string }} fichier
 * @param {{ avance?: (texte: string) => void, arret?: Promise<never>, tout?: boolean }} options  `arret` : échoue, avec le code « arret », quand on veut s'arrêter
 * @returns {Promise<{ siens: object[], inconnues: object[], original: string | null, pages: number, lues: number, ratees: number[], partielles: number[], coupe: string }>}
 *   `siens` : ceux du coffre, chacun avec `page`, celle qui le dit ; `lues` : combien de pages ont été regardées ; `ratees` : celles
 *   qui ne se lisent pas ; `partielles` : trop chargées pour l'être en entier ; `coupe` : pourquoi on n'est pas allé au bout
 */
async function chercherDans({ octets, type, nom }, { avance = () => {}, arret = new Promise(() => {}), tout = false } = {}) {
  const r = { ...await gardien('identifier', { octets }), pages: 0, lues: 0, ratees: [], partielles: [], coupe: '' }
  // Le fichier exact se reconnaît sans l'ouvrir.
  if (r.siens.length && !tout) return r
  const v = visionneuse(document.body, { cache: true }), demande = (m, reponse) => Promise.race([v.demander(m, reponse, undefined, PATIENCE), arret])
  const vus = new Map(r.siens.map((x) => [x.id, x])), inconnues = new Map()
  /** Garde la meilleure preuve de chacun ; rend ceux qui sont sûrs. */
  const noter = ({ siens, inconnues: autres }, page) => {
    for (const x of siens) { const la = vus.get(x.id); if (!la || (!sur(la) && (sur(x) || x.accord > la.accord))) vus.set(x.id, { ...x, page }) }
    for (const x of autres) inconnues.set(x.ref, x)
    return siens.filter(sur)
  }
  // Un exemplaire fait d'après un autre se départage à sa marque : tant qu'il peut être l'un ou l'autre (`aussi`), on lit la suite.
  const assez = (certains) => !tout && certains.length > 0 && !certains.some((x) => x.aussi), rendre = (x, certains, page) => ({ ...r, siens: certains.map((y) => ({ ...y, page })), inconnues: x.inconnues })
  try {
    avance('ouverture')
    const { pages, images, ...porte } = await demande({ sorte: 'trouve', octets, type, nom }, 'trouve')
    r.pages = pages
    // D'abord ce que le fichier dit sans qu'on le dessine.
    const dit = await gardien('identifier', porte), connus = noter(dit, 0)
    if (assez(connus)) return rendre(dit, connus, 0)
    // Puis ses pages. Quand ses marques tracées viennent de se lire, ou pour en faire un exemplaire, il ne reste à voir que celles qui
    // ont une image ; et quelques autres, étalées, au cas où un programme aurait refait la marque d'une façon qu'on ne connaît pas.
    const toutes = Array.from({ length: pages }, (_, i) => i), courte = tout || connus.length > 0
    const liste = courte ? [...etaler(images), ...etaler(toutes.filter((n) => !images.includes(n))).slice(0, 6)] : toutes
    for (const [i, n] of liste.entries()) {
      avance(pages < 2 ? 'lecture' : courte ? `${pluriel(i, 'page vue', 'pages vues')} sur ${liste.length}` : `page ${n + 1} sur ${pages}`)
      let p
      try { p = await demande({ sorte: 'page', n, vite: tout && liste.length > 12 }, 'page') } catch (e) { if (e.code) throw e; r.ratees.push(n + 1); continue }
      if (p.partielle) r.partielles.push(n + 1)
      r.lues++
      const x = await gardien('identifier', { ...porte, lues: p.lues }), certains = noter(x, n + 1)
      if (assez(certains)) return rendre(x, certains, n + 1)
    }
  } catch (e) {
    // Ce qu'on savait déjà reste vrai ; mais on dit qu'on n'est pas allé au bout.
    if (e.code !== 'arret' && !vus.size && !r.original && !r.lues) throw e
    r.coupe = e.message
  } finally { v.retirer() }
  // D'une page à l'autre aussi, c'est le dernier fait qui parle : il porte la marque de celui dont il vient.
  const tous = [...vus.values()], l = tous.filter((x) => !tous.some((y) => y !== x && sur(y) && y.deja.includes(x.ref))), certains = l.filter(sur)
  return { ...r, siens: !tout && certains.length ? certains : l, inconnues: [...inconnues.values()] }
}

const portes = new Map()
/**
 * Ce que porte déjà un document dont on va faire un exemplaire : { siens, refs }. Ses pages sont lues pendant qu'on remplit la
 * fenêtre ; un document du coffre ne l'est qu'une fois, tant que le coffre reste ouvert. Un exemplaire sans aucune marque n'y est
 * pas : le document qu'on a donné tel quel est resté le même pour tout le monde.
 */
async function porteDeja(d, options) {
  const la = d.source && portes.get(d.source)
  if (la) return la
  const r = await chercherDans(d, { ...options, tout: true }), siens = r.siens.filter((x) => sur(x) && (x.marques.imprimee || x.marques.cachee || x.marques.filigrane)), x = { siens, refs: [...new Set([...siens.flatMap((y) => [y.ref, ...y.deja]), ...r.inconnues.map((y) => y.ref)])] }
  if (d.source && !r.coupe) portes.set(d.source, x)
  return x
}

/** Une signature se crée une fois, et reste dans le coffre. Rend ce qu'on peut en dire ; null si on renonce. */
export async function creerSignature(nom = '') {
  const r = await saisir({ titre: 'Votre signature', libelle: 'Votre nom, tel qu’elle le portera', valeur: nom, aide: 'Établi fait un certificat à ce nom, et en garde la clé dans le coffre. Personne d’autre ne s’en porte garant : seule une signature « qualifiée » vaut d’office celle de votre main.', oui: 'Créer' })
  if (!r) return null
  message('Un instant…')
  return gardien('creerSignature', { nom: r })
}

let enCreation = false
/**
 * Propose de faire un exemplaire. `chemin` : le fichier dont il vient, s'il n'est pas du coffre ; `source` : le document du coffre,
 * sinon ; `prudent` : une pièce d'identité, à filigraner ; `reste` : combien d'autres attendent leur tour.
 * @param {{ nom: string, type: string, octets: Uint8Array, chemin?: string, source?: string, pour?: string, prudent?: boolean, reste?: number }} d
 * @param {{ rafraichir: () => Promise<void>, fini?: () => void }} suites  `fini` : la fenêtre est fermée, exemplaire fait ou non
 */
export async function faireExemplaire(d, { rafraichir, fini = () => {} }) {
  if (enCreation) return // un double clic
  enCreation = true
  const v = visionneuse(document.body, { cache: true }), fait = patienter()
  let p, vu
  try {
    p = await gardien('preparerExemplaire')
    vu = await v.demander({ sorte: 'examiner', octets: d.octets, type: d.type, nom: d.nom }, 'examine', undefined, PATIENCE)
  } catch (e) { enCreation = false; v.retirer(); fini(); throw e } finally { fait() }
  // D'après l'exemplaire de quelqu'un ? Celui-ci porterait les deux marques : mieux vaut le savoir avant.
  let avancee = 'un instant', direVerif = () => {}, lacher
  const arret = new Promise((_ok, ko) => { lacher = () => ko(Object.assign(new Error('Fermée.'), { code: 'arret' })) })
  arret.catch(() => {})
  const porte = porteDeja(d, { arret, avance: (t) => { avancee = t; direVerif() } }).catch(() => ({ siens: [], refs: [] }))
  const f = document.createElement('dialog'), coche = depart(p.marques, d.prudent)
  f.className = 'as-fenetre et-question co-exemplaire'
  f.setAttribute('aria-labelledby', 'co-exemplaire')
  poser(f, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <form class="as-fenetre__corps" autocomplete="off"><h2 id="co-exemplaire" class="as-titre as-titre--section-ecran">Un exemplaire pour quelqu’un</h2>
      <p>${d.nom}, ${pluriel(vu.pages, 'page')}. Le coffre retiendra à qui il est : s’il reparaît, vous le saurez.${d.reste > 0 && ` Encore ${pluriel(d.reste, 'document')} ensuite.`}</p>
      <label class="as-champ"><span class="as-champ__libelle">Pour qui</span><input class="as-champ__saisie" name="pour" value="${d.pour ?? ''}" list="co-gens" required maxlength="120"><datalist id="co-gens">${p.pour.map((x) => html`<option value="${x}"></option>`)}</datalist></label>
      <div class="co-deux"><fieldset class="co-marques"><legend class="as-champ__libelle">Ce qui le distingue</legend>${choix(MARQUES, coche)}
          <p class="co-etat" id="co-pareils">Sans marque ni référence, deux exemplaires du même document ne se distinguent pas.</p></fieldset>
        <fieldset class="co-marques"><legend class="as-champ__libelle">Ce qui le prouve</legend>${choix(PREUVES, coche)}
          <p class="co-apercu" id="co-apercu">${image(p.ref)}</p></fieldset></div>
      ${vu.signe && html`<p class="et-note"><b>Ce PDF est déjà signé par quelqu’un.</b> Y mettre une marque annule cette signature. Donnez plutôt l’original si c’est elle qui compte.</p>`}
      <p class="et-note" id="co-deja" hidden></p>
      <div class="et-question__choix"><button class="as-bouton" type="submit">Enregistrer l’exemplaire</button></div><p class="co-etat" role="status"></p></form>`)
  document.body.append(f)
  const form = $('form', f), dit = $('[role=status]', f), noms = (l) => l.map((x) => x.pour).join(', ')
  const mois = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date()), filigrane = () => `Copie réservée à ${form.pour.value.trim() || '…'}, ${mois}`
  const suivre = () => { $('#co-apercu', f).hidden = !form.imprimee.checked; $('#co-pareils', f).hidden = form.imprimee.checked || form.cachee.checked; $('[name=filigrane] + span b', f).textContent = `Un filigrane « ${filigrane()} »` }
  suivre()
  form.addEventListener('input', suivre)
  let porteLu = false
  porte.then(({ siens }) => { porteLu = true; if (siens.length) { const n = $('#co-deja', f); poser(n, html`<b>Ce fichier est déjà l’exemplaire de quelqu’un : ${noms(siens)}.</b> Celui-ci porterait les deux marques. Partez plutôt de l’original, si vous l’avez.`); n.hidden = false } })
  // Elle se ferme tant que rien n'est fait, même pendant la préparation ; pas au moment où l'exemplaire entre au coffre et en sort.
  let enCours = false, ecrit = false
  const fermer = () => { if (!ecrit) f.close() }
  boutons(f, { fermer, passer: () => lacher() })
  f.addEventListener('cancel', (e) => { if (ecrit) e.preventDefault() })
  f.addEventListener('close', () => { enCreation = false; lacher(); v.retirer(); f.remove(); fini() })
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (enCours) return
    const c = Object.fromEntries(['imprimee', 'cachee', 'filigrane', 'signature', 'date'].map((k) => [k, form[k].checked])), pour = form.pour.value.trim()
    if (!pour) return
    enCours = true
    dit.className = 'co-etat'
    dit.textContent = ''
    /** Ce qu'il porte déjà, une fois qu'on sait et qu'on est d'accord ; null si on renonce. */
    const continuer = async () => {
      if (!porteLu) {
        // Un long scan demande plus de temps qu'il n'en faut pour remplir la fenêtre : on peut ne pas l'attendre.
        poser(dit, html`Vérification de ce qu’il porte déjà : <span id="co-verif">${avancee}</span>… <button class="et-lien" type="button" data-faire="passer">Ne pas attendre</button>`)
        direVerif = () => { const ou = $('#co-verif', dit); if (ou) ou.textContent = avancee }
      }
      const { siens, refs } = await porte
      dit.textContent = ''
      if (!f.open) return null // fermée pendant ce temps
      return !siens.length || await confirmer({ titre: 'Continuer avec un exemplaire', texte: [`Ce fichier porte déjà la marque de celui donné à ${noms(siens)}.`, 'Celui que vous allez faire portera les deux. S’il reparaît, le coffre saura les départager, mais pas un simple lecteur de codes.'], oui: 'Continuer quand même' }) ? refs : null
    }
    try {
      // Ce qui est déjà su se demande d'abord ; sinon, la place se choisit pendant que la vérification avance.
      let refs = porteLu ? await continuer() : null
      if (porteLu && !refs) return
      if (c.signature && !p.signature) { p.signature = await creerSignature(); if (!p.signature) return }
      const propose = nomPour(d.nom, pour), ou = await demander('ou', propose.nom, { sauf: d.chemin ?? null })
      if (!ou) return
      for (const x of form.elements) x.disabled = true
      refs ??= await continuer()
      if (!refs) return
      dit.textContent = 'Préparation…'
      // Le titre du PDF est le nom choisi pour lui, pas celui du document dans le coffre ; et il ne dit pas à qui il est.
      const { chemin } = ou, nom = chemin.split('/').at(-1), titre = nom.replace(/\.pdf$/i, '').replace(propose.plus || '\0', ''), marques = { imprimee: c.imprimee, cachee: c.cachee, filigrane: c.filigrane }
      const { octets, couvertes } = await v.demander({ sorte: 'exemplaire', octets: d.octets, type: d.type, nom: d.nom, titre, ref: p.ref, numero: p.numero, marques, texte: filigrane(), signature: c.signature ? { nom: p.signature.nom, octets: p.place } : null }, 'fait', (t) => { dit.textContent = t }, PATIENCE)
      if (!f.open) return // fermée pendant ce temps : rien n'est fait
      ecrit = true
      f.setAttribute('closedby', 'none') // un deuxième Échap la fermerait quand même
      const { id } = await gardien('sortirExemplaire', ou, { octets, nom, exemplaire: { ref: p.ref, numero: p.numero, pour, de: d.nom, source: d.source ?? '', deja: refs, marques }, signer: c.signature, date: c.date })
      f.close()
      await rafraichir()
      const couvre = couvertes.length > 0 && ` Il n’y avait pas de place vide ${couvertes.length > 1 ? `sur ${couvertes.length} pages` : `page ${couvertes[0]}`} : la marque y couvre un peu de ce qui est écrit.`
      const dire = (suite) => message(`L’exemplaire pour ${pour} est enregistré, en clair${suite}.${couvre || ''}`, ['Montrer', () => demander('montrer', chemin)])
      dire('')
      // Sans réseau, il est fait quand même : on le dit, et on pourra recommencer.
      if (c.date) gardien('prouver', id).then(async () => { await rafraichir(); dire('. La preuve de sa date se complète en quelques heures') }).catch((x) => dire(`, mais sa date n’a pas pu être prouvée. ${x.message} Recommencez depuis sa fiche`))
    } catch (x) {
      dit.className = 'co-etat co-etat--faux'
      dit.textContent = x.message
      // La référence a peut-être servi : la suivante essaiera avec une autre.
      const { signature } = p
      p = await gardien('preparerExemplaire').catch(() => p)
      p.signature ??= signature
      poser($('#co-apercu', f), image(p.ref))
    } finally {
      enCours = ecrit = false
      f.removeAttribute('closedby')
      for (const x of form.elements) x.disabled = false
    }
  })
  f.showModal()
  passerDevant()
  form.pour.focus()
}

/** Demande la preuve de la date d'un document du coffre. */
export const prouver = tenter(async (id, rafraichir) => {
  message('Un instant…')
  await gardien('prouver', id)
  await rafraichir()
  message('La preuve de date est demandée. Elle se complète en quelques heures : Établi ira la chercher, coffre ouvert.')
})

// ---------- le registre ----------
const jour = (d) => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d))
/** Ce que dit une preuve de date. Un bloc de Bitcoin se date à deux heures près : le jour suffit. */
export const direPreuve = (p) => (!p ? '' : p.etat === 'faite' ? `date prouvée, ${jour(p.date)}` : 'date bientôt prouvée')
const direMarques = (m) => [m.imprimee && 'marque imprimée', m.cachee && 'référence cachée', m.filigrane && 'filigrane', m.signature && 'signé'].filter(Boolean)
const ligne = (x) => html`<li class="et-ligne" data-id="${x.id}"><button class="et-ligne__texte" type="button" data-faire="ouvrir-exemplaire"><b>${x.pour}</b><span><span class="co-reference">${enClair(x.ref)}</span> · ${x.de}${x.marques.signature && ' · signé'}${x.preuve && ` · ${direPreuve(x.preuve)}`}${x.note && ` · ${x.note.split('\n')[0].slice(0, 80)}`}</span></button><div class="et-ligne__actions"><span class="et-ligne__date">${le(x.le)}</span></div></li>`

/** Ce qu'on a trouvé, tel qu'il s'affiche : il reste là quand on va voir autre chose et qu'on revient. */
let trouves = ''
const montrer = (contenu) => { trouves = contenu; const ou = $('#co-trouves'); if (ou) poser(ou, contenu) }
/** La liste de ceux qu'on a donnés, et de quoi retrouver à qui est l'un d'eux. */
export async function registre(liste, demande) {
  const l = await gardien('exemplaires', { demande }), champ = $('#co-tape', liste), tape = champ?.value ?? '', place = document.activeElement === champ && champ?.selectionStart
  poser(liste, html`<section class="co-retrouver"><h2 class="et-rubrique">À qui est cet exemplaire ?</h2>
      <p>Déposez ici le PDF, le scan ou la photo que vous avez retrouvé. Ou tapez ses chiffres, avec un « ? » pour ceux qui ne se lisent pas.</p>
      <div class="et-actions"><button class="as-bouton as-bouton--ouvert as-bouton--petit" type="button" data-faire="retrouver">Choisir un fichier</button><label class="as-masque" for="co-tape">Les chiffres de la marque</label><input class="as-champ__saisie" id="co-tape" placeholder="48217 73509" autocomplete="off" spellcheck="false" maxlength="14" value="${tape}"></div>
      <div id="co-trouves" role="status">${trouves}</div></section>
    <h2 class="et-rubrique">Donnés <small>${l.length}</small><button class="et-lien" type="button" data-faire="exemplaire-dehors">Faire un exemplaire d’un fichier</button></h2>
    ${l.length ? html`<ul class="et-liste">${l.map(ligne)}</ul>` : html`<p class="et-vide">${demande.trim() ? 'Rien ne correspond.' : 'Personne pour l’instant. Ouvrez un document du coffre et choisissez « En faire un exemplaire », ou partez d’un fichier de l’ordinateur. Dans un courrier ou un CV, cochez « Exemplaire suivi » avant d’enregistrer le PDF.'}</p>`}`)
  // Refaite pendant qu'on y tape (une preuve vient d'arriver) : le curseur reste où il était.
  if (Number.isInteger(place)) { $('#co-tape', liste).focus(); $('#co-tape', liste).setSelectionRange(place, place) }
}
const COMMENT = {
  exact: () => 'Le fichier est exactement celui que vous aviez donné.',
  suite: (x) => `Votre fichier y est, suivi de ${poids(x.ajoute)} ajoutés après coup. Un ajout peut changer ce qui s’affiche : comparez avec l’exemplaire gardé ici.`,
  cachee: () => 'Sa référence cachée le dit. Le fichier a été réenregistré, ou changé, depuis.',
  imprimee: (x, pages) => `Sa marque imprimée le dit${pages > 1 && x.page ? `, page ${x.page}` : ''}.`,
  ressemble: () => 'Sa marque est très abîmée : elle ressemble à celle-ci, sans certitude. Comparez les chiffres.',
}
const trouve = (x, pages = 1) => html`<li class="et-ligne" data-id="${x.id}"><button class="et-ligne__texte" type="button" data-faire="ouvrir-exemplaire"><b>${x.comment === 'ressemble' ? 'Peut-être donné à' : 'Donné à'} ${x.pour}</b><span class="co-entier"><span class="co-reference">${enClair(x.ref)}</span> · ${x.de}, ${le(x.le)}${x.supprime && ' · dans la corbeille'}</span>${x.comment && html`<span class="co-entier">${COMMENT[x.comment](x, pages)}${x.aussi && ` Ou l’un de ceux faits d’après lui : ${x.aussi.join(', ')}.`}</span>`}</button></li>`
/** Ce qu'on peut dire d'un fichier regardé. */
function bilan({ siens, inconnues, original, pages, lues, ratees, partielles, coupe }) {
  const surs = siens.length > 0 && siens.every((x) => sur(x) && !x.aussi), plusieurs = siens.length > 1 && siens.every(sur), liste = (l) => (l.length > 1 ? `Les pages ${l.slice(0, 12).join(', ')}${l.length > 12 ? '…' : ''}` : `La page ${l[0]}`)
  const effacees = inconnues.filter((x) => x.venus.length), autres = inconnues.filter((x) => !x.venus.length), rien = !siens.length && !inconnues.length
  // Ce qui n'a pas été lu ne compte que si la réponse n'est pas déjà sûre.
  const reste = !surs && [
    coupe, coupe && pages > 0 && `${pluriel(lues, 'page lue', 'pages lues')} sur ${pages}.`,
    ratees.length > 0 && `${liste(ratees)} ne se ${ratees.length > 1 ? 'lisent' : 'lit'} pas.`, partielles.length > 0 && `${liste(partielles)} ${partielles.length > 1 ? 'sont trop chargées pour être lues' : 'est trop chargée pour être lue'} en entier : prenez de plus près le coin où serait la marque.`,
  ].filter(Boolean).join(' ')
  return html`${original && (rien && !reste ? html`<p>C’est « ${original} », tel que le coffre le garde. Il ne porte aucune marque : c’est l’original, et non un exemplaire donné à quelqu’un.</p>` : html`<p>Ce fichier est aussi dans le coffre, sous le nom « ${original} ».</p>`)}
    ${plusieurs && html`<p>${siens.every(tel) ? 'Vous l’avez donné tel quel à plusieurs personnes : sans marque, rien ne les distingue.' : 'Il porte plusieurs marques. Ou bien ses pages viennent de plusieurs exemplaires ; ou bien l’un a été fait d’après l’autre, et c’est le plus récent qui a reparu.'}</p>`}
    ${siens.length > 0 && html`<ul class="et-liste">${(plusieurs ? [...siens].sort((a, b) => (a.le < b.le ? 1 : -1)) : siens).map((x) => trouve(x, pages))}</ul>`}
    ${effacees.map((x) => html`<p>Il porte la référence d’un exemplaire effacé de ce coffre, <span class="co-reference">${enClair(x.ref)}</span>. Celui de ${x.venus.join(', ')} a été fait d’après lui : c’est peut-être ${x.venus.length > 1 ? 'l’un d’eux' : 'le sien'}.</p>`)}
    ${autres.length > 0 && html`<p>${autres.length > 1 ? 'Il porte des références qui ne sont pas' : 'Il porte une référence qui n’est pas'} de ce coffre : <span class="co-reference">${autres.map((x) => enClair(x.ref)).join(', ')}</span>.</p>`}
    ${reste && html`<p>${reste}${rien && ' Rien ne lui correspond jusque-là.'}</p>`}
    ${rien && !reste && !original && html`<p>Rien ici ne lui correspond${pages > 1 && `, ${pluriel(lues, 'page lue', 'pages lues')} sur ${pages}`}. Une page rognée, ou retapée, n’a plus sa marque ; s’il y a des chiffres, tapez ceux que vous lisez.</p>`}`
}

let recherche = null
export const arreterRecherche = () => recherche?.arreter()
/** Regarde des fichiers retrouvés, un par un. Une recherche en remplace une autre. */
export const retrouver = tenter(async (chemins) => {
  recherche?.arreter()
  const moi = recherche = { arretee: false, arreter: () => {} }, vus = []
  const arret = new Promise((_ok, ko) => { moi.arreter = () => { moi.arretee = true; ko(Object.assign(new Error('Arrêté.'), { code: 'arret' })) } })
  arret.catch(() => {}) // personne ne l'attend entre deux pages
  const dire = (attend = '') => { if (recherche === moi) montrer(html`${vus.map(({ nom, r, erreur }) => html`<h3 class="co-trouve">${nom}</h3>${erreur ? html`<p>${erreur}</p>` : bilan(r)}`)}${attend && html`<p class="co-etat"><span id="co-avance">${attend}</span> <button class="et-lien" type="button" data-faire="arreter-recherche">Arrêter</button></p>`}`) }
  // D'une page à l'autre, seul le texte change : refait sous le doigt, le bouton ne répondrait pas.
  const avancer = (t) => { const ou = $('#co-avance'); if (recherche === moi && ou) ou.textContent = t }
  if (chemins.length > 20) message('Vingt fichiers à la fois : les suivants n’ont pas été regardés.')
  for (const c of chemins.slice(0, 20)) {
    if (moi.arretee) break
    const nom = c.split('/').at(-1)
    dire(`${nom}…`)
    try { vus.push({ nom, r: await chercherDans(await gardien('lireDehors', c), { arret, avance: (t) => avancer(`${nom} : ${t}`) }) }) } catch (e) { vus.push({ nom, erreur: e.message }) }
  }
  dire()
})
/** Les chiffres qu'on arrive à lire. */
export const chercherChiffres = tenter(async () => {
  const t = $('#co-tape').value
  if ((t.match(/\d/g)?.length ?? 0) < 3) return montrer(t.trim() ? html`<p class="co-etat">Il faut au moins trois chiffres.</p>` : '')
  const { siens, pres } = await gardien('chercherReference', t)
  montrer(siens.length ? html`${pres && html`<p>Aucun n’a ces chiffres. ${siens.length > 1 ? 'Les plus proches' : 'Le plus proche'}, à un ou deux chiffres près :</p>`}<ul class="et-liste">${siens.slice(0, 12).map((x) => trouve(x))}</ul>` : html`<p>Aucun exemplaire ne porte ces chiffres.</p>`)
})

// ---------- la fiche d'un exemplaire ----------
export const ouvrirExemplaire = uneSeule(async (id, { rafraichir }) => {
  const x = await gardien('exemplaire', id)
  let lu = null, souci = null
  try { lu = await gardien('lire', id) } catch (e) { if (!['abime', 'manque', 'gros'].includes(e.code)) throw e; souci = e.message }
  const d = document.createElement('dialog')
  d.className = 'as-fenetre co-document'
  d.setAttribute('aria-labelledby', 'co-nom')
  const p = x.preuve
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre, exemplaire</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><div class="co-vue" id="co-vue"></div>
      <form class="co-fiche" autocomplete="off"><h2 id="co-nom" class="as-masque">Exemplaire pour ${x.pour}</h2>
        <label class="as-champ"><span class="as-champ__libelle">Donné à</span><input class="as-champ__saisie" name="pour" value="${x.pour}" required maxlength="120"></label>
        <label class="as-champ"><span class="as-champ__libelle">Note</span><textarea class="as-champ__saisie" name="note">${x.note}</textarea></label>
        <dl class="co-details"><dt>Référence</dt><dd class="co-reference">${enClair(x.ref)}</dd><dt>Sorti</dt><dd>${le(x.le, { heure: true })}</dd><dt>D’après</dt><dd>${x.de}</dd>
          <dt>Marques</dt><dd>${direMarques(x.marques).join(', ') || 'aucune : seul le fichier exact se reconnaît'}</dd>
          <dt>Date</dt><dd>${!p ? 'Pas de preuve demandée.' : p.etat === 'faite' ? `Il existait déjà le ${jour(p.date)} : bloc ${p.hauteur.toLocaleString('fr-FR')} de Bitcoin, vérifié chez ${pluriel(p.temoins, 'explorateur')}.` : `Demandée ${le(p.demandee, { heure: true })}. Elle se complète en quelques heures : Établi va la chercher quand le coffre est ouvert.`}</dd>
          <dt>Empreinte</dt><dd class="co-empreinte">${x.sha256.match(/.{8}/g).join(' ')}</dd></dl>
        <p class="co-etat" role="status"></p>
        <div class="co-fiche__actions"><button class="et-lien" type="button" data-faire="sortir">Le sortir à nouveau</button>
          ${p ? html`<button class="et-lien" type="button" data-faire="preuve">Enregistrer la preuve de date</button>` : html`<button class="et-lien" type="button" data-faire="prouver">Prouver sa date</button>`}
          ${x.supprime ? html`<button class="et-lien" type="button" data-faire="remettre">Remettre au registre</button>` : html`<button class="et-lien et-lien--doux" type="button" data-faire="jeter">Mettre à la corbeille du coffre</button>`}</div></form></div>`)
  document.body.append(d)
  const f = $('form', d), dit = $('.co-etat', d), zone = $('#co-vue', d)
  let v = null
  if (lu) {
    v = visionneuse(zone)
    v.demander({ sorte: 'theme', nuit: document.documentElement.dataset.theme === 'nuit' }, 'theme').catch(() => {})
    v.demander({ sorte: 'montrer', octets: lu.octets, type: lu.type, nom: lu.nom }, 'montre').catch((e) => { v.retirer(); v = null; poser(zone, html`<div class="co-vue__rien"><p>${e.message}</p></div>`) })
  } else poser(zone, html`<div class="co-vue__rien"><p>${souci}</p></div>`)
  const { change, bientot, garder, fermer } = tenir(d, {
    dit,
    partie: () => v?.retirer(),
    // Seulement ce qui a changé. Un nom corrigé s'écrit aussi dans le fichier : quand on a fini de le taper, pas à chaque lettre.
    enregistrer: async (quoi) => {
      if (quoi.has('pour') && !f.pour.value.trim()) { f.pour.value = x.pour; message('Il faut un nom : celui d’avant reste.') }
      Object.assign(x, await gardien('corrigerExemplaire', id, Object.fromEntries([...quoi].map((k) => [k, f[k].value]))))
      portes.clear() // des noms y sont gardés
      await rafraichir()
    },
  })
  f.addEventListener('input', (e) => { change(e.target.name); dit.textContent = 'Pas encore enregistré'; if (e.target.name === 'note') bientot() })
  f.addEventListener('change', tenter(garder))
  f.addEventListener('submit', (e) => { e.preventDefault(); tenter(garder)() })
  boutons(d, {
    fermer,
    sortir: tenter(async () => {
      await garder()
      const ou = await demander('ou', x.nom)
      if (!ou) return
      await gardien('exporter', id, ou)
      message(`« ${ou.chemin.split('/').at(-1)} » est sorti du coffre, en clair`, ['Montrer', () => demander('montrer', ou.chemin)])
    }),
    prouver: tenter(async () => { await garder(); d.close(); await prouver(id, rafraichir) }),
    preuve: tenter(() => sortirPreuve(id, x.nom, p)),
    remettre: tenter(async () => { await gardien('reprendre', id); d.close(); await rafraichir(); message('Remis au registre') }),
    jeter: tenter(async () => {
      if (!await confirmer({ titre: 'Oublier cet exemplaire', texte: ['Il reste trente jours dans la corbeille du coffre, puis il est effacé.', `Après cela, rien ne dira plus à qui était ${enClair(x.ref)}.`], oui: 'Mettre à la corbeille', danger: true })) return
      await garder()
      await gardien('jeter', id)
      d.close()
      await rafraichir()
    }),
  })
  d.showModal()
})
/** Le fichier .ots, à garder à côté du document : c'est lui que les autres vérifient. */
export async function sortirPreuve(id, nom, { etat }) {
  const ou = await demander('ou', `${nom}.ots`)
  if (!ou) return
  await gardien('preuveDans', id, ou)
  message(etat === 'faite' ? 'La preuve est enregistrée. Gardez-la avec le document : opentimestamps.org la vérifie.' : 'La preuve est enregistrée, mais elle attend encore son bloc : reprenez-la quand la date sera prouvée.', ['Montrer', () => demander('montrer', ou.chemin)])
}
