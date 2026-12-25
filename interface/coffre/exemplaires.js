// Les exemplaires, à l'écran : en faire un pour quelqu'un, revoir à qui on en a donné, dire à qui est celui qu'on a retrouvé.

import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { tenir, uneSeule } from './fiche.js'
import { demander, gardien, le, poids, visionneuse } from './liens.js'
import { HAUTEUR, LARGEUR, dessin, enClair } from './marque.js'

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
const PATIENCE = { patience: 60000, actif: true }
const DEPART = { imprimee: true, cachee: true, filigrane: false, signature: false, date: false }
const choix = (liste, coche) => liste.map(([id, titre, dit]) => html`<label class="as-case co-choix"><input type="checkbox" name="${id}" ${coche[id] ? 'checked' : ''}><span><b>${titre}</b><small>${dit}</small></span></label>`)
const sur = (x) => x.comment !== 'ressemble'

// ---------- à qui est ce fichier ? ----------
/**
 * Regarde un fichier : lui-même, ce qu'il cache, puis ses pages une à une, jusqu'à ce qu'une marque dise sûrement à qui il est.
 * @param {{ octets: Uint8Array, type: string, nom: string }} fichier
 * @param {{ avance?: (texte: string) => void, arret?: Promise<never>, max?: number, source?: boolean }} options
 *   `arret` : une promesse qui échoue quand on veut s'arrêter ; `source` : on va en faire un exemplaire, il est forcément du coffre
 * @returns {Promise<{ siens: object[], inconnues: string[], original: string | null, pages: number, lues: number, page: number }>}
 *   `lues` : combien de pages ont été regardées ; `page` : celle où sa marque a été trouvée
 */
async function chercherDans({ octets, type, nom }, { avance = () => {}, arret = new Promise(() => {}), max = Infinity, source = false } = {}) {
  const r = { ...await gardien('identifier', { octets }), pages: 0, lues: 0, page: 0 }
  // Le fichier exact se reconnaît sans l'ouvrir.
  if ((r.original && !source) || r.siens.length) return r
  const v = visionneuse(document.body, { cache: true }), demande = (m, reponse) => Promise.race([v.demander(m, reponse, undefined, PATIENCE), arret]), doutes = new Map(), inconnues = new Set()
  try {
    avance('ouverture')
    const { pages, numeros, refs } = await demande({ sorte: 'trouve', octets, type, nom }, 'trouve')
    r.pages = pages
    // D'abord ce qui est caché, seul ; puis avec chaque page. Un exemplaire fait d'après un autre se départage à sa marque.
    for (let n = -1; n < Math.min(pages, max); n++) {
      let lues = []
      if (n >= 0) {
        avance(pages > 1 ? `page ${n + 1} sur ${pages}` : 'lecture')
        ;({ lues } = await demande({ sorte: 'page', n }, 'page'))
        r.lues = n + 1
      }
      const x = await gardien('identifier', { numeros, refs, lues }), certains = x.siens.filter(sur)
      for (const y of x.inconnues) inconnues.add(y)
      if (certains.length && (n >= 0 || !certains.some((y) => y.aussi))) return { ...r, siens: certains, inconnues: [...inconnues], page: n + 1 }
      for (const y of x.siens) if (y.accord > (doutes.get(y.id)?.accord ?? 0)) doutes.set(y.id, y)
    }
    return { ...r, siens: [...doutes.values()], inconnues: [...inconnues] }
  } catch (e) { if (e?.arret) return { ...r, siens: [...doutes.values()], inconnues: [...inconnues], arretee: true }; throw e } finally { v.retirer() }
}

/** Une signature se crée une fois, et reste dans le coffre. Rend ce qu'on peut en dire ; null si on renonce. */
export async function creerSignature(nom = '') {
  const r = await saisir({ titre: 'Votre signature', libelle: 'Votre nom, tel qu’elle le portera', valeur: nom, aide: 'Établi fait un certificat à ce nom, et en garde la clé dans le coffre. Personne d’autre ne s’en porte garant : seule une signature « qualifiée » vaut d’office celle de votre main.', oui: 'Créer' })
  if (!r) return null
  message('Un instant…')
  return gardien('creerSignature', { nom: r })
}

