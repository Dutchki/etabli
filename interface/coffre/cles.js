// Les clés du coffre, dans « Sécurité » : une clé USB, ou une clé de sécurité (YubiKey et les autres), qui l'ouvrent avec un code au lieu
// de la phrase. En ajouter, en retirer. Ce qu'on branche se voit tout seul, chaque seconde.

import { confirmer, message, montrer, tenter } from '../commun/dialogue.js'
import { $, $$, boutons, fin, html, poser } from '../commun/html.js'
import { reprocheFido, reprocheUsb } from './codes.js'
import { gardien, le, longuement, poids } from './liens.js'
import { MONTRER, champ } from './phrase.js'
import { lentement } from './seuil.js'

const GENRES = { usb: 'Clé USB', fido: 'Clé de sécurité' }
const taille = (o) => (o >= 1e9 ? `${Math.round(o / 1e9)} Go` : poids(o))

/** Une fenêtre qui regarde ce qui est branché tant qu'elle est ouverte. `regarder` est appelé tout de suite, puis chaque seconde. */
function fenetre(titre, corps, regarder) {
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-question co-cle'
  d.setAttribute('aria-labelledby', 'co-cle')
  d.setAttribute('closedby', 'none')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <form class="as-fenetre__corps" autocomplete="off"><h2 id="co-cle" class="as-titre as-titre--section-ecran">${titre}</h2>${corps}</form>`)
  document.body.append(d)
  // Fermer, c'est renoncer : la suite attend que ce qui était en cours se soit arrêté, pour dire ce qu'il en est vraiment.
  const f = $('form', d), fermee = new Promise((ok) => { d.addEventListener('close', () => { gardien('renoncerCle').catch(() => {}); d.remove(); ok(f.enCours) }) })
  const encore = async () => { if (!d.open) return; if (!f.dataset.occupe) await regarder(d).catch(() => {}); setTimeout(encore, 1000) }
  d.addEventListener('cancel', (e) => { e.preventDefault(); d.close() })
  montrer(d)
  encore()
  return { d, f, fermee }
}
/** Le formulaire s'envoie : on ne regarde plus ce qui est branché, et l'état dit ce que fait la clé. */
const envoyer = (f, action) => f.addEventListener('submit', async (e) => {
  f.dataset.occupe = 'oui'
  try { await (f.enCours = lentement(f, 'Un instant…', (c) => action(c, (t) => { $('.co-etat', f).textContent = t }))(e)) } finally { delete f.dataset.occupe }
})
const PHRASE = () => champ('phrase', 'Votre phrase', 'Elle est redemandée : un coffre laissé ouvert ne donne pas de clé.')
const deuxFois = (libelle, aide) => html`<div class="co-deux">${champ('code', libelle)}${champ('encore', 'Encore une fois')}</div><p class="co-aide">${aide}</p>`
const memes = (c) => { if (c.code !== c.encore) throw new Error('Les deux codes ne sont pas les mêmes.') }

async function ajouterUsb() {
  let vu = null, faite = null
  const { d, f, fermee } = fenetre('Ajouter une clé USB', html`
    <p>Établi y pose un petit fichier, et ne touche à rien d’autre. Avec le code, elle ouvrira le coffre.</p>
    <fieldset class="en-ou" id="co-branchees"></fieldset>
    <label class="as-champ"><span class="as-champ__libelle">Son nom, pour vous</span><input class="as-champ__saisie" name="nom" maxlength="60" placeholder="Celle du trousseau"></label>
    ${deuxFois('Un code', 'Huit caractères au moins, des chiffres ou des lettres. Si quelqu’un a la clé et l’ordinateur, il ne lui manque que ce code.')}${PHRASE()}${MONTRER}
    <div class="et-question__choix"><button class="as-bouton" type="submit">Ajouter</button></div><p class="co-etat" role="status"></p>`, async () => {
    const l = await gardien('clesPossibles'), t = JSON.stringify([l.usb.map((x) => [x.la, x.figee, x.attend]), l.fermees]), bonnes = l.usb.filter((x) => !x.figee && !x.attend)
    if (t === vu || !d?.open) return
    vu = t
    const coche = $('[name=point]:checked', f)?.value
    poser($('#co-branchees', f), html`<legend class="as-champ__libelle">Laquelle</legend>
      ${bonnes.map((x, i) => html`<label class="as-case en-choix"><input type="radio" name="point" value="${x.point}" ${x.point === coche || (!bonnes.some((y) => y.point === coche) && i === 0) ? 'checked' : ''}><span><b>${x.nom}</b><small>${x.taille ? `${taille(x.taille)}, ${taille(x.libre)} libres` : ''}</small></span></label>`)}
      ${l.usb.filter((x) => x.figee || x.attend).map((x) => html`<p class="en-choix"><span><b>${x.nom}</b><small>${!x.figee ? 'Un instant…' : x.amovible ? 'Elle ne répond pas. Si aucune copie n’est en cours, éjectez-la, puis remettez-la.' : 'Ce disque ne répond pas encore.'}</small></span></p>`)}
      ${l.fermees.map((x) => html`<p class="en-choix"><span><b>${x.nom}</b><small>Branchée, mais pas encore ouverte par le bureau. <button class="et-lien" type="button" data-faire="monter" data-source="${x.source}">L’ouvrir</button></small></span></p>`)}
      ${!l.usb.length && !l.fermees.length && html`<p class="co-etat">Branchez une clé USB : elle apparaîtra ici.</p>`}`)
  })
  boutons(d, { fermer: () => d.close(), monter: tenter((b) => gardien('monterCle', b.dataset.source)) })
  envoyer(f, async (c, dire) => {
    const point = $('[name=point]:checked', f)?.value
    if (!point) throw new Error('Branchez d’abord une clé USB.')
    if (reprocheUsb(c.code)) throw new Error(reprocheUsb(c.code))
    memes(c)
    faite = await longuement(dire, 'ajouterCle', 'usb', { point, nom: c.nom, code: c.code, phrase: c.phrase })
    d.close()
  })
  await fermee
  return faite
}

async function ajouterFido() {
  let vue = null, faite = null, etat = null
  const { d, f, fermee } = fenetre('Ajouter une clé de sécurité', html`<div id="co-fido" class="co-formulaire"><p class="co-etat">Un instant…</p></div>`, async () => {
    const { fido } = await gardien('clesPossibles'), t = JSON.stringify(fido.map((x) => x.la))
    if (t === vue || !d?.open) return
    vue = t
    etat = null
    const zone = $('#co-fido', f)
    if (!fido.length) return poser(zone, html`<p>Une YubiKey, ou une autre clé à la norme FIDO2. Elle ne se copie pas, et se bloque après huit codes faux.</p><p class="co-etat" role="status">Branchez-la : elle apparaîtra ici.</p>`)
    try { etat = await gardien('regarderFido') } catch (e) { return poser(zone, html`<p>${e.message}</p><p class="co-etat" role="status"></p>`) }
    if (!d.open) return
    poser(zone, html`<p><b>${etat.nom}</b> est branchée. ${etat.code ? '' : 'Elle n’a pas encore de code : choisissez-le ici. Il servira partout où cette clé en demandera un.'}</p>
      <label class="as-champ"><span class="as-champ__libelle">Son nom, pour vous</span><input class="as-champ__saisie" name="nom" maxlength="60" placeholder="YubiKey du trousseau"></label>
      ${etat.code ? champ('code', 'Son code', 'Celui qu’elle a déjà. Huit essais faux la bloquent.') : deuxFois('Son code', 'Six caractères au moins, des chiffres ou des lettres.')}${PHRASE()}${MONTRER}
      <div class="et-question__choix"><button class="as-bouton" type="submit">Ajouter</button></div><p class="co-etat" role="status"></p>`)
    $('[name=nom]', f).focus()
  })
  boutons(d, { fermer: () => d.close() })
  envoyer(f, async (c, dire) => {
    if (!etat) return
    if (!etat.code) { if (reprocheFido(c.code)) throw new Error(reprocheFido(c.code)); memes(c) }
    try { faite = await longuement(dire, 'ajouterCle', 'fido', { nom: c.nom, code: c.code, neuf: !etat.code, phrase: c.phrase }) } catch (e) {
      // Son code a pu être posé avant que le reste ne rate : elle se regarde de nouveau, et le motif reste à lire.
      const dit = e.message
      if (e.code !== 'code' && e.code !== 'phrase') { vue = null; setTimeout(() => message(dit)) }
      throw e
    }
    d.close()
  })
  await fermee
  return faite
}

/** La rubrique : ce qui ouvre déjà ce coffre, et de quoi en ajouter. `rafraichir` : le journal et l'état du coffre ont changé. */
export async function rubriqueCles(ou, { rafraichir }) {
  const rendre = async () => {
    const { cles, retrait } = await gardien('cles')
    poser(ou, html`<h3>Ouvrir avec une clé et un code</h3>
      <p>Une clé branchée à l’ordinateur, et son code, au lieu de la phrase. La phrase et la feuille de secours marchent toujours : une clé perdue n’enferme rien.</p>
      ${cles.length > 0 && html`<ul class="et-liste">${cles.map((c) => html`<li class="et-ligne"><span class="et-ligne__texte"><b>${c.nom}</b><span>${[GENRES[c.genre], c.inconnue && 'inconnue de ce coffre : sans doute d’avant un changement de sa clé', c.ajoutee && `ajoutée ${le(c.ajoutee)}`, c.servie && `a servi ${le(c.servie, { heure: true })}`].filter(Boolean).join(', ')}</span></span><button class="et-lien et-lien--doux" type="button" data-faire="retirer" data-id="${c.id}" data-genre="${c.genre}" aria-label="Retirer ${c.nom}">Retirer</button></li>`)}</ul>
        <label class="as-case" style="font-size:14.5px"><input type="checkbox" data-retrait ${retrait ? 'checked' : ''}>Verrouiller dès que la clé qui l’a ouvert est retirée</label>`}
      <div class="et-actions"><button class="et-lien" type="button" data-faire="usb">Ajouter une clé USB</button><button class="et-lien" type="button" data-faire="fido">Ajouter une clé de sécurité</button></div>
      <p class="co-etat">Une clé USB ordinaire se copie en un instant : à qui l’a eue en main, il ne reste que le code à trouver. Une clé de sécurité (YubiKey) ne se copie pas, et se bloque après huit codes faux.</p>`)
  }
  const ajouter = (faire) => tenter(async () => { const c = await faire(); await rendre(); if (!c) return; await rafraichir(); message(`« ${c.nom} » ouvre maintenant ce coffre, avec son code`) })
  boutons(ou, {
    usb: ajouter(ajouterUsb),
    fido: ajouter(ajouterFido),
    retirer: tenter(async (b) => {
      const nom = $('b', b.closest('li')).textContent, usb = b.dataset.genre === 'usb', derniere = $$('[data-faire=retirer]', ou).length === 1
      if (!await confirmer({ chemin: 'coffre', titre: `Retirer « ${nom} »`, texte: [`Elle n’ouvrira plus ce coffre.${usb ? ' Branchée, son fichier en est effacé.' : ''}`, ...(derniere ? [html`<b>C’est la seule.</b> Il ne s’ouvrira plus qu’avec votre phrase ou la feuille de secours : assurez-vous d’avoir l’une des deux.`] : []), fin(`${usb ? 'Si quelqu’un a pu la copier, ou connaît son code' : 'Si elle est perdue et que quelqu’un connaît son code'}, changez aussi la clé du coffre : une vieille copie du dossier s’ouvrirait encore avec elle`)], oui: 'Retirer' })) return
      if (usb) message('Un instant…')
      const { reste, muette } = await gardien('retirerCle', b.dataset.id)
      await rendre()
      await rafraichir()
      message(reste ? `« ${nom} » n’ouvre plus ce coffre. Son fichier est resté sur « ${reste} », qui ne se laisse pas écrire : il ne sert plus à rien.`
        : muette ? `« ${nom} » n’ouvre plus ce coffre. « ${muette} » ne répond pas : si c’est elle, son fichier y est encore, et ne sert plus à rien.` : 'La clé est retirée')
    }),
  })
  ou.addEventListener('change', tenter(async (e) => { if (e.target.matches('[data-retrait]')) await gardien('verrouRetrait', e.target.checked) }))
  await rendre()
}
