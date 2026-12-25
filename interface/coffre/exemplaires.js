// Les exemplaires, à l'écran : en faire un pour quelqu'un, revoir à qui on en a donné, dire à qui est celui qu'on a retrouvé.

import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { $, boutons, fin, html, pluriel, poser } from '../commun/html.js'
import { demander, gardien, le, poids, visionneuse } from './liens.js'
import { HAUTEUR, LARGEUR, dessin, enClair } from './marque.js'

/** La marque, dessinée pour l'écran. */
const image = (ref) => { const { carres, traits, trait } = dessin(ref); return html`<svg class="co-marque-imprimee" viewBox="0 0 ${LARGEUR.toFixed(2)} ${HAUTEUR.toFixed(2)}" role="img" aria-label="La marque ${enClair(ref)}"><path d="${carres.map(([x, y, l, h]) => `M${x} ${y}h${l}v${h}h${-l}z`).join('')}"/><path d="${traits.map(([o, v]) => o + v.join(' ')).join('')}" fill="none" stroke="currentColor" stroke-width="${trait}" stroke-linecap="round" stroke-linejoin="round"/></svg>` }

const MARQUES = [
  ['imprimee', 'Une petite marque imprimée', 'Un carré de 5 mm et dix chiffres, sur chaque page. Elle se relit sur un scan, une photocopie ou une photo.'],
  ['cachee', 'Une référence cachée', 'Rien ne se voit. Elle suit le fichier, et part s’il est imprimé ou refait.'],
  ['filigrane', 'Un filigrane', 'En biais sur toute la page, fondu dans l’image : pour une pièce d’identité.'],
]
const PREUVES = [
  ['signature', 'Votre signature', 'Le fichier ne peut plus changer sans que cela se voie. Acrobat préviendra qu’il ne connaît pas le signataire.'],
  ['date', 'Une date prouvée', 'Une empreinte, jamais le document, part vers des serveurs publics. La preuve se complète en quelques heures.'],
]
const DEPART = { imprimee: true, cachee: true, filigrane: false, signature: false, date: false }
const choix = (liste, coche) => liste.map(([id, titre, dit]) => html`<label class="as-case co-choix"><input type="checkbox" name="${id}" ${coche[id] ? 'checked' : ''}><span><b>${titre}</b><small>${dit}</small></span></label>`)

/** Une signature se crée une fois, et reste dans le coffre. Rend ce qu'on peut en dire ; null si on renonce. */
export async function creerSignature(nom = '') {
  const r = await saisir({ titre: 'Votre signature', libelle: 'Votre nom, tel qu’elle le portera', valeur: nom, aide: 'Établi fait un certificat à ce nom, et en garde la clé dans le coffre. Personne d’autre ne s’en porte garant : seule une signature « qualifiée » vaut d’office celle de votre main.', oui: 'Créer' })
  if (!r) return null
  message('Un instant…')
  return gardien('creerSignature', { nom: r })
}

/**
 * Propose de faire un exemplaire. `source` : le document du coffre dont il vient ; `prudent` : une pièce d'identité, à filigraner.
 * @param {{ nom: string, type: string, octets: Uint8Array, source?: string, pour?: string, prudent?: boolean }} d
 */
