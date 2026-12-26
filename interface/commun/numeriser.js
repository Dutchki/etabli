// La fenêtre « Numériser », la même dans l'atelier PDF et dans le coffre : une feuille après l'autre, montrée à mesure qu'elle arrive.
// Elle rend un PDF, une page par feuille, à sa taille réelle. Rien n'en est écrit sur le disque.

import { confirmer, message, montrer, tenter } from './dialogue.js'
import { $, boutons, html, pluriel, poser } from './html.js'
import { enPdf } from './pdf-images.js'
import { Page } from './pnm.js'

const HABITUDE = 'numeriser', LARGE = 560 // l'aperçu, en points
const PHOTO = 600 // à partir de là, c'est une photo : ses teintes ne se touchent pas
const FORMATS = { a4: ['Feuille A4', 210, 297], photo: ['10 × 15 cm', 100, 150], carte: ['Carte, 9 × 6 cm', 90, 60], vitre: ['Toute la vitre', 1000, 1000] }
const FINESSES = { 300: 'Un document', 150: 'Un brouillon, plus vite', 600: 'Une photo, plus lentement' }
const retenu = () => { try { return JSON.parse(localStorage.getItem(HABITUDE)) ?? {} } catch { return {} } }
const retenir = (x) => { try { localStorage.setItem(HABITUDE, JSON.stringify(x)) } catch { /* le navigateur n'en garde rien */ } }
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
/** Avec l'heure : deux documents du même jour ne se confondent pas. */
export const nomDuJour = (d = new Date()) => `Numérisé le ${d.getDate() === 1 ? '1er' : d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()} à ${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`

/** Par le processus principal : la fenêtre du coffre passe la sienne (`voie`). Les octets d'une page arrivent à part, sous son numéro. */
export async function voieOrdinaire() {
  const { appeler, sur } = await import('./api.js')
  return { connus: () => appeler('numerisation.connus'), chercher: () => appeler('numerisation.chercher'), page: (o) => appeler('numerisation.page', o), arreter: () => appeler('numerisation.arreter'), relier: () => appeler('app.accueil', 'scanner'), sur: (f) => sur('numerisation', f) }
}

/** Le JPEG d'une page, dessinée par bandes : une feuille à 600 points par pouce tient mal deux fois en mémoire ; et son aperçu. */
async function enJpeg(p, blanchir, qualite) {
  const toile = new OffscreenCanvas(p.l, p.h), c = toile.getContext('2d', { alpha: false }), niveaux = blanchir ? p.blanchir() : null
  for (let y = 0; y < p.h; y += 512) { const { data, width, height } = p.image(y, Math.min(p.h, y + 512), 1, niveaux); c.putImageData(new ImageData(data, width, height), 0, y); if (y % 2048 === 0) await new Promise((ok) => { setTimeout(ok) }) }
  const image = await createImageBitmap(toile, { resizeWidth: Math.min(LARGE, p.l), resizeHeight: Math.max(1, Math.round(p.h * Math.min(LARGE, p.l) / p.l)), resizeQuality: 'medium' })
  return { octets: new Uint8Array(await (await toile.convertToBlob({ type: 'image/jpeg', quality: qualite })).arrayBuffer()), image }
}

/**
 * @param {{ voie?: object, chemin?: string, prudent?: boolean, garder?: (pdf: { nom: string, type: string, octets: Uint8Array }) => Promise<any>, ranger?: boolean, surReste?: (pages: number) => void, surPages?: (elles: { pdf: () => Uint8Array | null, clore: () => void }) => void }} o
 *   `prudent` : voir `montrer` ; `garder` : range le PDF, et s'il n'y arrive pas la fenêtre reste ouverte, avec ses pages ; `ranger` : le
 *   bouton dit « Ranger », et non « Terminer » ; `surReste` : combien de pages ne sont encore que dans cette fenêtre ; `surPages` reçoit de quoi
 *   en faire un PDF à tout moment, si tout doit se fermer d'un coup, et de quoi la fermer une fois qu'elles sont prises
 * @returns {Promise<{ nom: string, type: string, octets: Uint8Array } | null>}
 */
