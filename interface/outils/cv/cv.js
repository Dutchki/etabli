// L'atelier d'un CV.

import { appeler } from '../../commun/api.js'
import { Atelier, Feuille } from '../../commun/atelier.js'
import { confirmer, message, saisir, tenter } from '../../commun/dialogue.js'
import { $, $$, attendre, boutons, html, pluriel, poser } from '../../commun/html.js'
import { choisirPhoto } from '../../commun/photo.js'
import { versions } from '../../documents/actions.js'
import { COULEURS, LARGEUR_COLONNE, LISTES, MODELES, NIVEAUX, POLICES, QR_CHAMPS, QR_LIENS, QR_NOMS, THEMES, VIDE, baseConnue, normBlocs, normZone, normaliser, nouveauCV, telInternational, titresDe } from './donnees.js'
import { S, base, estPvt, poserCV } from './etat.js'
import { comblerTrou, duree, ecrireMois, trierParDate, verifier } from './parcours.js'
import { adresseDe, deuxColonnes, espaceZone, interligneZone, rendre, tailleZone, texteBrut, visibles, zoneDe, zoneDuBloc } from './rendu.js'
import { resume } from './resume.js'

const demande = Object.fromEntries(new URLSearchParams(location.search))
let nom = ''
const donnees = () => ({ nom, base, cv: S })
const atelier = new Atelier('cv', () => ({ ...resume(nom, S), donnees: donnees() }), {
  id: demande.id ?? null, dossier: demande.dossier,
  surEtat: (t) => { $('#etat').textContent = t },
  recevoir: (d) => { ouvrir(d); remplir(); rendreFeuille() },
  sorties: {
    quoi: 'Le CV', pages: () => pagesDuCV,
    pret: async () => {
      rendreFeuille() // ce qui vient d'être tapé y est
      const n = rendre().aCompleter
      return !n || confirmer({ titre: 'Des passages sont à compléter', texte: `${pluriel(n, 'passage')} entre crochets, en jaune sur la feuille. Continuer quand même ?`, oui: 'Continuer' })
    },
  },
})
const feuille = new Feuille({ scene: $('#scene'), boite: $('#boite'), echelle: $('#echelle'), feuille: $('#sheet'), zoom: $('#zoom') })

function ouvrir(d) {
  const b = baseConnue(d.base)
  nom = d.nom || 'CV'
  poserCV(normaliser(d.cv, b), b)
}

// ---------- la feuille ----------
let hauteurPage = 0, pagesDuCV = 1
function rendreFeuille() {
  const f = $('#sheet'), r = rendre()
  f.className = `sheet t-${S.theme}`
  for (const [k, v] of Object.entries(r.variables)) v ? f.style.setProperty(k, v) : f.style.removeProperty(k)
  f.innerHTML = r.html // `rendre` a protégé tout ce qui est tapé
  $('#reste').textContent = r.aCompleter ? `${pluriel(r.aCompleter, 'passage')} à compléter` : ''
  document.title = resume(nom, S).nomFichier
  $('#nom').textContent = nom
  mesurer()
  rendreParcours()
}
function mesurer() {
  const f = $('#sheet')
  if (!hauteurPage) {
    const x = document.createElement('div')
    x.style.cssText = 'position:absolute;visibility:hidden;height:297mm;width:1px'
    document.body.append(x)
    hauteurPage = x.getBoundingClientRect().height
    x.remove()
  }
  for (const g of $$('.page-guide', f)) g.remove()
  Object.assign(f.style, { height: '', overflow: '', minHeight: '297mm' })
  // Le bas réel du contenu, sans dépendre du zoom.
  const cadre = f.getBoundingClientRect(), k = cadre.height / f.offsetHeight || 1
  const bas = Math.max(0, ...$$('.cv-sec, .head, .band, .contact, .ph, .cv-row, .sb-top, .qr-box', f).map((x) => (x.getBoundingClientRect().bottom - cadre.top) / k))
  const marge = (hauteurPage * 6) / 297
  const pages = bas <= hauteurPage - marge ? 1 : Math.ceil((bas + marge) / hauteurPage)
  pagesDuCV = pages
  if (pages === 1) Object.assign(f.style, { height: '297mm', overflow: 'hidden' })
  else {
    f.style.minHeight = `${pages * 297}mm`
    for (let i = 1; i < pages; i++) {
      const g = document.createElement('div')
      g.className = 'page-guide'
      g.style.top = `${i * hauteurPage}px`
      g.innerHTML = `<span>page ${i + 1}</span>`
      f.append(g)
    }
  }
  $('#pages').textContent = pages === 1 ? 'Tient sur 1 page' : pluriel(pages, 'page')
  $('#deborde').hidden = pages === 1
  if (pages > 1) $('#deborde p').textContent = `Le CV déborde sur ${pages} pages : baissez la densité, ou masquez une entrée.`
  feuille.caler()
}
const redessiner = attendre(rendreFeuille, 60)
const change = () => { redessiner(); atelier.touche() }