export async function faireExemplaire(d, { rafraichir }) {
  const p = await gardien('preparerExemplaire'), v = visionneuse(document.body, { cache: true })
  let vu
  try { vu = await v.demander({ sorte: 'examiner', octets: d.octets, type: d.type, nom: d.nom }, 'examine') } catch (e) { v.retirer(); throw e }
  const f = document.createElement('dialog'), coche = { ...DEPART, ...p.marques, filigrane: !!d.prudent } // le filigrane tient au papier, pas à l'habitude
  let signature = p.signature
  f.className = 'as-fenetre et-question co-exemplaire'
  f.setAttribute('aria-labelledby', 'co-exemplaire')
  poser(f, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <form class="as-fenetre__corps" autocomplete="off"><h2 id="co-exemplaire" class="as-titre as-titre--section-ecran">Un exemplaire pour quelqu’un</h2>
      <p>${d.nom}, ${pluriel(vu.pages, 'page')}. Le coffre retiendra à qui il est : s’il reparaît, vous le saurez.</p>
      <label class="as-champ"><span class="as-champ__libelle">Pour qui</span><input class="as-champ__saisie" name="pour" value="${d.pour ?? ''}" list="co-gens" required maxlength="120"><datalist id="co-gens">${p.pour.map((x) => html`<option value="${x}"></option>`)}</datalist></label>
      <div class="co-deux"><fieldset class="co-marques"><legend class="as-champ__libelle">Ce qui le distingue</legend>${choix(MARQUES, coche)}
          <p class="co-etat" id="co-pareils">Sans marque ni référence, deux exemplaires du même document ne se distinguent pas.</p></fieldset>
        <fieldset class="co-marques"><legend class="as-champ__libelle">Ce qui le prouve</legend>${choix(PREUVES, coche)}
          <p class="co-apercu" id="co-apercu">${image(p.ref)}<small>Sa marque, agrandie deux fois</small></p></fieldset></div>
      ${vu.signe && html`<p class="et-note"><b>Ce PDF est déjà signé par quelqu’un.</b> Y mettre une marque annule cette signature. Donnez plutôt l’original si c’est elle qui compte.</p>`}
      <div class="et-question__choix"><button class="as-bouton" type="submit">Enregistrer l’exemplaire</button></div><p class="co-etat" role="status"></p></form>`)
  document.body.append(f)
  const form = $('form', f), dit = $('.co-etat', f)
  const mois = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date()), filigrane = () => `Copie réservée à ${form.pour.value.trim() || '…'}, ${mois}`
  const suivre = () => { $('#co-apercu', f).hidden = !form.imprimee.checked; $('#co-pareils', f).hidden = form.imprimee.checked || form.cachee.checked; $('[name=filigrane] + span b', f).textContent = `Un filigrane « ${filigrane()} »` }
  suivre()
  form.addEventListener('input', suivre)
  let enCours = false
  const fermer = () => { if (!enCours) f.close() }
  boutons(f, { fermer })
  f.addEventListener('cancel', (e) => { if (enCours) e.preventDefault() })
  f.addEventListener('close', () => { v.retirer(); f.remove() })
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (enCours) return
    const c = Object.fromEntries(['imprimee', 'cachee', 'filigrane', 'signature', 'date'].map((k) => [k, form[k].checked])), pour = form.pour.value.trim()
    if (!pour) return
    dit.className = 'co-etat'
    try {
      if (c.signature && !signature) { signature = await creerSignature(); if (!signature) return }
      const i = d.nom.lastIndexOf('.'), chemin = await demander('ou', `${i > 0 ? d.nom.slice(0, i) : d.nom}.pdf`)
      if (!chemin) return
      enCours = true
      f.setAttribute('closedby', 'none') // un deuxième Échap la fermerait quand même
      for (const x of form.elements) x.disabled = true
      dit.textContent = 'Préparation…'
      const nom = chemin.split('/').at(-1), marques = { imprimee: c.imprimee, cachee: c.cachee, filigrane: c.filigrane }
      const { octets } = await v.demander({ sorte: 'exemplaire', octets: d.octets, type: d.type, nom: d.nom, titre: nom.replace(/\.pdf$/i, ''), ref: p.ref, numero: p.numero, marques, texte: filigrane(), signature: c.signature ? { nom: signature.nom, octets: p.place } : null }, 'fait', (t) => { dit.textContent = t })
      const { id } = await gardien('sortirExemplaire', { octets, nom, chemin, exemplaire: { ref: p.ref, numero: p.numero, pour, de: d.nom, source: d.source ?? '', marques }, signer: c.signature, date: c.date })
      enCours = false
      f.close()
      await rafraichir()
      const dire = (suite) => message(`L’exemplaire pour ${pour} est enregistré, en clair${suite}`, ['Montrer', () => demander('montrer', chemin)])
      dire('')
      // Sans réseau, il est fait quand même : on le dit, et on pourra recommencer.
      if (c.date) gardien('prouver', id).then(async () => { await rafraichir(); dire('. La preuve de sa date se complète en quelques heures.') }).catch((x) => dire(`, mais sa date n’a pas pu être prouvée. ${x.message} Recommencez depuis sa fiche.`))
    } catch (x) {
      enCours = false
      f.removeAttribute('closedby')
      for (const y of form.elements) y.disabled = false
      dit.className = 'co-etat co-etat--faux'
      dit.textContent = x.message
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
  suite: (x) => `C’est votre fichier, intact, avec ${poids(x.ajoute)} d’ajoutés à la suite : une signature, une annotation.`,
  cachee: () => 'Sa référence cachée le dit. Le fichier a été réenregistré, ou changé, depuis.',
  imprimee: () => 'Sa marque imprimée le dit.',
  ressemble: () => 'Sa marque est très abîmée : elle ressemble à celle-ci, sans certitude. Comparez les chiffres.',
}
const trouve = (x) => html`<li class="et-ligne" data-id="${x.id}"><button class="et-ligne__texte" type="button" data-faire="ouvrir-exemplaire"><b>${x.comment?.includes('ressemble') ? 'Peut-être donné à' : 'Donné à'} ${x.pour}</b><span class="co-entier"><span class="co-reference">${enClair(x.ref)}</span> · ${x.de}, ${le(x.le)}${x.supprime && ' · dans la corbeille'}</span>${x.comment && html`<span class="co-entier">${COMMENT[['exact', 'suite', 'cachee', 'imprimee', 'ressemble'].find((c) => x.comment.includes(c))](x)}</span>`}</button></li>`

/** Regarde des fichiers retrouvés, un par un. */
export const retrouver = tenter(async (liste, chemins) => {
  const vus = []
  // La liste a pu être refaite entre-temps, ou quittée : l'endroit se cherche à chaque fois.
  const montrer = (attend = '') => poser($('#co-trouves', liste) ?? document.createElement('i'), html`${vus.map(({ nom, r, erreur }) => html`<h3 class="co-trouve">${nom}</h3>${erreur ? html`<p>${erreur}</p>` : html`${r.siens.length > 0 && html`<ul class="et-liste">${r.siens.map(trouve)}</ul>`}${r.inconnues.length > 0 && html`<p>${r.inconnues.length > 1 ? 'Il porte des références qui ne sont pas' : 'Il porte une référence qui n’est pas'} de ce coffre : <span class="co-reference">${r.inconnues.map(enClair).join(', ')}</span>.</p>`}${!r.siens.length && r.original && html`<p>C’est « ${r.original} », tel que le coffre le garde : l’original, et non un exemplaire donné à quelqu’un.</p>`}${!r.siens.length && !r.inconnues.length && !r.original && html`<p>Rien ici ne lui correspond. Une page rognée, ou retapée, n’a plus sa marque ; s’il y a des chiffres, tapez ceux que vous lisez.</p>`}`}`)}${attend && html`<p class="co-etat">${attend}</p>`}`)
  if (chemins.length > 20) message('Vingt fichiers à la fois : les suivants n’ont pas été regardés.')
  for (const c of chemins.slice(0, 20)) {
    const nom = c.split('/').at(-1)
    montrer(`${nom}…`)
    const v = visionneuse(document.body, { cache: true })
    try {
      const { octets, type } = await gardien('lireDehors', c)
      // Le fichier exact se reconnaît sans l'ouvrir.
      const seul = await gardien('identifier', { octets })
      if (seul.siens.length || seul.original) { vus.push({ nom, r: seul }); continue }
      const lu = await v.demander({ sorte: 'reconnaitre', octets, type, nom }, 'reconnu', (t) => montrer(`${nom} : ${t}`))
      vus.push({ nom, r: await gardien('identifier', { octets, numeros: lu.numeros, refs: lu.refs, lues: lu.lues }) })
    } catch (e) { vus.push({ nom, erreur: e.message }) } finally { v.retirer() }
  }
  montrer()
})
/** Les chiffres qu'on arrive à lire. */
export const chercherChiffres = tenter(async (liste) => {
  const t = $('#co-tape', liste).value
  if ((t.match(/\d/g)?.length ?? 0) < 3) return poser($('#co-trouves', liste), t.trim() ? html`<p class="co-etat">Il faut au moins trois chiffres.</p>` : '')
  const { siens, pres } = await gardien('chercherReference', t), ou = $('#co-trouves', liste)
  if (ou) poser(ou, siens.length ? html`${pres && html`<p>Aucun n’a ces chiffres. ${siens.length > 1 ? 'Les plus proches' : 'Le plus proche'}, à un ou deux chiffres près :</p>`}<ul class="et-liste">${siens.slice(0, 12).map(trouve)}</ul>` : html`<p>Aucun exemplaire ne porte ces chiffres.</p>`)
})

// ---------- la fiche d'un exemplaire ----------
export async function ouvrirExemplaire(id, { rafraichir }) {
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
  let v = null, suite = Promise.resolve()
  if (lu) {
    v = visionneuse(zone)
    v.demander({ sorte: 'theme', nuit: document.documentElement.dataset.theme === 'nuit' }, 'theme').catch(() => {})
    v.demander({ sorte: 'montrer', octets: lu.octets, type: lu.type, nom: lu.nom }, 'montre').catch((e) => { v.retirer(); v = null; poser(zone, html`<div class="co-vue__rien"><p>${e.message}</p></div>`) })
  } else poser(zone, html`<div class="co-vue__rien"><p>${souci}</p></div>`)
  const garder = () => (suite = suite.catch(() => {}).then(async () => { await gardien('corrigerExemplaire', id, { pour: f.pour.value, note: f.note.value }); dit.textContent = 'Enregistré'; await rafraichir() }))
  f.addEventListener('change', tenter(garder))
  f.addEventListener('submit', (e) => { e.preventDefault(); tenter(garder)() })
  boutons(d, {
    fermer: () => d.close(),
    sortir: tenter(async () => {
      const chemin = await demander('ou', x.nom)
      if (!chemin) return
      await gardien('exporter', id, chemin)
      message(`« ${chemin.split('/').at(-1)} » est sorti du coffre, en clair`, ['Montrer', () => demander('montrer', chemin)])
    }),
    prouver: async () => { d.close(); await prouver(id, rafraichir) },
    preuve: tenter(() => sortirPreuve(id, x.nom, p)),
    remettre: tenter(async () => { await gardien('reprendre', id); d.close(); await rafraichir(); message('Remis au registre') }),
    jeter: tenter(async () => {
      if (!await confirmer({ titre: 'Oublier cet exemplaire', texte: ['Il reste trente jours dans la corbeille du coffre, puis il est effacé.', `Après cela, rien ne dira plus à qui était ${enClair(x.ref)}.`], oui: 'Mettre à la corbeille', danger: true })) return
      await gardien('jeter', id)
      d.close()
      await rafraichir()
    }),
  })
  d.addEventListener('click', (e) => { if (e.target === d) d.close() })
  d.addEventListener('close', () => { v?.retirer(); d.remove() })
  d.showModal()
}
/** Le fichier .ots, à garder à côté du document : c'est lui que les autres vérifient. */
export async function sortirPreuve(id, nom, { etat }) {
  const chemin = await demander('ou', `${nom}.ots`)
  if (!chemin) return
  await gardien('preuveDans', id, chemin)
  message(etat === 'faite' ? 'La preuve est enregistrée. Gardez-la avec le document : opentimestamps.org la vérifie.' : 'La preuve est enregistrée, mais elle attend encore son bloc : reprenez-la quand la date sera prouvée.', ['Montrer', () => demander('montrer', chemin)])
}
