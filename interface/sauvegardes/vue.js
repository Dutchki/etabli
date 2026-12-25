// Les sauvegardes : où elles vont, où elles en sont, et de quoi y retrouver un fichier.

import { appeler, quand, sur, taille } from '../commun/api.js'
import { confirmer, message, tenter } from '../commun/dialogue.js'
import { aujourdhui, imprimer, listeMots, page } from '../commun/feuille-secours.js'
import { $, $$, attendre, boutons, fin, html, pluriel, poser } from '../commun/html.js'

const GENRES = { ici: 'Pour revenir en arrière : un fichier effacé, une version d’avant', disque: 'Un disque ou une clé', serveur: 'Un serveur à la maison', proton: 'Dans le nuage, chez Proton' }

export async function monter(vue, parametre) {
  if (parametre?.startsWith('retrouver')) return retrouver(vue, parametre.split('/')[1])
  let etat = await appeler('sauvegardes.etat')

  function rendre() {
    poser(vue, html`<div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran">Vos documents, à l’abri</p><h1 class="as-titre as-titre--ecran">Sauvegardes</h1></div>
        ${etat.reglees && html`<div class="et-actions"><button class="as-bouton as-bouton--petit" type="button" data-faire="maintenant" ${etat.enCours || (etat.suspendues && etat.vide) ? 'disabled' : ''}>Sauvegarder maintenant</button><button class="et-lien et-lien--doux" type="button" data-faire="suspendre">${etat.suspendues ? 'Reprendre' : 'Suspendre'}</button></div>`}</div>
      ${!etat.restic && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>Il manque restic</b>, l’outil libre qui fait les sauvegardes. Dans un terminal : <code>sudo apt install restic</code> <button class="et-lien" type="button" data-faire="copier" data-texte="sudo apt install restic">Copier</button></p></div>`}
      ${etat.reglees ? tableau() : presentation()}`)
  }

  // ---------- pas encore ----------
  const presentation = () => html`<div class="sa-presentation">
    <p>Une copie chiffrée de tout votre dossier Établi, refaite chaque heure quand quelque chose a changé. Elle garde toutes les versions : un fichier effacé ou abîmé se retrouve.</p>
    <ul class="sa-points"><li><b>Sur cet ordinateur</b>, pour revenir en arrière.</li><li><b>Sur un disque ou un serveur à la maison</b>, si l’ordinateur tombe en panne.</li><li><b>Sur Proton Drive</b>, s’il arrive quelque chose à la maison.</li></ul>
    <p>Tout est chiffré avant de partir, avec une clé que vous seul avez. Le coffre, déjà chiffré, l’est alors deux fois.</p>
    <p class="et-actions"><button class="as-bouton" type="button" data-faire="commencer" ${etat.restic ? '' : 'disabled'}>Commencer</button><button class="et-lien" type="button" data-faire="reprendre" ${etat.restic ? '' : 'disabled'}>J’ai déjà des sauvegardes</button></p></div>`

  // ---------- réglées ----------
  function tableau() {
    const la = new Set(etat.endroits.map((e) => e.genre))
    return html`
      ${etat.enCours && suivi()}
      ${etat.aConfirmer && html`<div class="et-note" style="margin-bottom:var(--px-6)"><p>Les 24 mots que vous avez tapés n’ont encore rien ouvert : ils ne sont gardés nulle part en attendant. <button class="et-lien" type="button" data-faire="reprendre">En taper d’autres</button></p></div>`}
      ${etat.plein && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>Il n’y a presque plus de place sur cet ordinateur.</b> Les sauvegardes ne peuvent plus se faire, ni ici, ni ailleurs. Libérez-en.</p></div>`}
      ${etat.souci && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>${etat.souci.dit}</b> ${etat.souci.code === 'vide-ici' ? 'Les versions d’avant sont toujours là.' : 'Rien n’est sauvegardé en attendant.'}</p>${etat.souci.code === 'vide-ici' && html`<p class="et-actions" style="margin-top:var(--px-3)"><a class="et-lien" href="#sauvegardes/retrouver/ici">Retrouver</a><button class="et-lien et-lien--doux" type="button" data-faire="vide">C’est voulu</button></p>`}</div>`}
      ${etat.bloque && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>Les sauvegardes commencent, et ne vont pas au bout</b> (dernière finie : ${etat.passage ? quand(etat.passage) : 'aucune'}). « Sauvegarder maintenant » montre où elles s’arrêtent.</p></div>`}
      ${etat.liens.length > 0 && html`<div class="et-note" style="margin-bottom:var(--px-6)"><p>${etat.liens.length > 1 ? `${etat.liens.length} liens mènent à des dossiers rangés` : 'Un lien mène à un dossier rangé'} ailleurs : ce qu’il${etat.liens.length > 1 ? 's contiennent' : ' contient'} n’est pas sauvegardé. ${etat.liens.slice(0, 3).join(', ')}</p></div>`}
      ${etat.suspendues && etat.vide && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>Établi est vide sur cet ordinateur.</b> Ajoutez l’endroit où sont vos sauvegardes, puis choisissez « Retrouver » : tout peut reprendre sa place. Rien n’est sauvegardé en attendant.</p></div>`}
      ${etat.suspendues && !etat.vide && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>Les sauvegardes sont suspendues.</b> Rien n’est sauvegardé tant que vous ne les reprenez pas.</p></div>`}
      ${!etat.feuille && !etat.vide && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>La feuille de secours n’est pas faite.</b> Si vous perdez cet ordinateur, elle seule rouvrira vos sauvegardes. <button class="et-lien" type="button" data-faire="feuille">La faire maintenant</button></p></div>`}
      <section><h2 class="et-rubrique">Où elles sont</h2><ul class="sa-lieux">${etat.endroits.map(lieu)}</ul></section>
      <section class="sa-bloc"><h2 class="et-rubrique">Ajouter un endroit</h2><div class="sa-ajouter">
        <article><h3>Un disque ou une clé USB</h3><p>Sauvegardé dès qu’il est branché. Débranché le reste du temps, rien ne peut l’atteindre.</p><button class="et-lien" type="button" data-faire="disque">Choisir</button></article>
        ${!la.has('serveur') && html`<article><h3>Un serveur à la maison</h3><p>Par SSH. Établi ne peut qu’y ajouter : un ordinateur piraté n’effacerait pas les sauvegardes d’avant.</p><button class="et-lien" type="button" data-faire="serveur">Relier</button></article>`}
        ${!la.has('proton') && html`<article><h3>Proton Drive</h3><p>Par leur outil officiel. Chiffré par Établi avant de partir, puis encore par Proton.</p><button class="et-lien" type="button" data-faire="proton">Relier</button></article>`}</div></section>
      <section class="sa-bloc"><h2 class="et-rubrique">Comment ça se passe</h2><div class="sa-presentation">
        <p>${etat.suspendues ? 'Les sauvegardes reprendront quand vous le direz.' : etat.minuterie === 'active' ? 'Toutes les heures, même quand Établi est fermé. Une heure manquée se rattrape au démarrage.' : 'Toutes les heures, tant qu’Établi est ouvert.'} Rien ne part si rien n’a changé.</p>
        <p>Chaque mois, Établi refait une vraie restauration de chaque endroit et la compare, fichier par fichier : une sauvegarde qu’on n’a jamais relue n’en est pas une.</p>
        <p>Les 24 mots qui les chiffrent sont sur cet ordinateur et sur votre feuille de secours${etat.feuille ? fin(`, faite ${quand(etat.feuille, { heure: false })}`) : '.'} <button class="et-lien" type="button" data-faire="feuille">${etat.feuille ? 'La refaire' : 'La faire'}</button></p></div></section>`
  }
  const suivi = () => { const x = etat.enCours, e = etat.endroits.find((y) => y.id === x.endroit); return html`<div class="et-note sa-suivi" role="status"><p><b>${x.etape}</b>${e && ` · ${e.nom}`}${x.part > 0 && ` · ${Math.round(x.part * 100)} %`}</p>${x.part != null && html`<progress max="1" value="${x.part}"></progress>`}</div>` }

  function lieu(e) {
    const ou = e.genre === 'disque' ? e.chemin : e.genre === 'serveur' ? `${e.hote}${e.port === 22 ? '' : `, port ${e.port}`}` : GENRES[e.genre]
    return html`<li data-id="${e.id}"><div><h3>${e.genre === 'serveur' ? 'Votre serveur' : e.nom}</h3><p>${ou}</p>
        ${e.erreur ? html`<p class="${e.enRetard ? 'sa-souci' : ''}">${e.erreur.dit}${e.dernier ? fin(` Dernière sauvegarde ${quand(e.dernier)}`) : ''}</p>`
          : e.dernier ? html`<p class="${e.traine ? 'sa-souci' : ''}">${e.aJour ? 'À jour' : e.traine ? 'Rien n’y est arrivé depuis longtemps' : 'À compléter au prochain passage'}. ${fin([`Dernière sauvegarde ${quand(e.dernier)}`, e.versions && pluriel(e.versions, 'version'), e.genre === 'ici' && etat.place > 0 && taille(etat.place)].filter(Boolean).join(', '))}</p>` : html`<p>Pas encore de sauvegarde.</p>`}
        ${e.essai && html`<p>Restauration d’essai réussie ${quand(e.essai.date, { heure: false })} : ${pluriel(e.essai.fichiers, 'fichier')}, tous identiques.</p>`}</div>
      <div class="et-actions">${(e.dernier || etat.vide) && html`<a class="et-lien" href="#sauvegardes/retrouver/${e.id}">Retrouver</a>`}
        ${e.erreur?.code === 'connexion' && html`<button class="et-lien" type="button" data-faire="proton">Se reconnecter</button>`}
        ${e.aRefaire && html`<button class="et-lien" type="button" data-faire="recommencer" ${etat.enCours ? 'disabled' : ''}>Recommencer ici</button>`}
        ${['identite', 'refuse', 'outil', 'vide'].includes(e.erreur?.code) && e.genre === 'serveur' && html`<button class="et-lien" type="button" data-faire="serveur">Relier de nouveau</button>`}
        ${e.dernier && html`<button class="et-lien et-lien--doux" type="button" data-faire="verifier" ${etat.enCours ? 'disabled' : ''}>Vérifier</button>`}
        ${e.genre !== 'ici' && html`<button class="et-lien et-lien--doux" type="button" data-faire="retirer">Retirer</button>`}</div></li>`
  }
  const relire = async () => { etat = await appeler('sauvegardes.etat'); if (!$('dialog[open]')) rendre() }
  /** Sauvegarde, et dit ce qui s'est passé. */
  const passer = async (seulement = null, essayer = false) => {
    if (etat.suspendues && etat.vide) return message('Ajouté. Choisissez « Retrouver » pour remettre vos documents en place.')
    const b = await appeler('sauvegardes.maintenant', { seulement, essayer }), rates = Object.entries(b).filter(([, x]) => x.erreur)
    await relire()
    const oublie = (seulement ?? []).find((x) => !b[x])
    message(rates.length ? `${etat.endroits.find((e) => e.id === rates[0][0])?.nom} : ${rates[0][1].erreur}` : oublie ? 'Rien n’a encore été sauvegardé à cet endroit' : essayer ? 'Tout se relit, et la restauration d’essai est identique' : Object.values(b).some((x) => x.fait === 'sauvegardé') ? 'C’est sauvegardé' : 'Rien n’a changé depuis la dernière sauvegarde')
  }

  // ---------- la feuille ----------
  const feuille = tenter(async () => {
    const { mots, depot, endroits } = await appeler('sauvegardes.mots')
    const d = fenetre('Feuille de secours', html`<p><b>Ces 24 mots rouvrent vos sauvegardes si cet ordinateur est perdu.</b> Imprimez-les, ou recopiez-les à la main. Gardez la feuille avec vos papiers importants, loin de l’ordinateur. Pas de photo.</p>${listeMots(mots)}
      <p class="sa-doux">Ils n’ouvrent pas le coffre : il garde sa phrase, et sa propre feuille.</p>
      <div class="et-actions"><button class="as-bouton" type="button" data-faire="imprimer">Imprimer</button><button class="et-lien" type="button" data-faire="faite">Je les ai recopiés</button></div>`)
    const faite = async () => { await appeler('sauvegardes.feuilleFaite'); d.close(); await relire(); message('Notée. Gardez-la en lieu sûr.') }
    boutons(d, {
      imprimer: tenter(async () => {
        if (!await imprimer(feuillePapier(mots, depot, endroits), () => appeler('sauvegardes.imprimer'))) return
        if (await confirmer({ titre: 'La feuille est-elle bien sortie ?', texte: 'Vérifiez que les 24 mots se lisent tous.', oui: 'Oui, je la range', non: 'Non' })) await faite()
      }),
      faite: tenter(faite), fermer: () => d.close(),
    })
  })
  const feuillePapier = (mots, depot, endroits) => page({
    titre: 'Feuille de secours des sauvegardes', mots, dit: `Ces 24 mots rouvrent les sauvegardes d’Établi, si l’ordinateur est perdu ou en panne. Faite le ${aujourdhui()}.`,
    rubriques: [
      ['Où sont les sauvegardes', html`${endroits.filter((e) => e.genre !== 'ici').map((e) => html`<p>${e.genre === 'disque' ? `Sur le disque « ${e.nom} », dossier « Sauvegardes Etabli ».` : e.genre === 'serveur' ? `Sur le serveur ${e.hote}, dossier /var/lib/etabli-sauvegardes/depots/${depot}.` : `Sur Proton Drive, dossier Etabli/${depot}-….`}</p>`)}${endroits.length < 2 && html`<p>Seulement sur cet ordinateur, le ${aujourdhui()}. Ajoutez un autre endroit : cette feuille servira aussi pour lui.</p>`}`],
      ['Avec Établi, sur un autre ordinateur', html`<p>Installez Établi (etabli.aslak.fr), puis Outils, Sauvegardes, « J’ai déjà des sauvegardes », et tapez ces 24 mots. Les quatre premières lettres de chaque mot suffisent.</p>`],
      ['Sans Établi', html`<p>Avec l’outil libre <code>restic</code> (restic.net), depuis le disque, le serveur, ou une copie du dossier de Proton Drive :</p><pre>restic -r DOSSIER snapshots
restic -r DOSSIER restore latest --target retour</pre><p>Il demande un mot de passe : les 24 mots, en minuscules, avec un tiret entre deux. Le QR code les contient ainsi.</p>`],
    ],
    pied: 'Le coffre, dans ces sauvegardes, reste chiffré par sa propre phrase : gardez aussi sa feuille. Qui a cette feuille et une copie des sauvegardes lit tout le reste.',
  })

  // ---------- relier ----------
  const serveur = tenter(async () => {
    const { commande } = await appeler('sauvegardes.serveur.preparer')
    const d = fenetre('Un serveur à la maison', html`<div class="sa-etapes">
      <section><h3>1. Sur le serveur, dans un terminal</h3><pre class="as-code sa-commande"><code>${commande}</code></pre><p><button class="et-lien" type="button" data-faire="copier">Copier la ligne</button></p>
        <p class="sa-doux"><code>wget -qO-</code> télécharge le script de liaison depuis le site d’Établi, et <code>sudo bash</code> l’exécute avec les droits d’administration. Il crée un compte à part, y dépose la clé d’Établi, qui est au bout de la ligne, et installe rclone, qui reçoit les sauvegardes. Il ne change pas la configuration de SSH.</p></section>
      <form autocomplete="off"><h3>2. Ici</h3>
        <label class="as-champ"><span class="as-champ__libelle">La ligne que le serveur affiche à la fin</span><textarea class="as-champ__saisie" name="ligne" rows="3" required spellcheck="false" placeholder="etabli-serveur:22:ssh-ed25519:…"></textarea><span class="as-champ__aide">Elle porte son identité : Établi refusera de parler à un autre serveur qui se ferait passer pour lui.</span></label>
        <label class="as-champ"><span class="as-champ__libelle">Son adresse</span><input class="as-champ__saisie" name="adresse" required spellcheck="false" placeholder="192.168.1.20"><span class="as-champ__aide">Celle que vous utilisez pour vous y connecter : un nom, ou des chiffres.</span></label>
        <div class="et-actions"><button class="as-bouton" type="submit">Relier</button><span class="sa-doux" role="status"></span></div></form></div>`)
    const f = $('form', d), dit = $('[role=status]', f)
    f.elements.ligne.addEventListener('input', attendre(async () => { const r = await appeler('sauvegardes.serveur.lire', f.elements.ligne.value).catch(() => null); if (r?.adresse && !f.elements.adresse.value) f.elements.adresse.value = r.adresse }, 200))
    boutons(d, { fermer: () => d.close(), copier: tenter(async () => { await appeler('app.copier', commande); message('Copiée : collez-la dans un terminal du serveur') }) })
    f.addEventListener('submit', tenter(async (e) => {
      e.preventDefault()
      dit.textContent = 'Connexion au serveur…'
      const b = $('[type=submit]', f)
      b.disabled = true
      try { await appeler('sauvegardes.serveur.relier', f.elements.adresse.value, f.elements.ligne.value) } finally { dit.textContent = ''; b.disabled = false }
      d.close()
      await relire()
      message('Le serveur est relié')
      await passer(['serveur'])
    }))
    f.elements.ligne.focus()
  })

  const proton = tenter(async () => {
    const d = fenetre('Proton Drive', html`<div id="sa-proton"><p class="sa-doux">Un instant…</p></div>`), zone = $('#sa-proton', d)
    let p = null, attente = false
    const montrer = () => poser(zone, attente ? html`<p><b>Connectez-vous dans votre navigateur.</b> Une page de Proton s’y est ouverte. Établi ne voit ni votre adresse, ni votre mot de passe : l’outil de Proton garde la connexion dans le trousseau du système.</p>
          <p class="et-actions"><button class="et-lien" type="button" data-faire="ouvrir">Rien ne s’est ouvert</button><button class="et-lien et-lien--doux" type="button" data-faire="annuler">Annuler</button></p>`
      : !p.outil ? html`<p>Établi se sert de l’outil officiel de Proton pour Linux. Il le télécharge sur leur site, et vérifie que c’est bien le fichier qu’ils ont publié avant de s’en servir.</p>
          <p class="et-actions"><button class="as-bouton" type="button" data-faire="installer">Télécharger l’outil</button></p>`
        : p.connecte ? html`<p>L’outil de Proton est déjà connecté à votre compte.</p><p><button class="as-bouton" type="button" data-faire="ajouter">Sauvegarder sur Proton Drive</button></p>`
          : html`<p>Vos sauvegardes iront dans le dossier « Etabli » de votre Drive. Établi n’y supprime jamais rien.</p>${p.souci && html`<p class="sa-doux">${p.souci}</p>`}
            <p><button class="as-bouton" type="button" data-faire="connecter">Se connecter à Proton</button></p>`)
    const voir = async () => { p = await appeler('sauvegardes.proton.etat'); montrer() }
    const fini = async () => { d.close(); await relire(); message('Proton Drive est relié'); await passer(['proton']) }
    boutons(d, {
      fermer: () => d.close(),
      installer: tenter(async (b) => {
        b.disabled = true
        const arreter = sur('sauvegardes', async () => { const { enCours: x } = await appeler('sauvegardes.bref'); if (x?.part != null) b.textContent = `Téléchargement, ${Math.round(x.part * 100)} %` })
        try { b.textContent = 'Téléchargement…'; await appeler('sauvegardes.proton.installer') } finally { arreter(); await voir() }
      }),
      connecter: tenter(async () => { attente = true; montrer(); try { await appeler('sauvegardes.proton.connecter') } catch (e) { if (!d.open) return; throw e } finally { attente = false; if (d.open) await voir() } await fini() }),
      ouvrir: tenter(() => appeler('sauvegardes.proton.ouvrir')),
      annuler: tenter(() => appeler('sauvegardes.proton.annuler')),
      ajouter: tenter(async () => { await appeler('sauvegardes.proton.ajouter'); await fini() }),
    })
    d.addEventListener('close', () => { if (attente) appeler('sauvegardes.proton.annuler') })
    await voir()
  })

  // ---------- les boutons ----------
  const idDe = (b) => b.closest('[data-id]').dataset.id
  boutons(vue, {
    commencer: tenter(async () => { await appeler('sauvegardes.commencer'); await relire(); await passer(); feuille() }),
    reprendre: tenter(async () => {
      const d = fenetre('J’ai déjà des sauvegardes', html`<form autocomplete="off"><p>Tapez les 24 mots de votre feuille de secours, dans l’ordre. Les quatre premières lettres de chaque mot suffisent.</p>
        <label class="as-champ"><span class="as-champ__libelle">Les 24 mots</span><textarea class="as-champ__saisie" name="mots" rows="4" required autocomplete="off" spellcheck="false"></textarea><span class="as-champ__aide">Ceux des sauvegardes. La feuille du coffre, elle, ne sert que dans la fenêtre du coffre.</span></label><div class="et-actions"><button class="as-bouton" type="submit">Continuer</button></div></form>`)
      boutons(d, { fermer: () => d.close() })
      $('form', d).addEventListener('submit', tenter(async (e) => { e.preventDefault(); await appeler('sauvegardes.commencer', e.target.elements.mots.value); d.close(); await relire(); message('Ajoutez maintenant l’endroit où sont vos sauvegardes') }))
      $('textarea', d).focus()
    }),
    maintenant: tenter(() => passer()),
    suspendre: tenter(async () => {
      if (!etat.suspendues && !await confirmer({ titre: 'Suspendre les sauvegardes', texte: 'Plus rien ne sera sauvegardé tant que vous ne les reprendrez pas. Celles d’avant restent.', oui: 'Suspendre' })) return
      await appeler('sauvegardes.suspendre', !etat.suspendues)
      await relire()
    }),
    verifier: tenter((b) => passer([idDe(b)], true)),
    recommencer: tenter(async (b) => {
      const e = etat.endroits.find((x) => x.id === idDe(b))
      if (!await confirmer({ titre: 'Recommencer ici', texte: `Une sauvegarde neuve commence à cet endroit. ${e.genre === 'proton' ? 'L’ancienne reste sur votre Drive.' : 'S’il reste quelque chose de l’ancienne, elle est mise de côté, pas effacée.'}`, oui: 'Recommencer' })) return
      await appeler('sauvegardes.recommencer', e.id)
      await relire()
      await passer([e.id])
    }),
    vide: tenter(async () => {
      if (!await confirmer({ titre: 'Le dossier est vide, et c’est voulu', texte: 'Une version vide va s’ajouter aux autres. Celles d’avant restent.', oui: 'Sauvegarder quand même' })) return
      await appeler('sauvegardes.admettreVide')
      await passer()
    }),
    retirer: tenter(async (b) => {
      const e = etat.endroits.find((x) => x.id === idDe(b))
      if (!await confirmer({ titre: `Retirer « ${e.nom} »`, texte: 'Établi n’y sauvegardera plus rien. Les sauvegardes qui y sont restent, et ne sont pas effacées.', oui: 'Retirer' })) return
      await appeler('sauvegardes.retirer', e.id)
      await relire()
    }),
    disque: tenter(async () => {
      const r = await appeler('sauvegardes.disque')
      if (!r) return
      await relire()
      if (r.memeDisque) message('Cet endroit est sur le même disque que vos documents : s’il tombe en panne, vous perdez les deux.')
      await passer([r.id])
    }),
    copier: tenter(async (b) => { await appeler('app.copier', b.dataset.texte); message('Copié') }),
    serveur, proton, feuille,
  })
  rendre()
  return { actualiser: async (quoi) => { if (quoi === 'sauvegardes') await relire() } }
}

/** Une grande fenêtre, avec sa barre. */
function fenetre(titre, corps) {
  const d = document.createElement('dialog')
  d.className = 'as-fenetre'
  d.setAttribute('aria-labelledby', 'sa-titre')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">sauvegardes</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><h2 id="sa-titre" class="as-titre as-titre--section-ecran">${titre}</h2>${corps}</div>`)
  d.addEventListener('click', (e) => { if (e.target === d) d.close() })
  d.addEventListener('close', () => d.remove())
  document.body.append(d)
  d.showModal()
  return d
}

