// Le seuil du coffre : l'ouvrir, le créer, le rouvrir avec la feuille de secours. Rien n'est encore déchiffré ici.

import { message, tenter } from '../commun/dialogue.js'
import { $, $$, html, poser } from '../commun/html.js'
import { sansAccents } from '../commun/texte.js'
import { gardien } from './liens.js'
import { MONTRER, QUATRE, champ, retapee, tirage } from './phrase.js'
import { feuilleDeSecours, mots24 } from './secours.js'

/** Lance une opération lente depuis un formulaire : tout s'éteint, l'état dit ce qui se passe. */
export const lentement = (f, texte, action) => async (e) => {
  e.preventDefault()
  const dit = $('.co-etat', f)
  dit.className = 'co-etat'
  dit.textContent = texte
  for (const x of $$('button, input, textarea', f)) x.disabled = true
  try { await action(Object.fromEntries($$('[name]', f).map((c) => [c.name, c.type === 'checkbox' ? c.checked : c.value]))) } catch (x) {
    for (const y of $$('button, input, textarea', f)) y.disabled = false
    dit.className = 'co-etat co-etat--faux'
    dit.textContent = x.message
    $('input:not([type=checkbox]), textarea', f)?.select()
  }
}

/** `motif` : pourquoi il s'est verrouillé ; `ouvrir` : ce qu'on fait une fois le coffre ouvert. Rend les actions des boutons du seuil. */
export function seuils({ vue, barre, motif, ouvrir }) {
  const actionsSecours = { imprimer: () => {} }

  function seuil() {
    poser(barre, '')
    poser(vue, html`<section class="co-seuil">
      <div><p class="as-surtitre as-surtitre--ecran">Verrouillé</p><h1 class="as-titre as-titre--ecran">Coffre</h1></div>
      ${motif() && html`<p>${motif()}</p>`}
      <form autocomplete="off">${champ('phrase', 'Votre phrase', QUATRE)}${MONTRER}
        <div class="et-actions"><button class="as-bouton" type="submit">Ouvrir</button><button class="et-lien et-lien--doux" type="button" data-faire="secours">Phrase oubliée</button></div>
        <p class="co-etat" role="status"></p></form></section>`)
    const f = $('form', vue)
    f.addEventListener('submit', lentement(f, 'Ouverture… Ces quelques secondes sont voulues : elles rendent chaque essai coûteux à qui voudrait deviner.', async ({ phrase }) => { await gardien('ouvrir', phrase); await ouvrir() }))
    $('input', f).focus()
  }

  async function avecLaFeuille() {
    poser(vue, html`<section class="co-seuil">
      <div><p class="as-surtitre as-surtitre--ecran">Verrouillé</p><h1 class="as-titre as-titre--ecran">Feuille de secours</h1></div>
      <form autocomplete="off">
        <p>Tapez les 24 mots de la feuille, dans l’ordre. Si vous l’avez faite en deux moitiés, il faut les deux.</p>
        <label class="as-champ"><span class="as-champ__libelle">Les 24 mots</span><textarea class="as-champ__saisie" name="mots" rows="4" required autocomplete="off" spellcheck="false"></textarea></label>
        <details class="at-bloc" style="border:0"><summary class="et-lien">J’ai deux moitiés</summary><label class="as-champ" style="margin-top:var(--px-3)"><span class="as-champ__libelle">Les 24 mots de l’autre moitié</span><textarea class="as-champ__saisie" name="autre" rows="4" autocomplete="off" spellcheck="false"></textarea></label></details>
        <p>Voici votre nouvelle phrase : elle remplace celle qui est oubliée. Écrivez-la sur un papier, le temps de la retenir.</p>
        ${await tirage()}
        <div class="et-actions"><button class="as-bouton" type="submit">Ouvrir</button><button class="et-lien et-lien--doux" type="button" data-faire="seuil">Revenir</button></div>
        <p class="co-etat" role="status"></p></form></section>`)
    const f = $('form', vue)
    f.addEventListener('submit', lentement(f, 'Ouverture…', async ({ mots, autre }) => {
      const phrase = await retapee(f)
      await gardien('ouvrirAvecMots', autre.trim() ? await gardien('recoller', mots, autre) : mots, phrase)
      await ouvrir()
      message('Le coffre est ouvert, et votre phrase est changée')
    }))
    $('[name=mots]', f).focus()
  }

  // ---------- créer ----------
  function accueillir() {
    poser(barre, '')
    poser(vue, html`<section class="co-seuil">
      <div><p class="as-surtitre as-surtitre--ecran">Pas encore de coffre</p><h1 class="as-titre as-titre--ecran">Coffre</h1></div>
      <p>Un endroit chiffré pour vos papiers (pièces d’identité, contrats, diplômes, ordonnances), votre carnet d’adresses et vos mots de passe.</p>
      <ul class="co-points"><li>Vos documents, leurs noms et leur taille sont illisibles sans votre phrase.</li>
        <li>Il se verrouille seul, et la clé disparaît de la mémoire de l’ordinateur.</li>
        <li>Claude n’y a pas accès, ni le reste d’Établi.</li>
        <li>Personne ne peut le rouvrir à votre place. Vous aurez une feuille de secours à garder en lieu sûr.</li></ul>
      <p><button class="as-bouton" type="button" data-faire="commencer">Créer le coffre</button></p></section>`)
  }
  async function choisirPhrase() {
    poser(vue, html`<section class="co-seuil">
      <div><p class="as-surtitre as-surtitre--ecran">Étape 1 sur 2</p><h1 class="as-titre as-titre--ecran">Votre phrase</h1></div>
      <p>Huit mots tirés au hasard : même un très gros ordinateur ne les devinera pas. Écrivez-les sur un papier, le temps de les retenir.</p>
      <form autocomplete="off">${await tirage()}
        <div class="et-actions"><button class="as-bouton" type="submit">Continuer</button></div><p class="co-etat" role="status"></p></form></section>`)
    const f = $('form', vue)
    f.addEventListener('submit', lentement(f, 'Création du coffre…', async () => { const { mots } = await gardien('creer', await retapee(f)); await secourir(mots) }))
    $('[name=phrase]', f).focus()
  }
  /** La feuille de secours, tout de suite : sans elle, une phrase oubliée est un coffre perdu. */
  async function secourir(mots) {
    const liste = mots.split('-'), rangs = [3, 11, 19].map((n) => n + Math.floor(Math.random() * 5))
    poser(vue, html`<section class="co-seuil">
      <div><p class="as-surtitre as-surtitre--ecran">Étape 2 sur 2</p><h1 class="as-titre as-titre--ecran">Feuille de secours</h1></div>
      <p><b>Ces 24 mots ouvrent le coffre si vous oubliez votre phrase.</b> Imprimez-les, ou recopiez-les à la main, ce qui ne laisse rien dans l’imprimante. Gardez la feuille loin de l’ordinateur, là où vous gardez vos papiers importants. Pas de photo : elle partirait dans un nuage.</p>
      ${mots24(mots)}
      <p class="et-actions"><button class="as-bouton as-bouton--ouvert" type="button" data-faire="imprimer-feuille">Imprimer la feuille</button></p>
      <form autocomplete="off"><p>Pour vérifier la feuille, tapez trois de ses mots.</p>
        <div class="et-grille">${rangs.map((r, i) => html`<label class="as-champ et-2"><span class="as-champ__libelle">Mot ${r + 1}</span><input class="as-champ__saisie" name="m${i}" required autocomplete="off" spellcheck="false"></label>`)}</div>
        <div class="et-actions" style="margin-top:var(--px-4)"><button class="as-bouton" type="submit">C’est fait</button><button class="et-lien et-lien--doux" type="button" data-faire="plus-tard">Plus tard</button></div><p class="co-etat" role="status"></p></form></section>`)
    const f = $('form', vue), debut = (t) => sansAccents(t).trim().slice(0, 4)
    f.addEventListener('submit', lentement(f, '', async (r) => {
      const faux = rangs.find((x, i) => debut(r[`m${i}`]) !== liste[x].slice(0, 4))
      if (faux !== undefined) throw new Error(`Le mot ${faux + 1} n’est pas celui-là. Vérifiez la feuille.`)
      await gardien('feuilleFaite')
      await ouvrir()
    }))
    actionsSecours.imprimer = () => tenter(async () => { await feuilleDeSecours([mots]) })()
  }
  return { seuil, accueillir, actions: { commencer: tenter(choisirPhrase), seuil, secours: tenter(avecLaFeuille), 'imprimer-feuille': () => actionsSecours.imprimer(), 'plus-tard': tenter(ouvrir) } }
}