// ---------- le formulaire ----------
const lire = (chemin) => chemin.split('.').reduce((o, k) => o?.[k], S)
const ecrire = (chemin, v) => { const c = chemin.split('.'), k = c.pop(); c.reduce((o, x) => o[x], S)[k] = v }
const fr = (n, d) => n.toFixed(d).replace('.', ',')

function remplir() {
  $('#nom-cv').value = nom
  for (const el of $$('[data-seul]')) el.hidden = base !== el.dataset.seul
  for (const el of $$('[data-sauf]')) el.hidden = base === el.dataset.sauf
  for (const el of $$('[data-lie]')) el.value = lire(el.dataset.lie) ?? ''
  rendreApparence()
  rendrePhoto()
  rendreQr()
  rendreZones()
  rendreBlocs()
  resumer()
  for (const l of Object.keys(LISTES)) rendreListe(l)
}
function resumer() {
  $('#r-identite').textContent = [S.ident.prenom, S.ident.nom].filter(Boolean).join(' ')
  $('#r-coordonnees').textContent = [S.contact.tel, S.contact.email].filter(Boolean).join(', ')
  $('#r-apparence').textContent = THEMES.find(([t]) => t === S.theme)?.[1].split(',')[0] ?? ''
  $('#densite').textContent = `${fr(tailleZone(null), 1)} pt`
}
function rendreApparence() {
  const nb = S.theme === 'sobre'
  $('#couleur').hidden = nb
  $('#colonnes').hidden = !nb
  $('#competences option[value=tags]').disabled = nb
  if (nb && S.skillStyle === 'tags') S.skillStyle = 'blocks'
  $('#competences').value = S.skillStyle
  for (const b of $$('#colonnes button')) b.setAttribute('aria-pressed', String(+b.dataset.n === S.cols))
  for (const b of $$('[data-faire=langue]')) b.setAttribute('aria-pressed', String(b.dataset.langue === S.titlesLang))
  poser($('#couleurs'), html`${COULEURS.map(([c, n]) => html`<button type="button" data-faire="couleur" data-c="${c}" style="background:${c}" title="${n}" aria-label="${n}" aria-pressed="${String(S.accent.toLowerCase() === c.toLowerCase())}"></button>`)}<label>Autre<input type="color" id="autre-couleur" value="${S.accent}"></label>`)
}
function rendrePhoto() {
  const p = S.photo
  poser($('#photo'), p.src ? html`<img alt="Votre photo" src="${p.src}" style="object-position:${p.x}% ${p.y}%;transform:scale(${p.zoom});transform-origin:${p.x}% ${p.y}%">` : 'Pas de photo')
  for (const b of $$('[data-faire=forme]')) b.setAttribute('aria-pressed', String(b.dataset.forme === p.shape))
}
function rendreQr() {
  poser($('#qr'), html`${QR_LIENS.map((k) => html`<label class="as-case et-2" style="font-size:14px"><input type="checkbox" data-qr="${k}" ${S.qr[k] ? 'checked' : ''}>${QR_NOMS[k]}</label>`)}
    <label class="as-champ et-3"><span class="as-champ__libelle">Place</span><select class="as-champ__saisie" data-qr="pos"><option value="head">À droite du nom</option><option value="side" ${S.qr.pos === 'side' ? 'selected' : ''}>Sous les coordonnées</option></select></label>
    <label class="at-curseur et-3"><span>Taille</span><input type="range" data-qr="size" min="12" max="32" step="1" value="${S.qr.size}"><output>${S.qr.size} mm</output></label>
    <label class="as-case" style="font-size:14px"><input type="checkbox" data-qr="caption" ${S.qr.caption ? 'checked' : ''}>Une légende sous chaque code</label>`)
  const sans = QR_LIENS.filter((k) => S.qr[k] && !adresseDe(k, S.contact[k]))
  $('#qr-aide').textContent = [
    sans.length > 0 && `${sans.map((k) => `« ${QR_CHAMPS[k]} »`).join(' et ')} : ${sans.length > 1 ? 'ces cases ne contiennent' : 'cette case ne contient'} pas de lien, le code n’apparaît pas.`,
    S.qr.pos === 'side' && !deuxColonnes() && 'Avec une seule colonne, les codes se placent en haut.',
  ].filter(Boolean).join(' ')
}

