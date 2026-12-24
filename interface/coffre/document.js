// Un document ouvert : à gauche la visionneuse (ou le texte d'une note), à droite sa fiche et ce qu'on peut en faire.

import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { $, attendre, boutons, html, poser } from '../commun/html.js'
import { demander, gardien, le, poids, visionneuse } from './liens.js'

const DOSSIERS = ['Identité', 'Travail', 'Études', 'Logement', 'Banque et impôts', 'Santé', 'Véhicule', 'Famille', 'Codes']
const VISIBLES = /^(application\/pdf|image\/(jpeg|png|webp|gif|bmp|avif))$/

let enSuspens = null
/** Avant un verrouillage : la note en cours d'écriture est enregistrée. */
export const enregistrerTout = async () => enSuspens?.()

export async function ouvrirDocument(id, { docs, rafraichir }) {
  const doc = (await gardien('lister', {})).find((x) => x.id === id)
  if (!doc) throw new Error('Ce document n’est plus dans le coffre.')
  const { octets } = await gardien('lire', id), note = doc.type === 'text/plain' && doc.taille < 1024 * 1024
  const d = document.createElement('dialog')
  d.className = 'as-fenetre co-document'
  d.setAttribute('aria-labelledby', 'co-nom')
  const dossiers = [...new Set([...docs.map((x) => x.dossier).filter(Boolean), ...DOSSIERS])]
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><div class="co-vue" id="co-vue"></div>
      <form class="co-fiche" autocomplete="off"><h2 id="co-nom" class="as-masque">${doc.nom}</h2>
        <label class="as-champ"><span class="as-champ__libelle">Nom</span><input class="as-champ__saisie" name="nom" value="${doc.nom}" required></label>
        <label class="as-champ"><span class="as-champ__libelle">Dossier</span><input class="as-champ__saisie" name="dossier" value="${doc.dossier}" list="co-dossiers"><datalist id="co-dossiers">${dossiers.map((x) => html`<option value="${x}"></option>`)}</datalist></label>
        <label class="as-champ"><span class="as-champ__libelle">Expire le <small>Pour une pièce d’identité, une assurance</small></span><input class="as-champ__saisie" type="date" name="expire" value="${doc.expire}"></label>
        <label class="as-champ"><span class="as-champ__libelle">Note</span><textarea class="as-champ__saisie" name="note">${doc.note}</textarea></label>
        <p class="co-etat" role="status">${poids(doc.taille)}, ajouté ${le(doc.ajoute)}</p>
        <div class="co-fiche__actions">
          ${VISIBLES.test(doc.type) && html`<button class="et-lien" type="button" data-faire="marquer">Sortir une copie marquée</button>`}
          <button class="et-lien" type="button" data-faire="sortir">Sortir l’original</button>
          ${!note && html`<button class="et-lien" type="button" data-faire="ailleurs">Ouvrir dans une autre application</button>`}
          <button class="et-lien et-lien--doux" type="button" data-faire="jeter">Mettre à la corbeille du coffre</button></div></form></div>`)
  document.body.append(d)
  const f = $('form', d), zone = $('#co-vue', d), dit = $('.co-etat', d)
  let v = null, ecrit = false

  // ---------- à gauche ----------
  if (note) {
    const t = document.createElement('textarea')
    t.value = new TextDecoder().decode(octets)
    t.spellcheck = false
    t.setAttribute('aria-label', 'Le texte')
    t.addEventListener('input', () => { ecrit = true; dit.textContent = 'Pas encore enregistré' })
    zone.append(t)
  } else if (VISIBLES.test(doc.type)) {
    v = visionneuse(zone)
    v.demander({ sorte: 'theme', nuit: document.documentElement.dataset.theme === 'nuit' }, 'theme').catch(() => {})
    v.demander({ sorte: 'montrer', octets, type: doc.type, nom: doc.nom }, 'montre').catch((e) => { v.retirer(); v = null; poser(zone, html`<div class="co-vue__rien"><p>${e.message}</p></div>`) })
  } else poser(zone, html`<div class="co-vue__rien"><p>Établi ne montre pas ce genre de fichier.</p><p>« Ouvrir dans une autre application » en fait une copie en lecture seule, en mémoire vive, qui disparaît au verrouillage.</p></div>`)

  // ---------- à droite ----------
  const garder = async () => {
    const c = Object.fromEntries(new FormData(f))
    if (!c.nom.trim()) return
    if (ecrit) { ecrit = false; await gardien('remplacer', id, new TextEncoder().encode($('textarea', zone).value), c) } else await gardien('modifier', id, c)
    dit.textContent = 'Enregistré'
    await rafraichir()
  }
  const bientot = attendre(tenter(garder), 700)
  f.addEventListener('input', () => { dit.textContent = 'Enregistrement…'; bientot() })
  f.addEventListener('submit', (e) => { e.preventDefault(); bientot.annuler(); tenter(garder)() })
  // Une note s'enregistre quand on la quitte : une version, pas une par lettre.
  $('textarea', zone)?.addEventListener('blur', () => { if (ecrit) tenter(garder)() })
  const enCours = () => (ecrit ? garder() : undefined)
  enSuspens = enCours

  const nomSortie = (suite = '') => { const p = doc.nom.lastIndexOf('.'), [b, x] = p > 0 ? [doc.nom.slice(0, p), doc.nom.slice(p)] : [doc.nom, '']; return `${b}${suite}${suite ? '.pdf' : x}` }
  const sorti = (chemin, nom) => message(`« ${nom} » est sorti du coffre, en clair`, ['Montrer', () => demander('montrer', chemin)])
  boutons(d, {
    fermer: () => d.close(),
    marquer: tenter(async () => {
      const mois = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(new Date())
      const qui = await saisir({ titre: 'Une copie marquée', libelle: 'Pour qui', aide: `« Copie réservée à …, ${mois} » sera répété en biais sur chaque page, et fondu dedans : la copie ne sert à personne d’autre.`, oui: 'Préparer' })
      if (!qui) return
      const texte = `Copie réservée à ${qui}, ${mois}`
      const chemin = await demander('ou', nomSortie(' (copie)'))
      if (!chemin) return
      dit.textContent = 'Préparation…'
      const c = await v.demander({ sorte: 'marquer', octets, type: doc.type, nom: doc.nom, texte }, 'copie', (t) => { dit.textContent = t })
      await gardien('exporterCopie', id, chemin, c.octets, texte)
      dit.textContent = ''
      sorti(chemin, chemin.split('/').at(-1))
    }),
    sortir: tenter(async () => {
      const chemin = await demander('ou', nomSortie())
      if (!chemin) return
      await enCours()
      const r = await gardien('exporter', id, chemin)
      sorti(chemin, r.nom)
    }),
    ailleurs: tenter(async () => { await gardien('montrerAilleurs', id); message('Une copie en lecture seule s’ouvre. Elle disparaîtra quand le coffre se verrouillera.') }),
    jeter: tenter(async () => {
      if (!await confirmer({ titre: `Mettre « ${doc.nom} » à la corbeille`, texte: 'Il y reste trente jours, toujours chiffré, puis il est effacé.', oui: 'Mettre à la corbeille' })) return
      await gardien('jeter', id)
      d.close()
      await rafraichir()
    }),
  })
  d.addEventListener('click', (e) => { if (e.target === d) d.close() })
  d.addEventListener('close', () => { enSuspens = null; bientot.annuler(); const p = enCours(); v?.retirer(); d.remove(); p?.catch((e) => message(e.message)) })
  d.showModal()
}
