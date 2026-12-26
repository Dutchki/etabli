// Les mots de passe, dans le coffre : où, sous quel nom, et de quoi copier. La liste n'en contient aucun : chacun n'est déchiffré que
// lorsqu'on le demande, il se copie sans passer par cet écran, et ne s'y montre que trente secondes. Établi ne les tape nulle part.

import { cheminPropre, lisible } from '../commun/chemins.js'
import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { $, attendre, boutons, html, pluriel, poser } from '../commun/html.js'
import { tirerMotDePasse } from './carnet.js'
import { direSorti, proposerCorbeille } from './dehors.js'
import { tenir, uneSeule } from './fiche.js'
import { demander, gardien, le, longuement } from './liens.js'

const MONTRE = 30 * 1000
let demande = '', groupe = null

export async function monter(racine, ctx) {
  let tous = []
  poser(racine, html`<h1 class="as-masque">Mots de passe</h1>
    <div class="co-outils"><label class="as-masque" for="cq">Chercher un mot de passe</label><input class="as-champ__saisie" id="cq" type="search" autocomplete="off" placeholder="Un site, un identifiant…" value="${demande}"><div class="et-choix" id="groupes" role="group" aria-label="Groupes"></div>
      <span class="et-actions co-apart"><button class="et-lien" type="button" data-faire="apporter" title="Le fichier CSV exporté par un navigateur ou un autre gestionnaire">Apporter des mots de passe</button><button class="et-lien" type="button" data-faire="sortir-tout">Sortir une copie</button></span></div>
    <div id="liste"></div>`)
  async function rafraichir() {
    let vus
    [tous, vus] = await Promise.all([gardien('secrets'), gardien('secrets', { demande })])
    const groupes = [...new Set(tous.map((x) => x.groupe).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'))
    if (groupe !== null && !groupes.includes(groupe)) groupe = null
    if (groupe !== null) vus = vus.filter((x) => x.groupe === groupe)
    poser($('#groupes', racine), groupes.length ? html`<button type="button" data-faire="grouper" aria-pressed="${String(groupe === null)}">Tous<small>${tous.length}</small></button>${groupes.map((g) => html`<button type="button" data-faire="grouper" data-groupe="${g}" aria-pressed="${String(groupe === g)}">${lisible(g)}<small>${tous.filter((x) => x.groupe === g).length}</small></button>`)}` : '')
    $('[data-faire=sortir-tout]', racine).hidden = !tous.length
    poser($('#liste', racine), vus.length ? html`<ul class="et-liste">${vus.map((x) => html`<li class="et-ligne" data-id="${x.id}"><button class="et-ligne__texte" type="button" data-faire="ouvrir"><b>${x.titre}</b><span>${[x.identifiant, x.hote !== x.titre && x.hote, x.groupe && groupe === null && lisible(x.groupe)].filter(Boolean).join(' · ') || 'Sans identifiant'}${x.pareils.length > 0 && html` · <span class="co-proche">le même que ${x.pareils.slice(0, 2).join(' et ')}${x.pareils.length > 2 && ` et ${x.pareils.length - 2} de plus`}</span>`}</span></button>
        <div class="et-ligne__actions">${x.identifiant && html`<button class="et-lien et-lien--doux" type="button" data-faire="copier" data-quoi="identifiant">Copier l’identifiant</button>`}<button class="et-lien" type="button" data-faire="copier" data-quoi="motdepasse">Copier le mot de passe</button></div></li>`)}</ul>`
      : tous.length ? html`<p class="et-vide">Rien ne correspond.</p>` : html`<div class="co-vide"><h2 class="et-rubrique" style="justify-content:center">Vos mots de passe, au lieu d’un fichier texte</h2><p>« Nouveau » en ajoute un, et peut le tirer au hasard. « Apporter des mots de passe » lit l’export de Firefox, Chrome, Bitwarden ou Proton Pass. Établi ne les tape nulle part à votre place : vous les copiez.</p></div>`)
  }
  const idDe = (b) => b.closest('[data-id]').dataset.id
  boutons(racine, {
    grouper: (b) => { groupe = b.dataset.groupe ?? null; tenter(rafraichir)() },
    ouvrir: tenter((b) => editerSecret(idDe(b), ctx)),
    copier: tenter((b) => gardien('copierSecret', idDe(b), b.dataset.quoi)),
    apporter: tenter(async () => apporter((await demander('choisir', 'secrets')).map((x) => x.chemin))),
    'sortir-tout': tenter(async () => {
      if (!await confirmer({ titre: 'Sortir tous les mots de passe', texte: ['Ils seront en clair dans un fichier CSV, que tout programme peut lire. C’est pour les passer à un autre gestionnaire : effacez-le aussitôt après.', 'Établi demande votre phrase : un coffre laissé ouvert ne les donne pas.'], oui: 'Continuer', danger: true })) return
      const phrase = await saisir({ titre: 'Votre phrase', libelle: 'La phrase du coffre', oui: 'Sortir', secret: true })
      const ou = phrase && await demander('ou', 'Mots de passe.csv')
      if (!ou) return
      message('Un instant…')
      const n = await gardien('sortirSecrets', ou, phrase)
      direSorti(ou.chemin, `« ${ou.chemin.split('/').at(-1)} », ${pluriel(n, 'mot de passe', 'mots de passe')},`)
    }),
  })
  async function apporter(chemins) {
    for (const c of chemins) {
      const { combien, sans, noms } = await gardien('lireExport', c)
      if (!await confirmer({ titre: `Apporter ${pluriel(combien, 'mot de passe', 'mots de passe')}`, texte: [`${noms.join(', ')}${combien > noms.length ? '…' : ''}`, sans ? `${pluriel(sans, 'ligne n’a', 'lignes n’ont')} ni mot de passe, ni note : ${sans > 1 ? 'elles restent' : 'elle reste'} dehors.` : 'Ce qui n’a pas sa case ici va dans la note.'], oui: 'Apporter' })) continue
      const { ajoutes, deja } = await longuement((t) => message(`Mots de passe : ${t}`), 'garderExport')
      await ctx.rafraichir()
      proposerCorbeille(`${[ajoutes && pluriel(ajoutes, 'mot de passe ajouté', 'mots de passe ajoutés'), deja && (ajoutes ? `${deja} déjà là` : 'Déjà tous dans le coffre')].filter(Boolean).join(', ')}. Ce fichier les contient encore tous en clair.`, [c])
    }
  }
  $('#cq', racine).addEventListener('input', attendre(() => { demande = $('#cq', racine).value; tenter(rafraichir)() }, 120))
  await rafraichir()
  return {
    rafraichir,
    deposer: async (chemins) => { await demander('deposes', chemins); await apporter(chemins) },
    neuf: { secret: () => editerSecret(null, ctx) },
  }
}

/**
 * La fiche d'un mot de passe. Celle qui existe s'enregistre à mesure ; une neuve, quand on la ferme ou qu'on copie. Le mot de passe n'est
 * pas dans la page : sa case est vide tant qu'on ne l'affiche pas, et ce qu'on y tape prend sa place.
 */
export const editerSecret = uneSeule(async (id, { rafraichir }) => {
  const x = id ? await gardien('secret', id) : { titre: '', identifiant: '', adresse: '', groupe: '', note: '', avant: [], pareils: [], vide: true }, groupes = [...new Set((await gardien('secrets')).map((y) => y.groupe).filter(Boolean))]
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-question se-fiche'
  d.setAttribute('aria-labelledby', 'se-titre')
  const champ = (nom, libelle, valeur, plus = '') => html`<label class="as-champ"><span class="as-champ__libelle">${libelle}</span><input class="as-champ__saisie" name="${nom}" value="${valeur}" autocomplete="off" autocapitalize="off" spellcheck="false" ${plus}></label>`
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre, mots de passe</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <form class="as-fenetre__corps" autocomplete="off" novalidate><h2 id="se-titre" class="as-titre as-titre--section-ecran">${id ? x.titre : 'Nouveau mot de passe'}</h2>
      ${champ('titre', html`Nom <small>le site ou le service</small>`, x.titre)}${champ('adresse', 'Adresse du site', x.adresse, html`placeholder="exemple.fr"`)}
      <div class="se-avec">${champ('identifiant', html`Identifiant <small>ou e-mail</small>`, x.identifiant)}<button class="et-lien" type="button" data-faire="copier" data-quoi="identifiant">Copier</button></div>
      <div class="se-avec"><label class="as-champ"><span class="as-champ__libelle">Mot de passe</span><input class="as-champ__saisie se-mot" name="motdepasse" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" placeholder="${x.vide ? '' : '••••••••••••'}"></label><button class="et-lien" type="button" data-faire="montrer">Afficher</button><button class="et-lien" type="button" data-faire="copier" data-quoi="motdepasse">Copier</button></div>
      <div class="et-actions se-tirer"><button class="et-lien" type="button" data-faire="tirer">En tirer un au hasard</button><select class="as-champ__saisie" name="longueur" aria-label="Lequel">${[[20, '20 caractères'], [16, '16 caractères'], [28, '28 caractères'], ['20 sans', '20, sans signes'], ['mots', '6 mots, à retenir']].map(([v, t]) => html`<option value="${v}">${t}</option>`)}</select></div>
      ${x.pareils.length > 0 && html`<p class="et-note"><b>Le même mot de passe sert ailleurs : ${x.pareils.join(', ')}.</b> Si l’un de ces sites le laisse fuir, les autres s’ouvrent aussi.</p>`}
      <label class="as-champ"><span class="as-champ__libelle">Groupe</span><input class="as-champ__saisie" name="groupe" value="${lisible(x.groupe)}" list="se-groupes"><datalist id="se-groupes">${groupes.map((g) => html`<option value="${lisible(g)}"></option>`)}</datalist></label>
      <label class="as-champ"><span class="as-champ__libelle">Note <small>chiffrée, elle ne se cherche pas</small></span><textarea class="as-champ__saisie" name="note" rows="3" spellcheck="false">${x.note}</textarea></label>
      ${x.avant.length > 0 && html`<details><summary class="et-lien">Les précédents</summary><ul class="et-liste">${x.avant.map((a, i) => html`<li class="et-ligne"><span>Jusqu’à ce qu’il change, ${le(a.jusque)}</span><span class="et-ligne__actions"><button class="et-lien" type="button" data-faire="copier" data-quoi="motdepasse" data-rang="${i}">Copier</button></span></li>`)}</ul></details>`}
      <p class="co-etat" role="status">${id ? `Changé ${le(x.modifie)}` : ''}</p>
      <div class="et-question__choix">${id ? html`<button class="et-lien et-lien--doux" type="button" data-faire="jeter">Mettre à la corbeille du coffre</button>` : html`<button class="as-bouton" type="submit">Enregistrer</button>`}</div></form>`)
  document.body.append(d)
  const f = $('form', d), dit = $('.co-etat', d), mot = f.elements.motdepasse
  let etape = !id, neuf = null, cache = null // `neuf` : ce qu'on a tapé ou tiré ; `cache` : de quoi recacher
  const { change, bientot, garder, fermer } = tenir(d, {
    dit,
    partie: () => clearTimeout(cache),
    enregistrer: async () => {
      const v = Object.fromEntries(['titre', 'identifiant', 'adresse', 'note'].map((k) => [k, f.elements[k].value])), r = await gardien('garderSecret', id, { ...v, groupe: cheminPropre(f.elements.groupe.value), ...(neuf === null ? {} : { motdepasse: neuf }) }, { suite: etape && !!id })
      if (!id && r.deja) message('Il est déjà dans le coffre')
      id = r.id
      etape = true
      await rafraichir()
    },
  })
  const touche = () => { change('secret'); if (id) { dit.textContent = 'Enregistrement…'; bientot() } }
  const cacher = () => { clearTimeout(cache); mot.type = 'password'; if (neuf === null) mot.value = ''; $('[data-faire=montrer]', d).textContent = 'Afficher' }
  const montrer = () => { mot.type = 'text'; $('[data-faire=montrer]', d).textContent = 'Cacher'; clearTimeout(cache); cache = setTimeout(cacher, MONTRE) }
  f.addEventListener('input', (e) => {
    // Vide, la case ne l'efface pas : elle est vide aussi quand il est caché.
    if (e.target === mot) neuf = mot.value || (id ? null : '')
    if (e.target.name !== 'longueur') touche()
  })
  // Affiché, puis copié à la main : il s'efface du presse-papiers comme avec le bouton.
  for (const quoi of ['copy', 'cut']) mot.addEventListener(quoi, tenter(async (e) => {
    const t = mot.value.slice(mot.selectionStart, mot.selectionEnd)
    if (!t) return
    e.preventDefault()
    if (quoi === 'cut') { mot.setRangeText(''); mot.dispatchEvent(new Event('input', { bubbles: true })) }
    await demander('copier', t, true)
    message('Copié. Il s’efface du presse-papiers dans trente secondes.')
  }))
  f.addEventListener('submit', (e) => { e.preventDefault(); if (!id) change('secret'); fermer() })
  boutons(d, {
    fermer,
    montrer: tenter(async () => { if (mot.type === 'text') return cacher(); if (neuf === null && id) mot.value = await gardien('motDePasse', id); montrer() }),
    tirer: tenter(async () => { const v = f.elements.longueur.value; mot.value = neuf = v === 'mots' ? await gardien('tirerMots', 6) : tirerMotDePasse(parseInt(v, 10), { signes: !v.includes('sans') }); montrer(); touche() }),
    // Copier vaut enregistrer : ce qu'on va coller sur un site est déjà dans le coffre.
    copier: tenter(async (b) => { if (!id) change('secret'); await garder(); await gardien('copierSecret', id, b.dataset.quoi, b.dataset.rang === undefined ? null : +b.dataset.rang) }),
    jeter: tenter(async () => { await garder(); await gardien('jeter', id); d.close(); await rafraichir(); message(`« ${f.elements.titre.value || x.titre} » est à la corbeille du coffre, pour trente jours`, ['Annuler', tenter(async () => { await gardien('reprendre', id); await rafraichir() })]) }),
  })
  d.showModal()
  // Ce qu'on vient y faire, le plus souvent, c'est le copier.
  ;(id ? $('[data-quoi=motdepasse]', d) : f.elements.titre).focus()
})