// ---------- les listes ----------
const ouvertes = new Set() // « exp-0 » : les entrées dépliées
function rendreListe(l) {
  const { champs, nom: nommer, vide } = LISTES[l]
  poser($(`[data-liste=${l}]`), html`${S[l].map((entree, i) => html`
    <details class="cv-entree ${entree.hidden ? 'cv-entree--masquee' : ''}" data-l="${l}" data-i="${i}" ${ouvertes.has(`${l}-${i}`) ? 'open' : ''}><summary><b>${nommer(entree) || vide}</b>
      <button class="et-lien et-lien--doux" type="button" data-faire="monter" ${i ? '' : 'disabled'} aria-label="Monter" title="Monter">↑</button><button class="et-lien et-lien--doux" type="button" data-faire="descendre" ${i < S[l].length - 1 ? '' : 'disabled'} aria-label="Descendre" title="Descendre">↓</button>
      <button class="et-lien et-lien--doux" type="button" data-faire="masquer">${entree.hidden ? 'Afficher' : 'Masquer'}</button><button class="et-lien et-lien--doux" type="button" data-faire="retirer">Retirer</button></summary>
      <div class="et-grille">${champs.filter((c) => !c.seul || c.seul === base).map((c0) => {
        const c = { ...c0, ...c0.pour?.[base] }
        return html`<label class="as-champ ${c.large ? '' : 'et-3'}"><span class="as-champ__libelle">${c.l}${c.sub && html` <small>${c.sub}</small>`}</span>${c.lignes ? html`<textarea class="as-champ__saisie" rows="${c.lignes}" data-champ="${c.k}" placeholder="${c.ph ?? ''}">${entree[c.k]}</textarea>` : html`<input class="as-champ__saisie" data-champ="${c.k}" value="${entree[c.k]}" placeholder="${c.ph ?? ''}" ${c.suggestions && html`list="${c.suggestions}"`}>`}</label>`
      })}</div></details>`)}`)
  const n = S[l].length, v = visibles(S[l]).length
  $(`[data-compte=${l}]`).textContent = !n ? 'vide' : v === n ? pluriel(n, 'entrée') : `${v} affichée${v > 1 ? 's' : ''} sur ${n}`
}
const deEntree = (b) => { const d = b.closest('.cv-entree'); return { l: d.dataset.l, i: +d.dataset.i } }
function deplacer({ l, i }, pas) {
  const j = i + pas
  if (j < 0 || j >= S[l].length) return
  S[l].splice(j, 0, S[l].splice(i, 1)[0])
  const [a, b] = [`${l}-${i}`, `${l}-${j}`], oa = ouvertes.has(a), ob = ouvertes.has(b)
  oa ? ouvertes.add(b) : ouvertes.delete(b)
  ob ? ouvertes.add(a) : ouvertes.delete(a)
  rendreListe(l)
  change()
}
/** Déplie la rubrique et l'entrée, et met le curseur dans la case à compléter. */
function montrerChamp(l, i, champ) {
  ouvertes.add(`${l}-${i}`)
  rendreListe(l)
  $(`[data-rubrique=${l}]`).open = true
  const el = $(`[data-liste=${l}] [data-i="${i}"] [data-champ=${champ}]`)
  el?.focus()
  el?.select?.()
  el?.scrollIntoView({ block: 'center' })
}