const pareil = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
/** Le nom proposé dit aussi à qui il est : deux exemplaires du même document ne se confondent pas, ni ne se remplacent. */
function nomPour(nom, pour) {
  const i = nom.lastIndexOf('.'), base = i > 0 ? nom.slice(0, i) : nom, qui = pour.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)
  return pareil(base).includes(pareil(qui)) ? { nom: `${base}.pdf`, plus: '' } : { nom: `${base} - ${qui}.pdf`, plus: ` - ${qui}` }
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
  const v = visionneuse(document.body, { cache: true }), lent = setTimeout(() => message('Un instant…'), 500)
  let p, vu
  try {
    p = await gardien('preparerExemplaire')
    vu = await v.demander({ sorte: 'examiner', octets: d.octets, type: d.type, nom: d.nom }, 'examine', undefined, PATIENCE)
  } catch (e) { enCreation = false; v.retirer(); fini(); throw e } finally { clearTimeout(lent) }
  // D'après l'exemplaire de quelqu'un ? Celui-ci porterait les deux marques : mieux vaut le savoir avant.
  const porte = chercherDans(d, { max: 1, source: true }).then((r) => ({ siens: r.siens.filter(sur), refs: [...new Set([...r.siens.filter(sur).flatMap((x) => [x.ref, ...x.deja]), ...r.inconnues])] })).catch(() => ({ siens: [], refs: [] }))
  const f = document.createElement('dialog'), coche = { ...DEPART, ...p.marques, filigrane: !!d.prudent } // le filigrane tient au papier, pas à l'habitude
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
  porte.then(({ siens }) => { if (siens.length) { const n = $('#co-deja', f); poser(n, html`<b>Ce fichier est déjà l’exemplaire de quelqu’un : ${noms(siens)}.</b> Celui-ci porterait les deux marques. Partez plutôt de l’original, si vous l’avez.`); n.hidden = false } })
  // Elle se ferme tant que rien n'est fait, même pendant la préparation ; pas au moment où l'exemplaire entre au coffre et en sort.
  let enCours = false, ecrit = false
  const fermer = () => { if (!ecrit) f.close() }
  boutons(f, { fermer })
  f.addEventListener('cancel', (e) => { if (ecrit) e.preventDefault() })
  f.addEventListener('close', () => { enCreation = false; v.retirer(); f.remove(); fini() })
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (enCours) return
    const c = Object.fromEntries(['imprimee', 'cachee', 'filigrane', 'signature', 'date'].map((k) => [k, form[k].checked])), pour = form.pour.value.trim()
    if (!pour) return
    enCours = true
    dit.className = 'co-etat'
    dit.textContent = 'Un instant…'
    try {
      const { siens, refs } = await porte
      dit.textContent = ''
      if (siens.length && !await confirmer({ titre: 'Continuer avec un exemplaire', texte: [`Ce fichier porte déjà la marque de celui donné à ${noms(siens)}.`, 'Celui que vous allez faire portera les deux. S’il reparaît, le coffre saura les départager, mais pas un simple lecteur de codes.'], oui: 'Continuer quand même' })) return
      if (c.signature && !p.signature) { p.signature = await creerSignature(); if (!p.signature) return }
      const propose = nomPour(d.nom, pour), chemin = await demander('ou', propose.nom, { sauf: d.chemin ?? null })
      if (!chemin) return
      for (const x of form.elements) x.disabled = true
      dit.textContent = 'Préparation…'
      // Le titre du PDF est le nom choisi pour lui, pas celui du document dans le coffre ; et il ne dit pas à qui il est.
      const nom = chemin.split('/').at(-1), titre = nom.replace(/\.pdf$/i, '').replace(propose.plus || '\0', ''), marques = { imprimee: c.imprimee, cachee: c.cachee, filigrane: c.filigrane }
      const { octets, couvertes } = await v.demander({ sorte: 'exemplaire', octets: d.octets, type: d.type, nom: d.nom, titre, ref: p.ref, numero: p.numero, marques, texte: filigrane(), signature: c.signature ? { nom: p.signature.nom, octets: p.place } : null }, 'fait', (t) => { dit.textContent = t }, PATIENCE)
      if (!f.open) return // fermée pendant ce temps : rien n'est fait
      ecrit = true
      f.setAttribute('closedby', 'none') // un deuxième Échap la fermerait quand même
      const { id } = await gardien('sortirExemplaire', { octets, nom, chemin, exemplaire: { ref: p.ref, numero: p.numero, pour, de: d.nom, source: d.source ?? '', deja: refs, marques }, signer: c.signature, date: c.date })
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

/** La liste de ceux qu'on a donnés, et de quoi retrouver à qui est l'un d'eux. */
export async function registre(liste, demande) {
  const l = await gardien('exemplaires', { demande }), champ = $('#co-tape', liste), tape = champ?.value ?? '', place = document.activeElement === champ && champ?.selectionStart, avant = $('#co-trouves', liste)?.innerHTML ?? ''
  poser(liste, html`<section class="co-retrouver"><h2 class="et-rubrique">À qui est cet exemplaire ?</h2>
      <p>Déposez ici le PDF, le scan ou la photo que vous avez retrouvé. Ou tapez ses chiffres, avec un « ? » pour ceux qui ne se lisent pas.</p>
      <div class="et-actions"><button class="as-bouton as-bouton--ouvert as-bouton--petit" type="button" data-faire="retrouver">Choisir un fichier</button><label class="as-masque" for="co-tape">Les chiffres de la marque</label><input class="as-champ__saisie" id="co-tape" placeholder="48217 73509" autocomplete="off" spellcheck="false" maxlength="14" value="${tape}"></div>
      <div id="co-trouves" role="status"></div></section>
    <h2 class="et-rubrique">Donnés <small>${l.length}</small><button class="et-lien" type="button" data-faire="exemplaire-dehors">Faire un exemplaire d’un fichier</button></h2>
    ${l.length ? html`<ul class="et-liste">${l.map(ligne)}</ul>` : html`<p class="et-vide">${demande.trim() ? 'Rien ne correspond.' : 'Personne pour l’instant. Ouvrez un document du coffre et choisissez « En faire un exemplaire », ou partez d’un fichier de l’ordinateur. Dans un courrier ou un CV, cochez « Exemplaire suivi » avant d’enregistrer le PDF.'}</p>`}`)
  $('#co-trouves', liste).innerHTML = avant
  // Refaite pendant qu'on y tape (une preuve vient d'arriver) : le curseur reste où il était.
  if (Number.isInteger(place)) { $('#co-tape', liste).focus(); $('#co-tape', liste).setSelectionRange(place, place) }
}
const COMMENT = {
  exact: () => 'Le fichier est exactement celui que vous aviez donné.',
  suite: (x) => `Votre fichier y est, suivi de ${poids(x.ajoute)} ajoutés après coup. Un ajout peut changer ce qui s’affiche : comparez avec l’exemplaire gardé ici.`,
  cachee: () => 'Sa référence cachée le dit. Le fichier a été réenregistré, ou changé, depuis.',
  imprimee: (_x, r) => `Sa marque imprimée le dit${r.pages > 1 ? `, page ${r.page}` : ''}.`,
  ressemble: () => 'Sa marque est très abîmée : elle ressemble à celle-ci, sans certitude. Comparez les chiffres.',
}
const trouve = (x, r = {}) => html`<li class="et-ligne" data-id="${x.id}"><button class="et-ligne__texte" type="button" data-faire="ouvrir-exemplaire"><b>${x.comment === 'ressemble' ? 'Peut-être donné à' : 'Donné à'} ${x.pour}</b><span class="co-entier"><span class="co-reference">${enClair(x.ref)}</span> · ${x.de}, ${le(x.le)}${x.supprime && ' · dans la corbeille'}</span>${x.comment && html`<span class="co-entier">${COMMENT[x.comment](x, r)}${x.aussi && ` Ou l’un de ceux faits d’après lui : ${x.aussi.join(', ')}.`}</span>`}</button></li>`
/** Ce qu'on peut dire d'un fichier regardé. */
function bilan(r) {
  const lues = r.pages > 1 ? `, ${pluriel(r.lues, 'page lue', 'pages lues')} sur ${r.pages}` : ''
  if (r.original && !r.siens.length) return html`<p>C’est « ${r.original} », tel que le coffre le garde : l’original, et non un exemplaire donné à quelqu’un.</p>`
  return html`${r.siens.length > 1 && r.siens.every(sur) && html`<p>Il porte plusieurs marques : ses pages viennent de plusieurs exemplaires.</p>`}
    ${r.siens.length > 0 && html`<ul class="et-liste">${r.siens.map((x) => trouve(x, r))}</ul>`}
    ${r.inconnues.length > 0 && html`<p>${r.inconnues.length > 1 ? 'Il porte des références qui ne sont pas' : 'Il porte une référence qui n’est pas'} de ce coffre : <span class="co-reference">${r.inconnues.map(enClair).join(', ')}</span>.</p>`}
    ${!r.siens.length && !r.inconnues.length && html`<p>${r.arretee ? `Arrêté${lues}. Rien ne lui correspond jusque-là.` : `Rien ici ne lui correspond${lues}. Une page rognée, ou retapée, n’a plus sa marque ; s’il y a des chiffres, tapez ceux que vous lisez.`}</p>`}`
}

let recherche = null
export const arreterRecherche = () => recherche?.arreter()
/** Regarde des fichiers retrouvés, un par un. Une recherche en remplace une autre. */
export const retrouver = tenter(async (liste, chemins) => {
  recherche?.arreter()
  const moi = recherche = { arretee: false, arreter: () => {} }, vus = []
  const arret = new Promise((_ok, ko) => { moi.arreter = () => { moi.arretee = true; ko(Object.assign(new Error('Arrêté.'), { arret: true })) } })
  arret.catch(() => {}) // personne ne l'attend entre deux pages
  // La liste a pu être refaite entre-temps, ou quittée : l'endroit se cherche à chaque fois.
  const montrer = (attend = '') => { if (recherche === moi) poser($('#co-trouves', liste) ?? document.createElement('i'), html`${vus.map(({ nom, r, erreur }) => html`<h3 class="co-trouve">${nom}</h3>${erreur ? html`<p>${erreur}</p>` : bilan(r)}`)}${attend && html`<p class="co-etat">${attend} <button class="et-lien" type="button" data-faire="arreter-recherche">Arrêter</button></p>`}`) }
  if (chemins.length > 20) message('Vingt fichiers à la fois : les suivants n’ont pas été regardés.')
  for (const c of chemins.slice(0, 20)) {
    if (moi.arretee) break
    const nom = c.split('/').at(-1)
    montrer(`${nom}…`)
    try { vus.push({ nom, r: await chercherDans(await gardien('lireDehors', c), { arret, avance: (t) => montrer(`${nom} : ${t}`) }) }) } catch (e) { vus.push({ nom, erreur: e.message }) }
  }
  montrer()
})
/** Les chiffres qu'on arrive à lire. */
export const chercherChiffres = tenter(async (liste) => {
  const t = $('#co-tape', liste).value
  if ((t.match(/\d/g)?.length ?? 0) < 3) return poser($('#co-trouves', liste), t.trim() ? html`<p class="co-etat">Il faut au moins trois chiffres.</p>` : '')
  const { siens, pres } = await gardien('chercherReference', t), ou = $('#co-trouves', liste)
  if (ou) poser(ou, siens.length ? html`${pres && html`<p>Aucun n’a ces chiffres. ${siens.length > 1 ? 'Les plus proches' : 'Le plus proche'}, à un ou deux chiffres près :</p>`}<ul class="et-liste">${siens.slice(0, 12).map((x) => trouve(x))}</ul>` : html`<p>Aucun exemplaire ne porte ces chiffres.</p>`)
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
    // Seulement ce qui a changé. Un nom corrigé s'écrit aussi dans le fichier : quand on a fini de le taper, pas à chaque lettre.
    enregistrer: async (quoi) => { await gardien('corrigerExemplaire', id, Object.fromEntries([...quoi].map((k) => [k, f[k].value]))); await rafraichir() },
  })
  f.addEventListener('input', (e) => { change(e.target.name); dit.textContent = 'Pas encore enregistré'; if (e.target.name === 'note') bientot() })
  f.addEventListener('change', tenter(garder))
  f.addEventListener('submit', (e) => { e.preventDefault(); tenter(garder)() })
  boutons(d, {
    fermer,
    sortir: tenter(async () => {
      const chemin = await demander('ou', x.nom)
      if (!chemin) return
      await garder()
      await gardien('exporter', id, chemin)
      message(`« ${chemin.split('/').at(-1)} » est sorti du coffre, en clair`, ['Montrer', () => demander('montrer', chemin)])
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
  d.addEventListener('close', () => v?.retirer())
  d.showModal()
})
/** Le fichier .ots, à garder à côté du document : c'est lui que les autres vérifient. */
export async function sortirPreuve(id, nom, { etat }) {
  const chemin = await demander('ou', `${nom}.ots`)
  if (!chemin) return
  await gardien('preuveDans', id, chemin)
  message(etat === 'faite' ? 'La preuve est enregistrée. Gardez-la avec le document : opentimestamps.org la vérifie.' : 'La preuve est enregistrée, mais elle attend encore son bloc : reprenez-la quand la date sera prouvée.', ['Montrer', () => demander('montrer', chemin)])
}
