// L'import : trouver, montrer, cocher, copier. Les fichiers d'origine ne sont jamais modifiés.

import { appeler, quand, sur } from '../commun/api.js'
import { message, tenter } from '../commun/dialogue.js'
import { $, $$, boutons, html, pluriel, poser } from '../commun/html.js'

const TYPES = { suivi: 'Candidatures', cv: 'CV', courrier: 'Courrier', document: 'Document', page: 'Page HTML', pdf: 'PDF', banque: 'Questions', 'outil-vide': 'Outil', inconnu: 'Autre' }

export async function monter(vue) {
  let lignes = null, rapport = null, enCours = ''
  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran">Reprendre ce que vous avez</p><h1 class="as-titre as-titre--ecran">Importer</h1>
      <p>Vos anciens outils HTML, leurs exports JSON et vos PDF. Établi les lit, vous montre ce qu’ils contiennent, et copie ce que vous cochez dans votre dossier. Les fichiers d’origine ne bougent pas.</p></div></div>
    <div id="suite"></div>`)
  const suite = $('#suite', vue)

  const depot = () => html`
    <div class="im-depot" id="depot"><div><p><b>Déposez des fichiers ici</b>, ou laissez Établi chercher.</p><p>Fichiers <code>.html</code>, <code>.json</code>, <code>.pdf</code>, ou une archive <code>.zip</code> qui les contient.</p></div>
      <div class="et-actions"><button class="as-bouton" type="button" data-faire="chercher" ${enCours ? 'disabled' : ''}>Chercher dans mes dossiers</button><button class="as-bouton as-bouton--ouvert" type="button" data-faire="choisir" ${enCours ? 'disabled' : ''}>Choisir des fichiers</button></div></div>`

  function rendre() {
    if (rapport) return poser(suite, bilan())
    if (!lignes) {
      return poser(suite, html`${depot()}${enCours && html`<p class="et-vide" role="status">${enCours}</p>`}
        <div class="et-note" style="margin-top:var(--px-6)"><p><b>Une page modifiée dans Firefox après son téléchargement ?</b></p>
          <p>Ces modifications sont dans Firefox, pas dans le fichier. Avant d’importer, ouvrez la page et exportez-la : « Exporter en JSON » dans le suivi, « Exporter mes données » dans le CV, « Exporter » dans les courriers. Puis importez ce fichier.</p></div>`)
    }
    const neuves = lignes.filter((l) => l.etat === 'neuf'), autres = lignes.filter((l) => l.etat !== 'neuf')
    const cochables = autres.filter((l) => l.etat === 'ancien')
    poser(suite, html`${depot()}
      <section style="margin-top:var(--px-8)"><h2 class="et-rubrique">À importer <small>${neuves.length}</small>${neuves.length > 1 && html`<button class="et-lien" type="button" data-faire="basculer">Tout cocher ou décocher</button>`}</h2>
        ${neuves.length ? html`<div class="im-liste">${neuves.map(ligne)}</div>` : html`<p class="et-vide">${lignes.length ? 'Tout ce qui a été trouvé est déjà dans Établi, ou fait double emploi.' : 'Rien à reprendre dans ces fichiers.'}</p>`}</section>
      ${autres.length > 0 && html`<details class="im-ecartes" ${neuves.length ? '' : 'open'}><summary>Laissés de côté (${autres.length})</summary>
        ${cochables.length > 0 && html`<div class="im-liste">${cochables.map(ligne)}</div>`}
        <ul>${autres.filter((l) => l.etat !== 'ancien').map((l) => html`<li>${l.nom}<small>${[l.raison, l.chemin].filter(Boolean).join(' · ')}</small></li>`)}</ul></details>`}
      <div class="im-pied"><button class="as-bouton as-bouton--grand" type="button" data-faire="importer"></button><span id="avancement" class="ca-doux" role="status"></span></div>`)
    compter()
  }
  const ligne = (l) => html`<label><input type="checkbox" data-i="${l.i}" ${l.coche ? 'checked' : ''}><span class="et-genre">${TYPES[l.type]}</span><b>${l.detail && l.type !== 'pdf' ? l.detail : l.nom}</b><small>${[l.type !== 'pdf' && l.nom, l.raison, l.type === 'pdf' && l.detail !== 'PDF' && l.detail, l.type !== 'cv' && l.type !== 'suivi' && l.date && quand(l.date, { heure: false }), l.chemin].filter(Boolean).join(' · ')}</small></label>`
  const coches = () => $$('.im-liste input:checked', suite).map((x) => +x.dataset.i)
  function compter() {
    const b = $('[data-faire=importer]', suite), n = coches().length
    if (!b) return
    b.disabled = !n
    b.textContent = n ? `Importer ${pluriel(n, 'élément')}` : 'Rien de coché'
  }

  function bilan() {
    const c = rapport.compte
    const faits = [[c.candidatures, 'candidature'], [c.courriers, 'courrier'], [c.cv, 'CV', 'CV'], [c.documents, 'document'], [c.pages, 'page'], [c.pdf, 'PDF', 'PDF']].filter(([n]) => n)
    return html`
      <div class="et-note et-note--appui"><h2 class="et-rubrique" style="margin:0">C’est dans Établi</h2>
        <p><b>${faits.map(([n, ...mots]) => pluriel(n, ...mots)).join(', ') || 'Rien de nouveau'}.</b> ${rapport.fiche.length > 0 && html`Votre fiche a été remplie avec ces documents : <a href="#reglages">vérifiez-la</a>.`}</p>
        <div class="et-actions" style="margin-top:var(--px-4)"><a class="as-bouton" href="#accueil">Voir l’accueil</a><button class="as-bouton as-bouton--ouvert" type="button" data-faire="recommencer">Importer autre chose</button></div></div>
      ${rapport.erreurs.length > 0 && html`<section style="margin-top:var(--px-6)"><h2 class="et-rubrique">Ce qui n’a pas pu être repris</h2><ul class="et-liste">${rapport.erreurs.map((e) => html`<li class="et-ligne">${e}</li>`)}</ul></section>`}
      ${rapport.origines.length > 0 && html`<section class="im-ecartes"><h2 class="et-rubrique">Le ménage <small>${pluriel(rapport.origines.length, 'fichier')}</small><button class="et-lien" type="button" data-faire="copier-liste">Copier la liste</button></h2>
        <p style="margin-bottom:var(--px-3)">Ces fichiers sont maintenant repris dans Établi, ou faisaient double emploi. Vérifiez vos documents, puis supprimez-les si vous le souhaitez : Établi ne supprime rien lui-même.</p>
        <ul>${rapport.origines.map((o) => html`<li>${o.nom}<small>${o.chemin}</small></li>`)}</ul></section>`}`
  }

  const recevoir = (r) => { if (r) { lignes = r.lignes; rapport = null } }
  const faire = (texte, action) => tenter(async () => {
    enCours = texte
    if (!lignes) rendre()
    try { recevoir(await action()) } finally { enCours = ''; rendre() }
  })
  const deposer = (chemins) => faire('Lecture des fichiers…', () => appeler('importer.deposer', chemins))()

  suite.addEventListener('change', (e) => { const l = lignes?.find((x) => x.i === +e.target.dataset.i); if (l) l.coche = e.target.checked; compter() })
  suite.addEventListener('dragover', () => $('#depot', suite)?.classList.add('im-depot--survol'))
  suite.addEventListener('dragleave', () => $('#depot', suite)?.classList.remove('im-depot--survol'))
  boutons(suite, {
    chercher: faire('Recherche dans Téléchargements, Documents et Bureau…', () => appeler('importer.chercher')),
    choisir: faire('', () => appeler('importer.choisir')),
    basculer: () => { const c = $$('section .im-liste input', suite), tout = c.some((x) => !x.checked); for (const x of c) { x.checked = tout; lignes.find((l) => l.i === +x.dataset.i).coche = tout } compter() },
    recommencer: () => { lignes = null; rapport = null; rendre() },
    importer: tenter(async (b) => {
      const choix = coches()
      b.disabled = true
      const arreter = sur('progres', ({ fait, total }) => { const a = $('#avancement', suite); if (a) a.textContent = `${fait} sur ${total}` })
      try {
        const r = await appeler('importer.appliquer', choix)
        const repris = new Set(choix)
        const inutile = (l) => repris.has(l.i) || ['double', 'deja', 'ancien'].includes(l.etat) || l.type === 'outil-vide'
        const archive = (l) => l.chemin.split(' › ')[0]
        const gardees = new Set(lignes.filter((l) => !inutile(l)).map(archive))
        const origines = [...new Set(lignes.filter((l) => inutile(l) && !gardees.has(archive(l))).map(archive))].map((chemin) => ({ chemin, nom: chemin.split('/').at(-1) }))
        rapport = { ...r, origines: r.erreurs.length ? [] : origines }
        lignes = null
        window.scrollTo(0, 0)
        rendre()
      } finally { arreter(); compter() }
    }),
    'copier-liste': tenter(async () => { await appeler('app.copier', rapport.origines.map((o) => o.chemin).join('\n')); message('Liste copiée') }),
  })

  rendre()
  const deposes = window.etabliDepose
  delete window.etabliDepose
  if (deposes) await deposer(deposes)
  else { const r = await appeler('importer.recus'); if (r) { recevoir(r); rendre() } }
  return { deposer }
}