// ---------- les blocs et les colonnes ----------
const ALIGNER = [['auto', 'Selon la mise en page'], ['justify', 'Justifié'], ['left', 'À gauche']]
const choixAligner = (v, attributs) => html`<label class="cv-reglage"><span>Alignement</span><select class="as-champ__saisie" ${attributs}>${ALIGNER.map(([id, n]) => html`<option value="${id}" ${id === v ? 'selected' : ''}>${n}</option>`)}</select></label>`
const REGLAGES_ZONE = [['size', 'Taille du texte', 75, 125, 1], ['lh', 'Interligne', -0.2, 0.3, 0.01], ['gap', 'Entre les blocs', 0, 250, 5], ['width', 'Largeur', 45, 95, 1]]
const REGLAGES_BLOC = [['size', 'Taille du texte', 70, 140, 1], ['lh', 'Interligne', -0.2, 0.3, 0.01], ['bx', 'Espace au-dessus', -3, 12, 0.5]]
const largeur = () => S.zones.side.width || LARGEUR_COLONNE[S.theme] || 63
const ditZone = (z, k) => ({ size: () => `${fr(tailleZone(z), 1)} pt`, lh: () => fr(interligneZone(z), 2), gap: () => `${fr(espaceZone(z) * (S.theme === 'classique' ? 0.8 : 1), 1)} mm`, width: () => `${largeur()} mm` })[k]()
const ditBloc = (c, k) => { const B = S.blk[c], z = zoneDuBloc(c); return { size: () => `${fr((tailleZone(z) * B.size) / 100, 1)} pt`, lh: () => fr(interligneZone(z) + B.lh, 2), bx: () => (B.bx ? `${B.bx > 0 ? '+' : '−'}${fr(Math.abs(B.bx), 1)} mm` : 'normal') }[k]() }
const regles = (c) => { const B = S.blk[c]; return B.size !== 100 || B.lh || B.bx || B.align !== 'auto' || !B.title }
const blocsOuverts = new Set()

function rendreZones() {
  const deux = deuxColonnes()
  poser($('#zones'), html`${['side', 'main'].filter((z) => z === 'main' || deux).map((z) => html`
    <div class="cv-zone" data-zone="${z}"><div><b>${z === 'side' ? 'Colonne' : deux ? 'Partie principale' : 'Tout le CV'}</b><button class="et-lien et-lien--doux" type="button" data-faire="zone-defaut">Par défaut</button></div>
      ${REGLAGES_ZONE.filter(([k]) => k !== 'width' || z === 'side').map(([k, l, min, max, pas]) => html`<label class="cv-reglage"><span>${l}</span><input type="range" data-reglage="${k}" min="${min}" max="${max}" step="${pas}" value="${k === 'width' ? largeur() : S.zones[z][k]}"><output>${ditZone(z, k)}</output></label>`)}
      ${choixAligner(S.zones[z].align, html`data-reglage="align"`)}</div>`)}`)
}
function rendreBlocs() {
  const deux = deuxColonnes()
  const reglages = (c, section) => blocsOuverts.has(c) && html`<div class="cv-bloc__reglages">
    ${REGLAGES_BLOC.filter(([k]) => k !== 'bx' || section).map(([k, l, min, max, pas]) => html`<label class="cv-reglage"><span>${l}</span><input type="range" data-reglage="${k}" min="${min}" max="${max}" step="${pas}" value="${S.blk[c][k]}"><output>${ditBloc(c, k)}</output></label>`)}
    ${c !== 'contact' && choixAligner(S.blk[c].align, html`data-reglage="align"`)}
    ${section && html`<label class="as-case" style="font-size:14px;margin-top:var(--px-2)"><input type="checkbox" data-reglage="title" ${S.blk[c].title ? 'checked' : ''}>Afficher le titre du bloc</label>`}
    <p style="margin-top:var(--px-1)"><button class="et-lien et-lien--doux" type="button" data-faire="bloc-defaut">Par défaut</button></p></div>`
  const regler = (c) => html`<button class="et-lien ${regles(c) ? '' : 'et-lien--doux'}" type="button" data-faire="regler" aria-expanded="${String(blocsOuverts.has(c))}">${regles(c) ? 'Réglé' : 'Régler'}</button>`
  poser($('#blocs'), html`<div class="cv-bloc" data-bloc="contact"><div class="cv-bloc__ligne"><span style="flex:1">Coordonnées <small class="ca-doux">toujours en haut</small></span>${regler('contact')}</div>${reglages('contact', S.theme === 'sobre' && S.cols !== 1)}</div>
    ${S.sections.map((s, i) => html`<div class="cv-bloc" data-bloc="${s.key}" data-i="${i}"><div class="cv-bloc__ligne"><input type="checkbox" data-section="on" ${s.on ? 'checked' : ''} aria-label="Afficher ${s.title}"><input class="as-champ__saisie" data-section="title" value="${s.title}" aria-label="Titre du bloc">
      ${deux && html`<select class="as-champ__saisie" data-section="zone" aria-label="Place du bloc"><option value="side" ${zoneDe(s) === 'side' ? 'selected' : ''}>Colonne</option><option value="main" ${zoneDe(s) === 'main' ? 'selected' : ''}>Principal</option></select>`}
      ${regler(s.key)}<button class="et-lien et-lien--doux" type="button" data-faire="bloc-monter" ${i ? '' : 'disabled'} aria-label="Monter">↑</button><button class="et-lien et-lien--doux" type="button" data-faire="bloc-descendre" ${i < S.sections.length - 1 ? '' : 'disabled'} aria-label="Descendre">↓</button></div>${reglages(s.key, true)}</div>`)}`)
}
function relireReglages() {
  for (const el of $$('#zones [data-reglage]')) { const o = el.parentElement.querySelector('output'); if (o) o.textContent = ditZone(el.closest('[data-zone]').dataset.zone, el.dataset.reglage) }
  for (const el of $$('#blocs [data-reglage]')) { const o = el.parentElement.querySelector('output'); if (o) o.textContent = ditBloc(el.closest('[data-bloc]').dataset.bloc, el.dataset.reglage) }
}