// ---------- retrouver ----------
async function retrouver(vue, id) {
  const etat = await appeler('sauvegardes.etat'), lieu = etat.endroits.find((e) => e.id === id)
  if (!lieu) { location.hash = 'sauvegardes'; return {} }
  poser(vue, html`<div class="et-tete"><div><p class="as-surtitre as-surtitre--ecran"><a class="et-lien" href="#sauvegardes">Sauvegardes</a> · ${lieu.nom}</p><h1 class="as-titre as-titre--ecran">Retrouver</h1><p>Rien n’est remplacé : ce qui revient va dans un nouveau dossier de Téléchargements.</p></div></div>
    <div id="sa-zone"><p class="sa-doux" role="status">${lieu.genre === 'proton' ? 'Téléchargement de la sauvegarde depuis Proton Drive. Cela peut prendre quelques minutes…' : 'Lecture de la sauvegarde…'}</p></div>`)
  const zone = $('#sa-zone', vue)
  let versions = [], souci = null, copies = [], copie = null, fichiers = [], version = null, choisis = new Set(), parti = false, tour = 0 // `tour` : une réponse qui arrive après qu'on a choisi autre chose ne s'affiche pas
  const jour = (d) => new Date(d).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  const simple = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

  const liste = () => {
    const q = simple($('#sa-q', zone).value).split(/\s+/).filter(Boolean), l = fichiers.filter((f) => q.every((m) => simple(f.coffre ? 'coffre' : f.chemin).includes(m)))
    poser($('.sa-fichiers', zone), l.length ? html`${l.slice(0, 300).map((f) => html`<label><input type="checkbox" value="${f.chemin}" ${choisis.has(f.chemin) ? 'checked' : ''}><b>${f.coffre ? 'Le coffre, en entier' : f.chemin}</b><small>${taille(f.taille)}</small><small>${quand(f.date, { heure: false })}</small></label>`)}${l.length > 300 && html`<p class="et-vide">${l.length - 300} de plus : précisez la recherche.</p>`}` : html`<p class="et-vide">Rien ne correspond dans cette version.</p>`)
  }
  const compter = () => { const b = $('[data-faire=ressortir]', zone); b.disabled = !choisis.size; b.textContent = choisis.size ? `Ressortir ${pluriel(choisis.size, 'fichier')}` : 'Ressortir les fichiers cochés' }
  const lire = async () => {
    const moi = ++tour
    version = $('#sa-version', zone).value
    choisis = new Set()
    poser($('.sa-fichiers', zone), html`<p class="et-vide">Lecture…</p>`)
    let lus
    try { lus = await appeler('sauvegardes.fichiers', id, version) } catch (e) { if (moi === tour) throw e; return }
    if (moi !== tour) return
    fichiers = lus
    liste()
    compter()
  }

  // Plusieurs copies sur Proton, une par ordinateur ou par recommencement : le choix se montre même quand l'une ne s'ouvre pas.
  const choix = () => copies.length > 1 && html`<label class="as-champ" style="margin-bottom:var(--px-5)"><span class="as-champ__libelle">Sauvegarde <small>${copies.length} sur ce Drive</small></span><select class="as-champ__saisie" id="sa-copie">${!copie && html`<option value="">Choisir</option>`}${copies.map((c) => html`<option value="${c.nom}" ${c.nom === copie ? 'selected' : ''}>${jour(c.date)}${c.versions ? `, ${pluriel(c.versions, 'version')}` : ', envoi jamais fini'}</option>`)}</select></label>`
  const brancher = () => $('#sa-copie', zone)?.addEventListener('change', (e) => { copie = e.target.value; poser(zone, html`<p class="sa-doux" role="status">Téléchargement de cette sauvegarde…</p>`); preparer() })
  const preparer = tenter(async () => {
    const moi = ++tour
    try {
      if (lieu.genre === 'proton') copies = await appeler('sauvegardes.copies')
      const r = await appeler('sauvegardes.versions', id, copie)
      if (moi !== tour) return;
      ({ versions, souci, copie } = r)
    } catch (e) {
      if (moi !== tour) return
      poser(zone, html`${choix()}<div class="et-note et-note--appui"><p>${e.message}</p></div>`)
      return brancher()
    }
    if (!versions.length) { poser(zone, html`${choix()}<p class="et-vide">Il n’y a pas encore de sauvegarde ici.</p>`); return brancher() }
    // Deux ordinateurs peuvent sauvegarder au même endroit avec la même clé : on dit alors de qui vient chaque version.
    const plusieurs = new Set(versions.map((v) => v.machine)).size > 1
    poser(zone, html`${souci && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p>${souci}</p></div>`}
      ${choix()}
      ${etat.vide && html`<div class="et-note et-note--appui" style="margin-bottom:var(--px-6)"><p><b>Établi est vide sur cet ordinateur.</b> Tout peut reprendre sa place, comme au moment de la version choisie.</p><p style="margin-top:var(--px-3)"><button class="as-bouton" type="button" data-faire="remettre">Tout remettre en place</button></p></div>`}
      <div class="et-grille"><label class="as-champ et-3"><span class="as-champ__libelle">Version <small>${pluriel(versions.length, 'version')}</small></span><select class="as-champ__saisie" id="sa-version">${versions.map((v) => html`<option value="${v.id}">${jour(v.date)}${plusieurs && `, ${v.machine}`}</option>`)}</select></label>
        <label class="as-champ et-3"><span class="as-champ__libelle">Chercher un fichier</span><input class="as-champ__saisie" id="sa-q" type="search" placeholder="Un nom, un dossier…"></label></div>
      <div class="sa-fichiers"></div>
      <div class="et-actions"><button class="as-bouton" type="button" data-faire="ressortir" disabled>Ressortir les fichiers cochés</button><button class="et-lien" type="button" data-faire="tout">Ressortir toute cette version</button><span class="sa-doux" role="status" id="sa-dit"></span></div>`)
    $('#sa-version', zone).addEventListener('change', tenter(lire))
    brancher()
    $('#sa-q', zone).addEventListener('input', attendre(liste, 120))
    $('.sa-fichiers', zone).addEventListener('change', (e) => { choisis[e.target.checked ? 'add' : 'delete'](e.target.value); compter() })
    await lire()
  })
  const sortir = async (chemins) => {
    const dit = $('#sa-dit', zone)
    dit.textContent = 'Restauration…'
    for (const b of $$('.et-actions button', zone)) b.disabled = true
    try { const r = await appeler('sauvegardes.ressortir', id, version, chemins); message(`C’est dans « ${r.nom} »`, ['Montrer', () => appeler('sauvegardes.montrer', r.chemin)]) } finally { dit.textContent = ''; for (const b of $$('.et-actions button', zone)) b.disabled = false; compter() }
  }
  boutons(zone, {
    ressortir: tenter(() => sortir([...choisis])),
    tout: tenter(() => sortir(null)),
    remettre: tenter(async (b) => { b.disabled = true; b.textContent = 'Restauration…'; try { await appeler('sauvegardes.remettre', id, version) } finally { b.disabled = false; b.textContent = 'Tout remettre en place' } if (!parti) location.hash = 'accueil'; message('Tout est revenu. Les sauvegardes reprennent.') }),
  })
  preparer()
  return { quitter: () => { parti = true; appeler('sauvegardes.fini') } }
}