export async function numeriser({ voie = null, chemin = 'pdf', prudent = false, garder = null, ranger = !!garder, surReste = () => {}, surPages = () => {} } = {}) {
  const v = voie ?? await voieOrdinaire(), choix = { finesse: 300, format: 'a4', couleur: true, blanchir: true, scanner: '', ...retenu() }, pages = []
  let scanners = [], soucis = [], etat = 'cherche', numero = 0, arrive = null, dessinees = 0, dit = '', vue = -1 // la page montrée, ou la vitre
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-fenetre-large nu-fenetre'
  d.setAttribute('aria-labelledby', 'nu-titre')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">${chemin}, numériser</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><h2 id="nu-titre" class="as-titre as-titre--section-ecran">Numériser</h2>
      <div class="nu-deux"><div><div class="nu-vitre"><div class="nu-feuille" id="nu-feuille" data-theme="jour"><canvas id="nu-toile" width="1" height="1" role="img" aria-label="La feuille"></canvas><i class="nu-fil" id="nu-fil" hidden></i><p class="nu-pose" id="nu-pose">Posez la feuille contre la vitre, dans le coin marqué, puis fermez le couvercle.</p></div></div><p class="nu-gestes" id="nu-gestes"></p></div>
        <div><form id="nu-reglages" class="et-grille" autocomplete="off"></form><p class="nu-dit" id="nu-dit" role="status"></p><div class="et-question__choix" id="nu-choix"></div>
          <div class="nu-pages" id="nu-pages" role="group" aria-label="Pages déjà numérisées"></div></div></div></div>`)
  document.body.append(d)
  surPages({ pdf: () => (pages.length ? enPdf(pages) : null), clore: () => { if (etat === 'numerise') v.arreter(); d.close() } })
  const f = $('#nu-reglages', d), toile = $('#nu-toile', d), c = toile.getContext('2d'), fil = $('#nu-fil', d)
  const scanner = () => scanners.find((s) => s.id === choix.scanner) ?? scanners[0]

  function reglages() {
    const s = scanner(), cases = (nom, l) => html`<div class="et-choix" role="group" aria-label="${nom}">${l.map(([oui, texte]) => html`<button type="button" data-faire="couleur" data-oui="${oui ? 1 : ''}" aria-pressed="${String(!!choix.couleur === oui)}">${texte}</button>`)}</div>`
    poser(f, !s ? '' : html`
      <label class="as-champ"><span class="as-champ__libelle">Scanner</span><select class="as-champ__saisie" name="scanner">${scanners.map((x) => html`<option value="${x.id}" ${x === s ? 'selected' : ''}>${x.nom}${x.ou === 'serveur' && ', sur le serveur de la maison'}</option>`)}</select></label>
      <label class="as-champ et-3"><span class="as-champ__libelle">Pour</span><select class="as-champ__saisie" name="finesse">${Object.entries(FINESSES).map(([n, t]) => html`<option value="${n}" ${+n === +choix.finesse ? 'selected' : ''}>${t}</option>`)}</select></label>
      <label class="as-champ et-3"><span class="as-champ__libelle">Taille</span><select class="as-champ__saisie" name="format">${Object.entries(FORMATS).map(([n, [t]]) => html`<option value="${n}" ${n === choix.format ? 'selected' : ''}>${t}</option>`)}</select></label>
      ${s.modes.couleur && s.modes.gris && cases('Couleurs', [[true, 'En couleurs'], [false, 'En gris']])}
      ${+choix.finesse < PHOTO && html`<label class="as-case nu-case"><input type="checkbox" name="blanchir" ${choix.blanchir ? 'checked' : ''}>Rendre le papier blanc</label>`}`)
    for (const x of f.elements) x.disabled = etat !== 'pret'
  }
  function commandes() {
    const n = pages.length, rien = etat === 'pret' && !scanners.length
    poser($('#nu-choix', d), etat === 'cherche' ? '' : etat === 'numerise' ? html`<button class="as-bouton as-bouton--ouvert" type="button" data-faire="arreter">Arrêter</button>`
      : etat === 'finit' ? '' : html`${rien ? html`<button class="as-bouton" type="button" data-faire="chercher">Chercher encore</button><button class="et-lien" type="button" data-faire="relier">Il est branché à un autre ordinateur</button>`
        : html`<button class="as-bouton ${n ? 'as-bouton--ouvert' : ''}" type="button" data-faire="page">${n ? `Numériser la page ${n + 1}` : 'Numériser'}</button>`}${n > 0 && html`<button class="as-bouton" type="button" data-faire="finir">${ranger ? 'Ranger' : 'Terminer'}, ${pluriel(n, 'page')}</button>`}${!rien && html`<button class="et-lien et-lien--doux" type="button" data-faire="chercher">Chercher un scanner</button>`}`)
    poser($('#nu-dit', d), typeof dit === 'string' ? dit : html`${dit.map((x) => html`<span>${x}</span>`)}`)
  }
  function planche() {
    const libre = etat !== 'numerise'
    poser($('#nu-pages', d), html`${pages.map((p, i) => html`<button class="nu-mini" type="button" data-faire="voir" data-i="${i}" aria-pressed="${String(i === vue)}" aria-label="Page ${i + 1}" ${libre ? '' : 'disabled'}><span><img src="${p.apercu}" alt="" style="transform:rotate(${p.tour}deg)"></span>${i + 1}</button>`)}`)
    poser($('#nu-gestes', d), vue < 0 ? '' : html`<span>Page ${vue + 1}</span><button class="et-lien" type="button" data-faire="tourner">Tourner</button><button class="et-lien et-lien--doux" type="button" data-faire="retirer">Retirer</button>`)
  }
  const passer = (neuf, texte = '') => { etat = neuf; dit = texte; reglages(); commandes(); planche(); const b = $('#nu-choix .as-bouton', d); if (b && !prudent) b.focus() }

  // ---------- la feuille à l'écran ----------
  const forme = (x) => $('#nu-feuille', d).style.setProperty('--forme', x.toFixed(4))
  /** La vitre, vide, aux proportions de ce qu'on va numériser. */
  function vierge() {
    const [, l, h] = FORMATS[choix.format] ?? FORMATS.a4, s = scanner(), a = [Math.min(l, s?.largeur ?? 210), Math.min(h, s?.hauteur ?? 297)]
    Object.assign(toile, { width: 210, height: Math.round(210 * a[1] / a[0]) })
    forme(a[0] / a[1])
    $('#nu-pose', d).hidden = false
    fil.hidden = true
    vue = -1
    planche()
  }
  /** Une page déjà faite, en grand, comme elle sera dans le PDF ; sans page, la vitre. */
  function montrerPage(i) {
    if (!pages[i]) return vierge()
    const { image: m, tour } = pages[vue = i], couchee = tour % 180 !== 0
    Object.assign(toile, couchee ? { width: m.height, height: m.width } : { width: m.width, height: m.height })
    c.setTransform(1, 0, 0, 1, toile.width / 2, toile.height / 2)
    c.rotate(tour * Math.PI / 180)
    c.drawImage(m, -m.width / 2, -m.height / 2)
    forme(toile.width / toile.height)
    $('#nu-pose', d).hidden = true
    fil.hidden = true
    planche()
  }
  function dessiner() {
    const p = arrive
    if (!p?.points) return
    const pas = Math.max(1, Math.ceil(p.l / LARGE))
    if (!dessinees) { Object.assign(toile, { width: Math.ceil(p.l / pas), height: Math.ceil(p.h / pas) }); forme(p.l / p.h); $('#nu-pose', d).hidden = true; fil.hidden = false }
    const a = p.lignes === p.h ? p.h : p.lignes - (p.lignes % pas)
    if (a <= dessinees) return
    const { data, width, height } = p.image(dessinees, a, pas)
    c.putImageData(new ImageData(data, width, height), 0, dessinees / pas)
    dessinees = a
    fil.style.top = `${(a / p.h) * 100}%`
    $('#nu-dit', d).textContent = `Page ${pages.length + 1}, ${Math.floor((a / p.h) * 100)} %`
  }

  // ---------- numériser ----------
  let finie = null // la dernière ligne de la page est passée : ses octets et la réponse n'arrivent pas dans un ordre sûr
  const plus = v.sur(({ n, morceau, fin }) => {
    if (n !== numero || !arrive) return
    if (fin) return finie()
    try { arrive.ajouter(morceau) } catch (e) { arrive.souci ??= e; return v.arreter() }
    dessiner()
  })
  async function chercher() {
    passer('cherche', 'Recherche du scanner… Elle peut prendre une vingtaine de secondes.')
    let r
    try { r = await v.chercher() } catch (e) { r = { scanners: [], soucis: [{ dit: e.message }] } }
    if (!d.open) return
    ({ scanners, soucis } = r)
    if (!scanners.some((s) => s.id === choix.scanner)) choix.scanner = scanners[0]?.id ?? ''
    vierge()
    passer('pret', scanners.length ? soucis.map((s) => s.dit) : [...(soucis.length ? soucis.map((s) => s.dit) : ['Aucun scanner ne répond.']), 'Allumez-le ; s’il s’est endormi, appuyez sur son bouton.'])
  }
  async function page() {
    const [, largeur, hauteur] = FORMATS[choix.format] ?? FORMATS.a4, n = ++numero, moi = arrive = new Page(), vues = new Promise((ok) => { finie = ok })
    dessinees = 0
    vierge()
    passer('numerise', `Page ${pages.length + 1} : le scanner se prépare…`)
    try {
      const r = await v.page({ n, id: scanner().id, couleur: !!choix.couleur, finesse: +choix.finesse, largeur, hauteur })
      await vues
      if (moi.souci) throw moi.souci
      if (!moi.points || moi.lignes < moi.h * 0.02) throw new Error('Le scanner n’a rien envoyé. Recommencez.')
      passer('finit', 'Un instant…')
      const photo = +choix.finesse >= PHOTO, { octets, image } = await enJpeg(moi, choix.blanchir && !photo, photo ? 0.93 : 0.86), petite = new OffscreenCanvas(image.width, image.height)
      petite.getContext('2d').drawImage(image, 0, 0)
      const apercu = URL.createObjectURL(await petite.convertToBlob({ type: 'image/jpeg', quality: 0.8 }))
      if (!d.open) return URL.revokeObjectURL(apercu)
      // À sa taille réelle : ce que le scanner a vu, en points, à la finesse qu'il a prise.
      pages.push({ octets, px: [moi.l, moi.h], mm: [moi.l * 25.4 / r.finesse, moi.h * 25.4 / r.finesse], tour: 0, image, apercu })
      surReste(pages.length)
      passer('pret', moi.lignes < moi.h ? 'La page est arrivée incomplète : le bas est resté blanc. Retirez-la et recommencez, s’il le faut.' : 'Posez la feuille suivante, ou terminez.')
      montrerPage(pages.length - 1)
    } catch (e) {
      if (!d.open) return
      vierge()
      passer('pret', moi.souci?.message ?? (e.message === 'Arrêté.' ? 'Arrêté. Cette page n’est pas gardée.' : e.message))
    } finally { if (arrive === moi) arrive = null }
  }

  f.addEventListener('submit', (e) => e.preventDefault())
  f.addEventListener('change', ({ target: x }) => { choix[x.name] = x.type === 'checkbox' ? x.checked : x.value; retenir(choix); if (['scanner', 'finesse'].includes(x.name)) { reglages(); f.elements[x.name].focus() } if (['scanner', 'format'].includes(x.name)) vierge() })
  return new Promise((repondre) => {
    let rendu = null
    const fermer = async () => {
      if (etat === 'numerise' || pages.length) {
        if (!await confirmer({ chemin: `${chemin}, numériser`, titre: pages.length ? 'Abandonner ces pages' : 'Arrêter', texte: pages.length ? `${pluriel(pages.length, 'page numérisée n’est', 'pages numérisées ne sont')} rangée${pages.length > 1 ? 's' : ''} nulle part.` : 'La page en cours ne sera pas gardée.', oui: pages.length ? 'Abandonner' : 'Arrêter', non: 'Continuer', danger: true, prudent })) return
        if (etat === 'numerise') v.arreter()
      }
      d.close()
    }
    boutons(d, {
      fermer: tenter(fermer), chercher: tenter(chercher), page: tenter(page), relier: tenter(async () => { await v.relier(); d.close() }),
      arreter: tenter(() => v.arreter()),
      couleur: (b) => { choix.couleur = !!b.dataset.oui; retenir(choix); reglages() },
      voir: (b) => { montrerPage(+b.dataset.i); $(`#nu-pages [data-i="${vue}"]`, d)?.focus() },
      tourner: () => { const p = pages[vue]; p.tour = (p.tour + 90) % 360; montrerPage(vue); $('#nu-gestes [data-faire=tourner]', d).focus() },
      retirer: () => {
        const i = vue, [p] = pages.splice(i, 1), dire = () => { surReste(pages.length); commandes() }
        montrerPage(Math.min(i, pages.length - 1))
        dire()
        // Même pendant que la suivante arrive : elle reprend sa place, et l'on continue de regarder l'autre.
        message('Page retirée', ['Annuler', () => { if (!d.open) return; pages.splice(Math.min(i, pages.length), 0, p); if (etat === 'pret') montrerPage(pages.indexOf(p)); else planche(); dire() }])
      },
      finir: tenter(async () => {
        const avant = dit, r = { nom: `${nomDuJour()}.pdf`, type: 'application/pdf', octets: enPdf(pages) }
        passer('finit', ranger ? 'Un instant, le document se range…' : 'Un instant…')
        try { await garder?.(r) } catch (e) { if (d.open) passer('pret', avant); throw e }
        rendu = r
        d.close()
      }),
    })
    // Une page en vaut une minute : Échap ne la perd pas sans qu'on l'ait dit.
    d.addEventListener('cancel', (e) => { e.preventDefault(); tenter(fermer)() })
    d.setAttribute('closedby', 'none')
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.repeat && e.target.closest('dialog') === d) { e.preventDefault(); tenter(fermer)() } })
    d.addEventListener('close', () => { plus?.(); numero++; for (const p of pages) URL.revokeObjectURL(p.apercu); surReste(0); d.remove(); repondre(rendu) })
    vierge()
    passer('cherche')
    montrer(d, null, prudent)
    tenter(async () => {
      // Ceux qu'on connaît suffisent : le scanner ne se cherche que si aucun n'a jamais répondu.
      ({ scanners } = await v.connus())
      if (!d.open) return
      if (!scanners.length) return chercher()
      vierge()
      passer('pret')
    })()
  })
}