// ---------- le parcours, pour le Canada ----------
function rendreParcours() {
  if (!estPvt()) return
  const v = verifier(S), reste = v.dates.length + v.infos.length + (v.majorite.erreur ? 1 : 0) + (v.desordre ? 1 : 0)
  const entre = v.depart !== null && v.depart <= v.auj ? ` entre ${ecrireMois(v.depart)} et ${ecrireMois(v.auj)}` : ''
  const [court, long] = !v.datees ? ['dates à ajouter', 'Ajoutez vos formations et vos expériences avec leurs dates : la vérification se fait au fur et à mesure.']
    : v.trous.length ? [pluriel(v.trous.length, 'trou'), `${pluriel(v.trous.length, 'période')} sans activité${entre} : dites ce que vous faisiez.`]
      : reste ? ['à compléter', `Aucun trou${entre}, mais il reste des informations à compléter.`] : ['complet', `Parcours complet : aucun trou${entre}.`]
  $('#r-parcours').textContent = court
  const debut = { absente: `Indiquez le mois de vos 18 ans${v.depart !== null ? ` : en attendant, la vérification part de votre date la plus ancienne (${ecrireMois(v.depart)})` : ''}.`, annee: 'Indiquez aussi le mois de vos 18 ans, par exemple 06/2020.', illisible: 'Le mois de vos 18 ans est illisible : écrivez-le sous la forme MM/AAAA.' }[v.majorite.erreur]
  const liste = (titre, l) => l.length > 0 && html`<div class="cv-manque"><p class="et-genre">${titre}</p><ul>${l.map((x) => html`<li><span><b>${x.nom.length > 70 ? `${x.nom.slice(0, 68)}…` : x.nom}</b> : ${x.dit}</span><button class="et-lien" type="button" data-faire="completer" data-l="${x.liste}" data-i="${x.i}" data-c="${x.champ}">Compléter</button></li>`)}</ul></div>`
  poser($('#parcours'), html`<div class="et-note ${v.trous.length || reste ? 'et-note--appui' : ''}" style="margin-top:var(--px-3)"><p><b>${long}</b></p>${debut && html`<p>${debut}</p>`}${v.desordre && html`<p>Des lignes ne vont pas du plus récent au plus ancien : utilisez « Trier ».</p>`}</div>
    ${v.trous.length > 0 && html`<div class="cv-manque"><p class="et-genre">Périodes à expliquer</p><ul>${v.trous.map((t) => html`<li><span><b>${ecrireMois(t.debut)} – ${ecrireMois(t.fin)}</b> (${duree(t.fin - t.debut + 1)})</span><button class="et-lien" type="button" data-faire="combler" data-a="${t.debut}" data-b="${t.fin}">Ajouter cette période</button></li>`)}</ul></div>`}
    ${liste('Dates à corriger', v.dates)}${liste('Autres informations', v.infos)}`)
}

