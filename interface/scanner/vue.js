// Le scanner : celui que voit cet ordinateur, ou celui d'un autre de la maison, à qui Établi se relie par SSH.

import { appeler } from '../commun/api.js'
import { confirmer, message, tenter } from '../commun/dialogue.js'
import { $, attendre, boutons, html, poser } from '../commun/html.js'
import { nouveau } from '../documents/actions.js'

export async function monter(vue) {
  let [{ commande, sauvegardes }, connus] = await Promise.all([appeler('numerisation.commande'), appeler('numerisation.connus')])
  let { scanners, serveur } = connus, soucis = [], cherche = false
  poser(vue, html`
    <div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran"><a class="et-lien" href="#outils">Outils</a></p><h1 class="as-titre as-titre--ecran">Scanner</h1>
      <p>Vos feuilles deviennent un PDF, une page chacune, à leur taille réelle. Dans le coffre, elles y vont tout droit : rien n’en est écrit en clair.</p></div></div>
    <div class="sa-presentation"><div id="sc-la"></div>
      <section class="sa-bloc"><h2 class="et-rubrique">Un scanner branché à un autre ordinateur</h2><div id="sc-relier"></div></section></div>`)

  function la() {
    poser($('#sc-la', vue), html`${scanners.length > 0 && html`<ul class="et-liste">${scanners.map((s) => html`<li class="et-ligne"><span class="et-ligne__texte"><b>${s.nom}</b><span>${s.ou === 'serveur' ? `Sur le serveur ${serveur?.hote ?? ''}` : 'Vu par cet ordinateur'}</span></span></li>`)}</ul>`}
      ${soucis.length > 0 ? html`<div class="et-note"><p>${soucis.map((s) => s.dit).join(' ')}</p></div>` : !scanners.length && !cherche && html`<p class="sa-doux">Aucun scanner pour l’instant. Branchez-le à cet ordinateur et allumez-le, puis cherchez ; ou reliez-vous à celui d’un autre ordinateur, plus bas.</p>`}
      <p class="et-actions" style="margin-top:var(--px-4)"><button class="as-bouton ${scanners.length ? '' : 'as-bouton--ouvert'}" type="button" data-faire="numeriser">Numériser</button><button class="et-lien" type="button" data-faire="chercher" ${cherche ? 'disabled' : ''}>${cherche ? 'Recherche…' : 'Chercher un scanner'}</button></p>`)
  }
  function relier() {
    poser($('#sc-relier', vue), serveur ? html`<p>Établi est relié au serveur <b>${serveur.hote}</b>${serveur.port !== 22 && `, port ${serveur.port}`}. Sa clé n’y peut que numériser. S’il ne trouve pas le scanner, il dort peut-être : appuyez sur son bouton.</p>
        <p class="et-actions" style="margin-top:var(--px-3)"><button class="et-lien" type="button" data-faire="autre">Relier de nouveau</button><button class="et-lien et-lien--doux" type="button" data-faire="delier">Ne plus s’en servir</button></p>`
      : html`<div class="sa-etapes">
      <section><h3>1. Sur l’ordinateur où il est branché, dans un terminal</h3><pre class="as-code sa-commande"><code>${commande}</code></pre><p><button class="et-lien" type="button" data-faire="copier">Copier la ligne</button></p>
        <p class="sa-doux"><code>wget -qO-</code> télécharge le script de liaison depuis le site d’Établi, et <code>sudo bash</code> l’exécute avec les droits d’administration. Il installe de quoi numériser (<code>sane-utils</code>) s’il en manque, et crée un compte à part avec la clé d’Établi, qui est au bout de la ligne : cette clé ne peut que numériser une page. Ni terminal, ni fichiers. Il faut Debian ou Ubuntu, et un serveur SSH.</p>
        ${sauvegardes && html`<p style="margin-top:var(--px-3)"><button class="as-bouton as-bouton--ouvert as-bouton--petit" type="button" data-faire="pareil">C’est fait, sur le serveur de mes sauvegardes (${sauvegardes})</button></p>`}</section>
      <form autocomplete="off"><h3>2. Ici</h3>
        <label class="as-champ"><span class="as-champ__libelle">La ligne qu’il affiche à la fin</span><textarea class="as-champ__saisie" name="ligne" rows="3" required spellcheck="false" placeholder="etabli-serveur:22:ssh-ed25519:…"></textarea><span class="as-champ__aide">Elle porte son identité : Établi refusera de parler à un autre ordinateur qui se ferait passer pour lui.</span></label>
        <label class="as-champ"><span class="as-champ__libelle">Son adresse</span><input class="as-champ__saisie" name="adresse" required spellcheck="false" placeholder="192.168.1.20"><span class="as-champ__aide">Celle que vous utilisez pour vous y connecter : un nom, ou des chiffres.</span></label>
        <div class="et-actions"><button class="as-bouton" type="submit">Relier</button><span class="sa-doux" role="status" id="sc-dit"></span></div></form></div>`)
    const f = $('#sc-relier form', vue)
    f?.elements.ligne.addEventListener('input', attendre(async () => { const r = await appeler('numerisation.lire', f.elements.ligne.value).catch(() => null); if (r?.adresse && !f.elements.adresse.value) f.elements.adresse.value = r.adresse }, 200))
    f?.addEventListener('submit', tenter(async (e) => { e.preventDefault(); await essayer(f.elements.adresse.value, f.elements.ligne.value) }))
  }
  const rendre = () => { la(); relier() }
  async function essayer(adresse, ligne) {
    const dit = $('#sc-dit', vue), b = $('#sc-relier [type=submit]', vue)
    dit.textContent = 'Connexion, puis recherche du scanner…'
    b.disabled = true
    let trouves
    try { trouves = await appeler('numerisation.relier', adresse, ligne) } finally { dit.textContent = ''; b.disabled = false }
    ({ scanners, serveur } = await appeler('numerisation.connus'))
    soucis = trouves.length ? [] : [{ dit: 'Le serveur est relié, mais son scanner ne répond pas : allumez-le, ou appuyez sur son bouton, puis cherchez de nouveau.' }]
    rendre()
    if (trouves.length) message(`Relié : ${trouves[0].nom}`)
  }

  boutons(vue, {
    numeriser: () => nouveau('pdf', { numeriser: 1 }),
    chercher: tenter(async () => {
      cherche = true
      soucis = []
      la()
      try { const r = await appeler('numerisation.chercher'); scanners = r.scanners.length ? r.scanners : []; soucis = r.soucis } finally { cherche = false; la() }
    }),
    copier: tenter(async () => { await appeler('app.copier', commande); message('Copiée : collez-la dans un terminal de l’autre ordinateur') }),
    pareil: tenter(() => essayer(null, null)),
    autre: () => { serveur = null; relier() },
    delier: tenter(async () => {
      if (!await confirmer({ titre: 'Ne plus se servir de ce scanner', texte: 'Établi oublie ce serveur et la clé qu’il a pour lui. Pour retirer aussi le compte là-bas, relancez-y la même ligne en remplaçant la clé par --retirer.', oui: 'L’oublier' })) return
      await appeler('numerisation.delier');
      // La clé est oubliée : pour s'y relier de nouveau, c'en est une autre.
      ([{ commande, sauvegardes }, { scanners, serveur }] = await Promise.all([appeler('numerisation.commande'), appeler('numerisation.connus')]))
      soucis = []
      rendre()
    }),
  })
  rendre()
  return {}
}
