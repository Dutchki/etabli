// Les réglages : la fiche d'identité, le thème, le dossier, Claude, les mises à jour.

import { appeler, quand } from '../commun/api.js'
import { message, tenter } from '../commun/dialogue.js'
import { $, attendre, boutons, fin, html, poser } from '../commun/html.js'
import { dessinSignature } from '../outils/pdf/poses.js'

const CHAMPS = [
  ['prenom', 'Prénom', 'et-3'], ['nom', 'Nom', 'et-3'], ['qualite', 'Qualité ou fonction', '', 'Facultatif'],
  ['adresse', 'Adresse', ''], ['cp', 'Code postal', 'et-2'], ['ville', 'Ville', 'et-4'],
  ['tel', 'Téléphone', 'et-3'], ['mail', 'E-mail', 'et-3'], ['site', 'Site ou portfolio', ''], ['linkedin', 'LinkedIn', 'et-3'], ['github', 'GitHub', 'et-3'],
]

export async function monter(vue) {
  let fiche = await appeler('fiche.lire')
  const infos = await appeler('app.infos')
  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran">Établi</p><h1 class="as-titre as-titre--ecran">Réglages</h1></div></div>
    <div class="et-colonnes">
      <section><h2 class="et-rubrique">Votre fiche <small id="etat" role="status"></small></h2>
        <p style="margin-bottom:var(--px-5)">Un nouveau courrier et un nouveau CV la reprennent. Les documents déjà faits ne changent pas.</p>
        <form class="et-grille" id="fiche" autocomplete="off"></form></section>
      <div>
        <section style="margin-bottom:var(--px-10)"><h2 class="et-rubrique">Apparence <a class="et-lien" href="#accueil/modifier">Ranger l’accueil</a></h2>
          <div class="et-choix" id="theme" role="group" aria-label="Thème">${[['auto', 'Comme le système'], ['jour', 'Jour'], ['nuit', 'Nuit']].map(([id, nom]) => html`<button type="button" data-faire="theme" data-id="${id}" aria-pressed="${String(infos.theme === id)}">${nom}</button>`)}</div></section>
        <section style="margin-bottom:var(--px-10)"><h2 class="et-rubrique">Votre dossier</h2>
          <p>Tout ce que vous faites est dans <code>${infos.dossier}</code>, en fichiers ordinaires. Pour changer d’ordinateur, copiez-le au même endroit.</p>
          <p class="et-actions" style="margin-top:var(--px-3)"><button class="et-lien" type="button" data-faire="dossier">Ouvrir le dossier</button><a class="et-lien" href="#sauvegardes">Sauvegardes</a></p>
          ${infos.abimes.length > 0 && html`<div class="et-note et-note--appui" style="margin-top:var(--px-3)"><p><b>Des fichiers sont illisibles :</b></p>${infos.abimes.map((a) => html`<p>${a.message}</p>`)}</div>`}</section>
        <section style="margin-bottom:var(--px-10)"><h2 class="et-rubrique">Claude</h2><div id="claude"></div></section>
        <section style="margin-bottom:var(--px-10)"><h2 class="et-rubrique">Mises à jour</h2><div id="maj"><p class="ca-doux">Vérification…</p></div></section>
        <section><h2 class="et-rubrique">À propos</h2><p>Établi ${infos.version}, sur Electron ${infos.electron}. Établi ne se connecte que pour demander sa dernière version, vers les endroits où vous avez choisi de sauvegarder, et pour prouver la date d’un document si vous le demandez : une empreinte part alors, jamais le document.</p>
          <p style="margin-top:var(--px-3)"><button class="et-lien" type="button" data-faire="depot">Le code, sur GitHub</button></p></section>
      </div>
    </div>`)

  async function rendreClaude() {
    const c = await appeler('claude.etat')
    poser($('#claude', vue), html`
      <p>Depuis vos conversations, Claude peut chercher dans vos documents, écrire un courrier ou un CV, et tenir le suivi des candidatures. Il ne peut rien supprimer ni envoyer, et Établi garde une copie avant chaque modification.</p>
      <p style="margin-top:var(--px-3)">Ce que Claude lit entre dans la conversation, comme si vous l’aviez collé.</p>
      ${c.vu && html`<p style="margin-top:var(--px-3)"><b>Dernier contact avec Claude :</b> ${fin(quand(c.vu))}</p>`}
      ${!c.extension ? html`<p class="ca-doux" style="margin-top:var(--px-3)">Le connecteur est livré avec le paquet Debian.</p>`
        : !c.application ? html`<p style="margin-top:var(--px-3)">Il faut l’application Claude sur cet ordinateur. <button class="et-lien" type="button" data-faire="installer-claude">Comment l’installer</button></p>`
          : c.vu ? html`<p style="margin-top:var(--px-3)"><button class="et-lien et-lien--doux" type="button" data-faire="ajouter-claude">Ajouter de nouveau Établi à Claude</button></p>`
            : html`<p style="margin-top:var(--px-3)"><button class="as-bouton" type="button" data-faire="ajouter-claude">Ajouter Établi à Claude</button></p>
              <p class="ca-doux" style="margin-top:var(--px-3)">L’application Claude s’ouvre et propose d’installer Établi. Rien ne s’ouvre ? <button class="et-lien et-lien--doux" type="button" data-faire="montrer-claude">Montrez le fichier</button> et glissez-le dans les réglages de Claude, rubrique Extensions.</p>`}`)
  }
  await rendreClaude()
  // On revient de Claude : l'état a pu changer.
  const retour = tenter(rendreClaude)
  window.addEventListener('focus', retour)

  const form = $('#fiche', vue)
  function rendreFiche() {
    poser(form, html`${CHAMPS.map(([k, nom, classe, precision]) => html`<label class="as-champ ${classe}"><span class="as-champ__libelle">${nom}${precision && html` <small>${precision}</small>`}</span>${k === 'adresse' ? html`<textarea class="as-champ__saisie" style="min-height:0" name="${k}" rows="2">${fiche[k]}</textarea>` : html`<input class="as-champ__saisie" name="${k}" value="${fiche[k]}">`}</label>`)}
      <div class="as-champ"><span class="as-champ__libelle">Photo <small>Pour les CV qui en ont une</small></span><div class="et-actions">${fiche.photo && html`<img src="${fiche.photo.src}" alt="Votre photo" style="width:64px;height:78px;object-fit:cover">`}<button class="et-lien" type="button" data-faire="photo">${fiche.photo ? 'Changer' : 'Choisir une photo'}</button>${fiche.photo && html`<button class="et-lien et-lien--doux" type="button" data-faire="sans-photo">Retirer</button>`}</div></div>
      <div class="as-champ"><span class="as-champ__libelle">Signature <small>Pour signer un PDF</small></span><div class="et-actions">${fiche.signature && html`<span class="re-signature" data-theme="jour">${dessinSignature(fiche.signature)}</span>`}<button class="et-lien" type="button" data-faire="signature">${fiche.signature ? 'Changer' : 'Ajouter votre signature'}</button></div></div>`)
  }
  rendreFiche()

  const etat = $('#etat', vue)
  let attente = false
  const enregistrer = tenter(async () => {
    attente = false
    for (const [k] of CHAMPS) fiche[k] = form.elements[k].value
    await appeler('fiche.ecrire', fiche)
    etat.textContent = 'Enregistrée'
  })
  const bientot = attendre(enregistrer, 600)
  form.addEventListener('input', () => { attente = true; etat.textContent = ''; bientot() })
  form.addEventListener('submit', (e) => e.preventDefault())

  boutons(vue, {
    theme: tenter(async (b) => { await appeler('app.theme', b.dataset.id); for (const x of $('#theme', vue).children) x.setAttribute('aria-pressed', String(x === b)) }),
    dossier: tenter(() => appeler('app.dossier')),
    depot: () => appeler('app.lien', 'https://github.com/Dutchki/etabli'),
    'ajouter-claude': tenter(async () => { await appeler('claude.ajouter'); message('Établi s’ouvre dans Claude : choisissez « Installer »') }),
    'montrer-claude': tenter(() => appeler('claude.montrer')),
    'installer-claude': () => appeler('app.lien', 'https://code.claude.com/docs/en/desktop-linux'),
    copier: tenter(async (b) => { await appeler('app.copier', b.dataset.texte); message('Commande copiée : collez-la dans un terminal') }),
    photo: tenter(async () => {
      const { choisirPhoto } = await import('../commun/photo.js')
      const src = await choisirPhoto()
      if (src) { fiche.photo = { src, shape: 'round', zoom: 1, x: 50, y: 35 }; await enregistrer(); rendreFiche() }
    }),
    'sans-photo': tenter(async () => { fiche.photo = null; await enregistrer(); rendreFiche() }),
    signature: tenter(async () => {
      const { demanderSignature } = await import('../outils/pdf/signature.js')
      const r = await demanderSignature(fiche.signature, { ou: 'fiche' })
      if (r) { fiche.signature = r.signature; await enregistrer(); rendreFiche() }
    }),
  })

  appeler('app.maj').then((m) => poser($('#maj', vue), m.nouvelle
    ? html`<p><b>La version ${m.publiee} est disponible.</b> Vous avez la ${m.installee}. Dans un terminal :</p><pre class="as-code" style="margin:var(--px-3) 0;white-space:pre-wrap"><code>${m.commande}</code></pre><button class="et-lien" type="button" data-faire="copier" data-texte="${m.commande}">Copier la commande</button>`
    : html`<p>${m.publiee ? `Établi est à jour (version ${m.installee}).` : 'Pas de réponse du site d’Établi : la vérification se refera au prochain lancement.'} Les mises à jour arrivent avec celles du système : <code>sudo apt update && sudo apt upgrade</code>.</p>`)).catch(() => {})

  return {
    actualiser: async (quoi) => {
      if (quoi !== 'fiche') return
      const neuve = await appeler('fiche.lire')
      if (attente || form.contains(document.activeElement)) fiche.signature = neuve.signature // enregistrée depuis un PDF : ne pas l'effacer
      else { fiche = neuve; rendreFiche() }
    },
    finir: async () => { bientot.annuler(); if (attente) await enregistrer() },
    quitter: () => window.removeEventListener('focus', retour),
  }
}
