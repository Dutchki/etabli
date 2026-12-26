// Le carnet d'adresses, dans le coffre : à gauche les noms, à droite la carte de celui qu'on a choisi. Rien n'en sort seul : un
// courrier qui a besoin d'une adresse la demande, et la personne choisit ici laquelle (`choisirContact`).

import { cheminPropre, lisible } from '../commun/chemins.js'
import { message, montrer, prevenir, tenter } from '../commun/dialogue.js'
import { $, $$, attendre, boutons, html, pluriel, poser } from '../commun/html.js'
import { CIVILITES, GENRES_CONTACT, enLigne, nomContact, pourCourrier } from './carnet.js'
import { direSorti, proposerCorbeille } from './dehors.js'
import { tenir, uneSeule } from './fiche.js'
import { demander, gardien, longuement } from './liens.js'

const GENRES = { mobile: 'Mobile', domicile: 'Domicile', travail: 'Travail' }
const jour = (v) => { const [a, m, j] = String(v).startsWith('-') ? ['', ...v.slice(2).split('-')] : v.split('-'); return [j, m, a].filter(Boolean).join('/') }
/** « 24/06/1990 », ou « 24/06 » quand on ne sait pas l'année. */
const deJour = (t) => { const m = /^\s*(\d{1,2})[/. -](\d{1,2})(?:[/. -](\d{4}))?\s*$/.exec(t); return m ? `${m[3] ?? '-'}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '' }
/** Une adresse, sur plusieurs lignes, comme sur une enveloppe. */
const enveloppe = (a) => [a.rue, [a.cp, a.ville].filter(Boolean).join(' '), a.pays].filter(Boolean).join('\n')

let demande = '', groupe = null, choisi = null // `groupe` : null pour tous

export async function monter(racine, ctx) {
  let tous = [], vus = []
  poser(racine, html`<h1 class="as-masque">Contacts</h1>
    <div class="co-outils"><label class="as-masque" for="cq">Chercher un contact</label><input class="as-champ__saisie" id="cq" type="search" autocomplete="off" placeholder="Un nom, une ville, un numéro…" value="${demande}"><div class="et-choix" id="groupes" role="group" aria-label="Groupes"></div>
      <span class="et-actions co-apart"><button class="et-lien" type="button" data-faire="apporter" title="Un fichier .vcf, d’un téléphone ou d’un autre carnet">Apporter des contacts</button><button class="et-lien" type="button" data-faire="sortir-tout">Sortir une copie</button></span></div>
    <div class="ct-deux"><div id="liste"></div><section class="ct-carte" id="carte" aria-live="polite"></section></div>`)

  async function rafraichir() {
    [tous, vus] = await Promise.all([gardien('contacts'), gardien('contacts', { demande })])
    const groupes = [...new Set(tous.map((x) => x.groupe).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'))
    if (groupe !== null && !groupes.includes(groupe)) groupe = null
    if (groupe !== null) vus = vus.filter((x) => x.groupe === groupe)
    if (!vus.some((x) => x.id === choisi)) choisi = vus[0]?.id ?? null
    poser($('#groupes', racine), groupes.length ? html`<button type="button" data-faire="grouper" aria-pressed="${String(groupe === null)}">Tous<small>${tous.length}</small></button>${groupes.map((g) => html`<button type="button" data-faire="grouper" data-groupe="${g}" aria-pressed="${String(groupe === g)}">${lisible(g)}<small>${tous.filter((x) => x.groupe === g).length}</small></button>`)}` : '')
    $('.co-apart [data-faire=sortir-tout]', racine).hidden = !tous.length
    $('.ct-deux', racine).hidden = false
    if (!vus.length) {
      poser($('#liste', racine), tous.length ? html`<p class="et-vide">Rien ne correspond.</p>` : html`<div class="co-vide"><h2 class="et-rubrique" style="justify-content:center">Votre carnet d’adresses</h2><p>« Nouveau » ajoute un contact. « Apporter des contacts » lit le fichier .vcf d’un téléphone, de Google ou de Proton. Dans un courrier, « Prendre dans le carnet » remplit le destinataire.</p></div>`)
      return carte()
    }
    let lettre = ''
    poser($('#liste', racine), html`<ul class="ct-noms">${vus.map((x) => { const l = (x.contact.nom || x.titre).normalize('NFD')[0].toUpperCase(), tete = l !== lettre && html`<li class="ct-lettre" aria-hidden="true">${lettre = l}</li>`; return html`${tete}<li><button type="button" data-faire="choisir" data-id="${x.id}" ${x.id === choisi && 'aria-current="true"'}><b>${x.titre}</b>${x.contact.org && x.contact.org !== x.titre && html`<small>${x.contact.org}</small>`}</button></li>` })}</ul>`)
    carte()
  }
  const un = () => tous.find((x) => x.id === choisi)
  function carte() {
    const x = un(), zone = $('#carte', racine)
    zone.hidden = !x
    if (!x) return poser(zone, '')
    const c = x.contact, rang = (nom, genre) => (genre ? `${nom}, ${GENRES[genre].toLowerCase()}` : nom)
    const ligne = (nom, v, plus = '') => html`<dt>${nom}</dt><dd><span>${v}</span><span class="et-actions"><button class="et-lien" type="button" data-faire="copier" data-texte="${v}" aria-label="Copier : ${v}">Copier</button>${plus}</span></dd>`
    poser(zone, html`<h2>${x.titre}</h2><p class="ct-qui">${[c.civilite, c.fonction, c.org !== x.titre && c.org, x.groupe && `groupe ${lisible(x.groupe)}`].filter(Boolean).join(' · ')}</p>
      <dl class="ct-details">${(c.tels ?? []).map((t) => ligne(rang('Téléphone', t.genre), t.num))}${(c.mails ?? []).map((m) => ligne(rang('E-mail', m.genre), m.adr))}
        ${(c.adresses ?? []).map((a, i) => ligne(rang('Adresse', a.genre), enveloppe(a), html`<button class="et-lien" type="button" data-faire="ecrire" data-rang="${i}">Lui écrire</button>`))}
        ${c.site && ligne('Site', c.site)}${c.anniversaire && html`<dt>Naissance</dt><dd><span>${jour(c.anniversaire)}</span></dd>`}${c.note && html`<dt>Note</dt><dd><span>${c.note}</span></dd>`}</dl>
      <div class="et-actions"><button class="as-bouton as-bouton--petit" type="button" data-faire="modifier">Modifier</button>${!c.adresses?.length && html`<button class="et-lien" type="button" data-faire="ecrire">Lui écrire un courrier</button>`}<button class="et-lien" type="button" data-faire="sortir">Sortir sa carte</button><button class="et-lien et-lien--doux" type="button" data-faire="jeter">Mettre à la corbeille</button></div>`)
  }
  const sortir = async (nom, ids) => { const ou = await demander('ou', nom); if (!ou) return; const n = await gardien('sortirContacts', ou, ids); direSorti(ou.chemin, n > 1 ? `« ${ou.chemin.split('/').at(-1)} », ${n} contacts,` : undefined) }

  boutons(racine, {
    grouper: (b) => { groupe = b.dataset.groupe ?? null; tenter(rafraichir)() },
    choisir: (b) => { choisi = b.dataset.id; for (const x of $$('.ct-noms button', racine)) x.toggleAttribute('aria-current', x === b); carte() },
    copier: tenter(async (b) => { await demander('copier', b.dataset.texte); message('Copié') }),
    ecrire: tenter(async (b) => { const c = un().contact; await demander('ecrireA', pourCourrier(c, c.adresses?.[+b.dataset.rang || 0])) }),
    modifier: tenter(() => editerContact(choisi, ctx)),
    sortir: tenter(() => sortir(`${un().titre}.vcf`, [choisi])),
    'sortir-tout': tenter(() => sortir('Contacts.vcf', null)),
    jeter: tenter(async () => { const { id, titre } = un(); await gardien('jeter', id); await ctx.rafraichir(); message(`« ${titre} » est à la corbeille du coffre, pour trente jours`, ['Annuler', tenter(async () => { await gardien('reprendre', id); choisi = id; await ctx.rafraichir() })]) }),
    apporter: tenter(async () => apporter((await demander('choisir', 'contacts')).map((x) => x.chemin))),
  })
  async function apporter(chemins) {
    if (!chemins.length) return
    let ajoutes = 0, deja = 0, joints = 0, coupes = 0
    for (const c of chemins) { const r = await longuement((t) => message(`Contacts : ${t}`), 'importerContacts', c); ajoutes += r.ajoutes; deja += r.deja; joints += r.joints; coupes += r.coupes }
    await ctx.rafraichir()
    // Ce qui n'est pas entré n'est plus que dans le fichier : cela se dit avant de proposer de le jeter.
    if (joints || coupes) await prevenir({ chemin: 'coffre, contacts', titre: 'Tout n’est pas entré', texte: [joints && `${pluriel(joints, 'contact a une photo', 'contacts ont une photo')} ou un fichier joint : le carnet ne les prend pas.`, coupes && `${pluriel(coupes, 'note était trop longue', 'notes étaient trop longues')} : la fin manque.`, 'Le reste est dans le carnet ; ce qui n’a pas sa case est dans la note. Gardez ce fichier si vous tenez à ce qui manque.'].filter(Boolean) })
    proposerCorbeille(`${[ajoutes && pluriel(ajoutes, 'contact ajouté', 'contacts ajoutés'), deja && (ajoutes ? `${deja} déjà là` : 'Déjà tous dans le carnet')].filter(Boolean).join(', ')}. ${chemins.length > 1 ? 'Ces fichiers sont' : 'Ce fichier est'} encore en clair sur le disque.`, chemins)
  }
  $('#cq', racine).addEventListener('input', attendre(() => { demande = $('#cq', racine).value; tenter(rafraichir)() }, 120))
  await rafraichir()
  return {
    rafraichir,
    deposer: async (chemins) => { await demander('deposes', chemins); await apporter(chemins) },
    neuf: { contact: () => editerContact(null, ctx, { surCree: (id) => { choisi = id; demande = ''; groupe = null; $('#cq', racine).value = '' } }) },
  }
}

// ---------- la fiche ----------
const champ = (nom, libelle, valeur = '', taille = 'et-3', plus = '') => html`<label class="as-champ ${taille}"><span class="as-champ__libelle">${libelle}</span><input class="as-champ__saisie" name="${nom}" value="${valeur}" ${plus}></label>`
const genre = (v = '') => html`<select class="as-champ__saisie" name="genre" aria-label="Sorte">${GENRES_CONTACT.map((g) => html`<option value="${g}" ${g === v ? 'selected' : ''}>${GENRES[g] ?? 'Autre'}</option>`)}</select>`
const retirer = html`<button class="et-lien et-lien--doux" type="button" data-faire="retirer-ligne" aria-label="Retirer cette ligne">Retirer</button>`
const LIGNES = {
  tels: (x = {}) => html`<div class="ct-ligne" data-liste="tels"><input class="as-champ__saisie" name="num" type="tel" value="${x.num ?? ''}" placeholder="06 39 98 00 00" aria-label="Numéro">${genre(x.genre)}${retirer}</div>`,
  mails: (x = {}) => html`<div class="ct-ligne" data-liste="mails"><input class="as-champ__saisie" name="adr" type="email" value="${x.adr ?? ''}" placeholder="prenom@exemple.fr" aria-label="E-mail">${genre(x.genre)}${retirer}</div>`,
  adresses: (x = {}) => html`<div class="ct-ligne ct-ligne--adresse" data-liste="adresses"><textarea class="as-champ__saisie" name="rue" rows="2" placeholder="Numéro et rue, bâtiment, étage" aria-label="Rue">${x.rue ?? ''}</textarea><input class="as-champ__saisie" name="cp" value="${x.cp ?? ''}" placeholder="69000" aria-label="Code postal"><input class="as-champ__saisie" name="ville" value="${x.ville ?? ''}" placeholder="Ville" aria-label="Ville"><input class="as-champ__saisie" name="pays" value="${x.pays ?? ''}" placeholder="Pays, s’il n’est pas la France" aria-label="Pays">${genre(x.genre)}${retirer}</div>`,
}
const liste = (nom, titre, ajouter, l = []) => html`<fieldset class="ct-liste" data-nom="${nom}"><legend class="as-champ__libelle">${titre}</legend>${(l.length ? l : [{}]).map(LIGNES[nom])}<button class="et-lien" type="button" data-faire="ajouter-ligne" data-nom="${nom}">${ajouter}</button></fieldset>`
/** Ce que la fiche dit, tel que le carnet le garde. */
function lire(f) {
  const l = (nom) => $$(`[data-liste=${nom}]`, f).map((x) => Object.fromEntries($$('[name]', x).map((c) => [c.name, c.value])))
  return { ...Object.fromEntries(['civilite', 'prenom', 'nom', 'org', 'fonction', 'site', 'note'].map((k) => [k, f.elements[k].value])), anniversaire: deJour(f.elements.anniversaire.value), tels: l('tels'), mails: l('mails'), adresses: l('adresses') }
}

/**
 * La fiche d'un contact. Une fiche qui existe s'enregistre à mesure ; une neuve, quand on la ferme, d'un seul coup : à moitié tapée, elle
 * pourrait être prise pour un autre contact. `depart` : ce qu'un courrier en propose ; rien n'est gardé si on la ferme sans le dire.
 */
export const editerContact = uneSeule(async (id, { rafraichir }, { depart = null, dit: annonce = '', surCree = () => {} } = {}) => {
  const tous = await gardien('contacts'), x = id && tous.find((y) => y.id === id), c = x?.contact ?? depart ?? {}, groupes = [...new Set(tous.map((y) => y.groupe).filter(Boolean))]
  if (id && !x) throw new Error('Ce contact n’est plus dans le carnet.')
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-fenetre-large ct-fiche'
  d.setAttribute('aria-labelledby', 'ct-titre')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre, contacts</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <form class="as-fenetre__corps" autocomplete="off" novalidate><h2 id="ct-titre" class="as-titre as-titre--section-ecran">${id ? nomContact(c) : 'Nouveau contact'}</h2>${annonce && html`<p>${annonce}</p>`}
      <div class="et-grille"><label class="as-champ et-2"><span class="as-champ__libelle">Civilité</span><select class="as-champ__saisie" name="civilite">${CIVILITES.map((v) => html`<option value="${v}" ${v === (c.civilite ?? '') ? 'selected' : ''}>${v || 'Aucune'}</option>`)}</select></label>${champ('prenom', 'Prénom', c.prenom, 'et-2')}${champ('nom', 'Nom', c.nom, 'et-2')}${champ('org', 'Organisme', c.org)}${champ('fonction', 'Fonction ou service', c.fonction)}</div>
      ${liste('tels', 'Téléphones', 'Un autre numéro', c.tels)}${liste('mails', 'E-mails', 'Un autre e-mail', c.mails)}${liste('adresses', 'Adresses', 'Une autre adresse', c.adresses)}
      <div class="et-grille">${champ('site', 'Site', c.site)}${champ('anniversaire', html`Naissance <small>jj/mm/aaaa</small>`, c.anniversaire && jour(c.anniversaire), 'et-3', html`placeholder="24/06/1990"`)}
        <label class="as-champ et-3"><span class="as-champ__libelle">Groupe <small>Famille, Travail…</small></span><input class="as-champ__saisie" name="groupe" value="${lisible(x?.groupe ?? '')}" list="ct-groupes"><datalist id="ct-groupes">${groupes.map((g) => html`<option value="${lisible(g)}"></option>`)}</datalist></label>
        <label class="as-champ"><span class="as-champ__libelle">Note</span><textarea class="as-champ__saisie" name="note" rows="3">${c.note ?? ''}</textarea></label></div>
      <div class="et-question__choix">${!id && html`<button class="as-bouton" type="submit">${depart ? 'Garder dans le carnet' : 'Enregistrer'}</button>`}</div><p class="co-etat" role="status"></p></form>`)
  document.body.append(d)
  const f = $('form', d), dit = $('.co-etat', d)
  let etape = !id // une fiche neuve n'a pas de version d'avant : tout ce qui suit son premier enregistrement en est la suite
  const { change, bientot, fermer } = tenir(d, {
    dit,
    enregistrer: async () => {
      const r = await gardien('garderContact', id, lire(f), cheminPropre(f.elements.groupe.value), { suite: etape && !!id })
      if (!id && r.deja) message('Ce contact est déjà dans le carnet')
      if (!id) surCree(r.id)
      id = r.id
      etape = true
      await rafraichir()
    },
  })
  const touche = () => { change('contact'); if (id) { dit.textContent = 'Enregistrement…'; bientot() } }
  f.addEventListener('input', touche)
  f.addEventListener('submit', (e) => { e.preventDefault(); if (!id) change('contact'); fermer() })
  boutons(d, {
    fermer,
    'ajouter-ligne': (b) => { const t = document.createElement('template'); poser(t, LIGNES[b.dataset.nom]()); b.before(t.content); $('input, textarea', b.previousElementSibling).focus() },
    'retirer-ligne': (b) => { const l = b.closest('.ct-ligne'), seule = $$('.ct-ligne', l.parentElement).length === 1; if (seule) for (const x of $$('[name]', l)) x.value = ''; else l.remove(); touche() },
  })
  d.showModal()
  f.elements[depart || id ? 'prenom' : 'nom'].focus()
})

