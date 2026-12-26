// Un document ouvert : à gauche la visionneuse (ou le texte d'une note), à droite sa fiche et ce qu'on peut en faire.

import { confirmer, message, tenter } from '../commun/dialogue.js'
import { $, boutons, html, poser } from '../commun/html.js'
import { cheminPropre, lisible } from '../commun/chemins.js'
import { connu } from '../commun/dossiers.js'
import { imprimerPapier, sortirOriginal } from './dehors.js'
import { direPreuve, faireExemplaire, prouver, sortirPreuve } from './exemplaires.js'
import { tenir, uneSeule } from './fiche.js'
import { GENRES, deviner, genreDuDossier, titreDuGenre } from './genres.js'
import { gardien, le, poids, pourPdf, visible, visionneuse } from './liens.js'

/**
 * Un texte à modifier, et de quoi le rendre tel quel : ses fins de ligne, sa marque de début. Ce qui ne reviendrait pas à
 * l'identique (un autre codage, des fins de ligne mêlées) se lit sans se modifier : `fige` dit pourquoi.
 */
export function lireTexte(octets) {
  let t
  try { t = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(octets) } catch { return { texte: new TextDecoder('windows-1252').decode(octets), fige: 'Ce texte n’est pas écrit en UTF-8 : il se lit ici, sans se modifier.' } }
  if (t.includes('\0')) return { texte: t, fige: 'Ce fichier n’est pas que du texte : il se lit ici, sans se modifier.' }
  const crlf = t.includes('\r'), seul = t.replaceAll('\r\n', '\n')
  if (crlf && (seul.includes('\r') || seul.replaceAll('\n', '\r\n') !== t)) return { texte: t, fige: 'Les fins de ligne de ce texte sont mêlées : il se lit ici, sans se modifier.' }
  return { texte: seul, rendre: (x) => new TextEncoder().encode(crlf ? x.replaceAll('\n', '\r\n') : x) }
}