// ---------- ce qui est tapé ----------
$('form').addEventListener('submit', (e) => e.preventDefault())
$('form').addEventListener('toggle', (e) => { const d = e.target; if (d.matches('.cv-entree')) { const cle = `${d.dataset.l}-${d.dataset.i}`; d.open ? ouvertes.add(cle) : ouvertes.delete(cle) } }, true)
$('form').addEventListener('input', (e) => {
  const el = e.target, valeur = el.type === 'checkbox' ? el.checked : el.type === 'range' || 'nombre' in el.dataset ? parseFloat(el.value) : el.value
  if (el.id === 'nom-cv') nom = el.value.trim() || 'CV'
  else if (el.id === 'autre-couleur') { S.accent = el.value; for (const b of $$('#couleurs button')) b.setAttribute('aria-pressed', 'false') }
  else if (el.dataset.lie) {
    ecrire(el.dataset.lie, valeur)
    if (el.dataset.lie.startsWith('photo.')) rendrePhoto()
    if (el.dataset.lie.startsWith('contact.')) rendreQr()
    if (el.dataset.lie === 'theme') { rendreApparence(); rendreZones(); rendreBlocs(); rendreQr() }
    if (el.dataset.lie === 'density') relireReglages()
    resumer()
  } else if (el.dataset.champ) {
    const { l, i } = deEntree(el)
    S[l][i][el.dataset.champ] = el.value
    $('summary b', el.closest('.cv-entree')).textContent = LISTES[l].nom(S[l][i]) || LISTES[l].vide
  } else if (el.dataset.qr) {
    S.qr[el.dataset.qr] = valeur
    if (el.type === 'range') el.nextElementSibling.textContent = `${valeur} mm`
    else rendreQr()
  } else if (el.dataset.section) {
    S.sections[el.closest('[data-i]').dataset.i][el.dataset.section] = valeur
    if (el.dataset.section === 'zone') relireReglages()
  } else if (el.dataset.reglage) {
    const zone = el.closest('[data-zone]'), k = el.dataset.reglage
    ;(zone ? S.zones[zone.dataset.zone] : S.blk[el.closest('[data-bloc]').dataset.bloc])[k] = valeur
    relireReglages()
  } else return
  change()
})

// ---------- les commandes ----------
const enregistre = (action) => tenter(async () => { atelier.change ||= !atelier.id; await atelier.enregistrer(); if (atelier.id) await action(atelier.id) })
const deplacerBloc = (pas) => (b) => {
  const i = +b.closest('[data-i]').dataset.i, j = i + pas
  if (j < 0 || j >= S.sections.length) return
  S.sections.splice(j, 0, S.sections.splice(i, 1)[0])
  rendreBlocs()
  change()
}