// ---------- en choisir un ----------
/**
 * Quelqu'un attend un contact : un courrier, l'atelier PDF. Un clic, et c'est fait. `adresses` : une ligne par adresse, quand il en a
 * plusieurs. `mefiant` : demandé par une page qui lit des fichiers peut-être piégés, et qui recevra ce qu'on choisit. Ce qu'on y tapait
 * peut finir ici : Entrée n'y choisit donc rien tant qu'on n'a pas cliqué dans cette fenêtre, ou pris les flèches.
 * @returns {Promise<{ titre: string, contact: object, adresse?: object } | null>}
 */
export async function choisirContact({ dit, adresses = true, mefiant = false }) {
  let l = await gardien('contacts')
  const eclater = (x) => (adresses && x.contact.adresses?.length ? x.contact.adresses.map((adresse) => ({ ...x, adresse })) : [x])
  return new Promise((repondre) => {
    let reponse = null
    const d = document.createElement('dialog')
    d.className = 'as-fenetre et-question ct-choisir'
    d.setAttribute('aria-labelledby', 'ct-choisir')
    poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre, contacts</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
      <div class="as-fenetre__corps"><h2 id="ct-choisir" class="as-titre as-titre--section-ecran">Quel contact ?</h2><p>${dit}</p>
        <label class="as-masque" for="ct-q">Chercher</label><input class="as-champ__saisie" id="ct-q" type="search" autocomplete="off" placeholder="Un nom, une ville…"><div id="ct-liste"></div></div>`)
    document.body.append(d)
    let lignes = [], voulu = !mefiant
    const boutonsDe = () => $$('[data-faire=prendre]', d)
    const rendre = () => {
      const la = boutonsDe().indexOf(document.activeElement) // la recherche finit après la flèche : la main reste dans la liste
      lignes = l.flatMap(eclater).slice(0, 60)
      poser($('#ct-liste', d), lignes.length ? html`<ul class="et-liste">${lignes.map((x, i) => html`<li class="et-ligne"><button class="et-ligne__texte" type="button" data-faire="prendre" data-rang="${i}"><b>${x.titre}</b><span>${[x.contact.org !== x.titre && x.contact.org, x.adresse ? enLigne(x.adresse) : x.contact.mails?.[0]?.adr ?? x.contact.tels?.[0]?.num].filter(Boolean).join(' · ')}</span></button></li>`)}</ul>` : html`<p class="et-vide">${$('#ct-q', d).value.trim() ? 'Rien ne correspond.' : 'Le carnet est vide : ajoutez-y d’abord un contact.'}</p>`)
      if (la >= 0) (boutonsDe().at(Math.min(la, lignes.length - 1)) ?? $('#ct-q', d)).focus()
    }
    const q = $('#ct-q', d), chercher = tenter(async () => { l = await gardien('contacts', { demande: q.value }); rendre() })
    const bientot = attendre(chercher, 120)
    q.addEventListener('input', bientot)
    boutons(d, { fermer: () => d.close(), prendre: (b) => { reponse = lignes[+b.dataset.rang]; d.close() } })
    // Taper cherche, où que soit la main ; Entrée prend le premier de ce qui est tapé, et non de la liste d'avant.
    d.addEventListener('keydown', (e) => { if (e.target === d && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) q.focus() })
    d.addEventListener('pointerdown', () => { voulu = true })
    // Les flèches vont d'une ligne à l'autre ; là, Entrée choisit celle où l'on est.
    d.addEventListener('keydown', async (e) => {
      const pas = { ArrowDown: 1, ArrowUp: -1 }[e.key]
      if (!pas) return
      e.preventDefault()
      if (document.activeElement === q) { bientot.annuler(); await chercher() } // la liste de ce qui est tapé, et non celle d'avant
      const l = boutonsDe(), i = l.indexOf(document.activeElement) + pas
      if (!l.length) return
      if (i < 0) q.focus()
      else l[Math.min(i, l.length - 1)].focus()
    })
    q.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter') return
      e.preventDefault()
      if (!q.value.trim()) return
      if (!voulu) return message('Cliquez sur le contact, ou descendez jusqu’à lui avec les flèches.')
      await chercher()
      if (lignes.length) { reponse = lignes[0]; d.close() }
    })
    d.addEventListener('click', (e) => { if (e.target === d) d.close() })
    d.addEventListener('close', () => { d.remove(); repondre(reponse) })
    rendre()
    montrer(d, null, true)
  })
}