/** `noms` : les dossiers qui existent ; `ouvrirAtelier` : l'atelier PDF du coffre (atelier.js). */
export const ouvrirDocument = uneSeule(async (id, { noms, rafraichir, ouvrirAtelier, nommer = false }) => {
  const doc = (await gardien('lister', {})).find((x) => x.id === id)
  if (!doc) throw new Error('Ce document n’est plus dans le coffre.')
  const note = doc.type === 'text/plain' && doc.taille < 1024 * 1024
  // Trop gros, ou d'un genre qu'Établi ne montre pas : il ne vient pas jusqu'ici. Abîmé ou absent, sa fiche s'ouvre quand même.
  let octets = null, souci = null
  if (note || (visible(doc) && doc.taille < 200 * 1024 * 1024)) try { ({ octets } = await gardien('lire', id)) } catch (e) { if (e.code !== 'abime' && e.code !== 'manque') throw e; souci = e.message }
  const d = document.createElement('dialog')
  d.className = 'as-fenetre co-document'
  d.setAttribute('aria-labelledby', 'co-nom')
  // Sans choix, le type est celui que le document laisse deviner : la case le dit.
  const seul = doc.choisi ? deviner(doc) : doc.genre
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><div class="co-vue" id="co-vue"></div>
      <form class="co-fiche" autocomplete="off"><h2 id="co-nom" class="as-masque">${doc.nom}</h2>
        <div class="et-actions">${octets && pourPdf(doc) && html`<button class="as-bouton as-bouton--petit" type="button" data-faire="atelier" title="Dans l’atelier PDF du coffre : écrire dessus, signer, réunir">Modifier</button><button class="et-lien" type="button" data-faire="imprimer">Imprimer</button>`}<button class="et-lien" type="button" data-faire="sortir" title="En clair, là où vous le dites">Sortir une copie</button></div>
        <label class="as-champ"><span class="as-champ__libelle">Nom</span><input class="as-champ__saisie" name="nom" value="${doc.nom}" required></label>
        <label class="as-champ"><span class="as-champ__libelle">Dossier</span><input class="as-champ__saisie" name="dossier" value="${lisible(doc.dossier)}" list="co-dossiers"><datalist id="co-dossiers">${noms.map((x) => html`<option value="${lisible(x)}"></option>`)}</datalist></label>
        <label class="as-champ"><span class="as-champ__libelle">Type</span><select class="as-champ__saisie" name="genre"><option value="">${seul ? `${titreDuGenre(seul)} (deviné)` : 'Non classé'}</option>${GENRES.map((g) => html`<option value="${g.id}" ${g.id === doc.choisi ? 'selected' : ''}>${g.titre}</option>`)}</select></label>
        <label class="as-champ"><span class="as-champ__libelle">Expire le <small>Pour une pièce d’identité, une assurance</small></span><input class="as-champ__saisie" type="date" name="expire" value="${doc.expire}"></label>
        <label class="as-champ"><span class="as-champ__libelle">Note</span><textarea class="as-champ__saisie" name="note">${doc.note}</textarea></label>
        <p class="co-etat" role="status">${poids(doc.taille)}, ajouté ${le(doc.ajoute)}${doc.preuve && ` · ${direPreuve(doc.preuve)}`}</p>
        <p class="co-donnes" id="co-donnes"></p>
        <div class="co-fiche__actions">
          ${octets && visible(doc) && html`<button class="et-lien" type="button" data-faire="exemplaire">En faire un exemplaire pour quelqu’un</button>`}
          ${!note && html`<button class="et-lien" type="button" data-faire="ailleurs">Ouvrir dans une autre application</button>`}
          <span id="co-preuve"></span>
          <button class="et-lien et-lien--doux" type="button" data-faire="jeter">Mettre à la corbeille du coffre</button></div></form></div>`)
  document.body.append(d)
  const f = $('form', d), zone = $('#co-vue', d), dit = $('.co-etat', d)
  let v = null, rendre = null
  const { change, bientot, garder, fermer } = tenir(d, {
    dit,
    partie: () => v?.retirer(),
    enregistrer: async (quoi) => {
      const c = Object.fromEntries(new FormData(f))
      if (!c.nom.trim()) c.nom = doc.nom
      c.dossier = connu(cheminPropre(c.dossier), noms)
      const r = quoi.has('texte') ? await gardien('remplacer', id, rendre($('textarea', zone).value), c) : await gardien('modifier', id, c)
      doc.nom = c.nom
      if (r.gardee) { doc.preuve = null; message(`La preuve de date ne vaut que pour la version d’avant : elle reste à côté, sous le nom « ${r.gardee} ».`); montrerPreuve() }
      await rafraichir()
    },
  })

  // ---------- à gauche ----------
  if (souci) poser(zone, html`<div class="co-vue__rien"><p>${souci}</p></div>`)
  else if (note) {
    const t = document.createElement('textarea'), lu = lireTexte(octets)
    t.value = lu.texte
    t.spellcheck = false
    t.autocomplete = 'off' // sinon Chromium en garde une copie, pour la remettre après un rechargement
    t.setAttribute('aria-label', 'Le texte')
    if (lu.fige) { t.readOnly = true; dit.textContent = lu.fige } else rendre = lu.rendre
    t.addEventListener('input', () => { change('texte'); dit.textContent = 'Pas encore enregistré' })
    zone.append(t)
  } else if (octets) {
    v = visionneuse(zone)
    v.demander({ sorte: 'theme', nuit: document.documentElement.dataset.theme === 'nuit' }, 'theme').catch(() => {})
    v.demander({ sorte: 'montrer', octets, type: doc.type, nom: doc.nom }, 'montre').catch((e) => { v.retirer(); v = null; poser(zone, html`<div class="co-vue__rien"><p>${e.message}</p></div>`) })
  } else poser(zone, html`<div class="co-vue__rien"><p>${visible(doc) ? 'Ce document est trop gros pour être montré ici.' : 'Établi ne montre pas ce genre de fichier.'}</p><p>« Ouvrir dans une autre application » en fait une copie en lecture seule, en mémoire vive, qui disparaît au verrouillage.</p></div>`)

  // ---------- à droite ----------
  f.addEventListener('input', (e) => {
    // Ce qui était dans « Identité » reste une pièce d'identité quand on le range ailleurs.
    if (e.target.name === 'dossier' && !f.genre.value) f.genre.value = genreDuDossier(doc.dossier)
    change('fiche')
    dit.textContent = 'Enregistrement…'
    bientot()
  })
  f.addEventListener('submit', (e) => { e.preventDefault(); tenter(garder)() })
  // Une note s'enregistre quand on la quitte : une version, pas une par lettre.
  $('textarea', zone)?.addEventListener('blur', () => tenter(garder)())
  const montrerPreuve = () => poser($('#co-preuve', d), doc.preuve ? html`<button class="et-lien" type="button" data-faire="preuve">Enregistrer la preuve de date</button>` : html`<button class="et-lien" type="button" data-faire="prouver">Prouver sa date</button>`)
  montrerPreuve()

  /** À qui on en a donné un exemplaire, sous le document lui-même. */
  const donnes = async () => {
    const l = await gardien('exemplaires', { source: id })
    poser($('#co-donnes', d), l.length ? html`Donné à ${l.slice(0, 6).map((x, i) => html`${i > 0 && ', '}${x.pour} (${le(x.le)})`)}${l.length > 6 && ` et ${l.length - 6} de plus`}` : '')
  }
  boutons(d, {
    fermer,
    exemplaire: tenter(async () => { await garder(); await faireExemplaire({ nom: doc.nom, type: doc.type, octets, source: id, prudent: (f.genre.value || seul) === 'identite' }, { rafraichir: async () => { await Promise.all([donnes(), rafraichir()]) } }) }),
    prouver: tenter(async () => { await garder(); d.close(); await prouver(id, rafraichir) }),
    preuve: tenter(() => sortirPreuve(id, doc.nom, doc.preuve)),
    sortir: tenter(async () => { await garder(); await sortirOriginal(id, doc.nom) }),
    atelier: tenter(async () => { await garder(); d.close(); await ouvrirAtelier({ document: { ...doc } }) }),
    imprimer: tenter(async () => { await garder(); await imprimerPapier({ id, nom: doc.nom, type: doc.type }) }),
    ailleurs: tenter(async () => { await gardien('montrerAilleurs', id); message('Une copie en lecture seule s’ouvre. Elle disparaîtra quand le coffre se verrouillera.') }),
    jeter: tenter(async () => {
      if (!await confirmer({ titre: `Mettre « ${doc.nom} » à la corbeille`, texte: 'Il y reste trente jours, toujours chiffré, puis il est effacé.', oui: 'Mettre à la corbeille' })) return
      await garder()
      await gardien('jeter', id)
      d.close()
      await rafraichir()
    }),
  })
  donnes().catch(() => {})
  d.showModal()
  if (nommer) { f.nom.focus(); f.nom.setSelectionRange(0, doc.nom.replace(/\.[^.]+$/, '').length) } // son nom d'arrivée ne dit rien de lui
})