boutons(document.body, {
  accueil: () => appeler('app.accueil'),
  agrandir: () => feuille.changer(0.1),
  reduire: () => feuille.changer(-0.1),
  copier: tenter(async () => { await appeler('app.copier', texteBrut()); message('CV copié en texte') }),
  dupliquer: enregistre(async (id) => {
    const titre = await saisir({ titre: 'Dupliquer ce CV', libelle: 'Nom du nouveau CV', valeur: `${nom} (copie)`, oui: 'Dupliquer' })
    if (titre) { const n = await appeler('documents.dupliquer', id, titre); await appeler('documents.ouvrir', 'cv', { id: n.id }) }
  }),
  montrer: enregistre((id) => appeler('documents.montrer', id)),
  versions: enregistre(async (id) => {
    if (!(await appeler('documents.versions', id)).length) return message('Pas encore de version gardée : il y en a une à chaque PDF')
    await versions({ id, titre: nom })
  }),
  fiche: tenter(async () => {
    const f = await appeler('fiche.lire')
    const neuf = nouveauCV(base, f)
    for (const [ou, cles] of [['ident', ['prenom', 'nom']], ['contact', Object.keys(S.contact)]]) for (const k of cles) if (neuf[ou][k] && !/^\[/.test(neuf[ou][k])) S[ou][k] = neuf[ou][k]
    if (estPvt() && f.tel) S.contact.tel = telInternational(f.tel)
    if (f.photo?.src && !S.photo.src && !estPvt()) S.photo = { ...S.photo, ...f.photo, shape: S.photo.shape }
    remplir()
    change()
    message('Votre fiche est reprise')
  }),
  couleur: (b) => { S.accent = b.dataset.c; rendreApparence(); change() },
  colonnes: (b) => { S.cols = +b.dataset.n; rendreApparence(); rendreZones(); rendreBlocs(); rendreQr(); change() },
  langue: (b) => { S.titlesLang = b.dataset.langue; const t = titresDe(base, S.titlesLang); for (const s of S.sections) s.title = t[s.key]; rendreApparence(); rendreBlocs(); change() },
  photo: tenter(async () => { const src = await choisirPhoto(); if (src) { Object.assign(S.photo, { src, zoom: 1, x: 50, y: 35 }); remplir(); change() } }),
  'sans-photo': () => { S.photo.src = ''; rendrePhoto(); change() },
  forme: (b) => { S.photo.shape = b.dataset.forme; rendrePhoto(); change() },
  ajouter: (b) => { const l = b.dataset.l; S[l].push({ ...VIDE[l] }); ouvertes.add(`${l}-${S[l].length - 1}`); rendreListe(l); $(`[data-liste=${l}] .cv-entree:last-child [data-champ]`).focus(); change() },
  monter: (b) => deplacer(deEntree(b), -1),
  descendre: (b) => deplacer(deEntree(b), 1),
  masquer: (b) => { const { l, i } = deEntree(b); S[l][i].hidden = !S[l][i].hidden; rendreListe(l); change() },
  retirer: tenter((b) => {
    const { l, i } = deEntree(b), [parti] = S[l].splice(i, 1)
    ouvertes.clear()
    rendreListe(l)
    change()
    message(`« ${LISTES[l].nom(parti) || LISTES[l].vide} » est retiré`, ['Annuler', () => { S[l].splice(i, 0, parti); rendreListe(l); change() }])
  }),
  'zone-defaut': (b) => { const z = b.closest('[data-zone]').dataset.zone; S.zones[z] = normZone(null, z === 'side'); rendreZones(); relireReglages(); change() },
  'bloc-defaut': (b) => { const c = b.closest('[data-bloc]').dataset.bloc; S.blk[c] = normBlocs()[c]; rendreBlocs(); change() },
  regler: (b) => { const c = b.closest('[data-bloc]').dataset.bloc; blocsOuverts.has(c) ? blocsOuverts.delete(c) : blocsOuverts.add(c); rendreBlocs() },
  'bloc-monter': deplacerBloc(-1),
  'bloc-descendre': deplacerBloc(1),
  trier: () => { for (const l of ['form', 'exp', 'autres']) { S[l] = trierParDate(S[l]); rendreListe(l) } ouvertes.clear(); change(); message('Trié du plus récent au plus ancien') },
  completer: (b) => montrerChamp(b.dataset.l, +b.dataset.i, b.dataset.c),
  combler: (b) => { const i = comblerTrou(S.autres, +b.dataset.a, +b.dataset.b); ouvertes.clear(); change(); montrerChamp('autres', i, 'activite'); message('Période ajoutée : écrivez ce que vous faisiez') },
})

// ---------- au départ ----------
poser($('#theme'), html`${THEMES.map(([id, n]) => html`<option value="${id}">${n}</option>`)}`)
poser($('#police'), html`${POLICES.map(([id, n]) => html`<option value="${id}">${n}</option>`)}`)
poser($('#niveaux'), html`${NIVEAUX.map((n) => html`<option value="${n}">`)}`)
await tenter(async () => {
  if (demande.id) { const doc = await appeler('documents.lire', demande.id); ouvrir(doc.donnees); atelier.connaitre(doc); return doc.par === 'claude' && atelier.surEtat('Écrit par Claude, à relire') }
  const b = baseConnue(demande.base)
  ouvrir({ nom: MODELES.find((m) => m.base === b)?.nom ?? 'CV', base: b, cv: nouveauCV(b, await appeler('fiche.lire')) })
  atelier.surEtat('Pas encore enregistré')
})()
if (!S) poserCV(normaliser(null, 'it'), 'it')
remplir()
rendreFeuille()
if (!demande.id) $('#nom-cv').select()
document.fonts.ready.then(() => { rendreFeuille(); atelier.faire(demande.faire) })
document.fonts.addEventListener('loadingdone', mesurer)
