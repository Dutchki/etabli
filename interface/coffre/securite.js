// Le panneau « Sécurité » : le verrouillage, la phrase, la feuille de secours, la clé, la vérification, le journal.

import { lisible } from '../commun/chemins.js'
import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { $, boutons, fin, html, pluriel, poser } from '../commun/html.js'
import { rubriqueCles } from './cles.js'
import { creerSignature } from './exemplaires.js'
import { SORTES, demander, gardien, le, longuement, poids } from './liens.js'
import { GARDER, nouvellePhrase } from './phrase.js'
import { feuilleDeSecours, marquerFaite } from './secours.js'

const DELAIS = [2, 5, 10, 15, 30, 60]
const secret = (titre, libelle, oui, aide = '') => saisir({ titre, libelle, oui, aide, secret: true })

/** Une opération longue, qu'on ne quitte pas des yeux : pendant ce temps, rien d'autre ne se range ni ne se modifie. `action` reçoit de quoi dire où elle en est. */
async function avancement(titre, dit, action) {
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-question'
  d.setAttribute('aria-labelledby', 'co-avance')
  d.setAttribute('closedby', 'none')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p></div><div class="as-fenetre__corps"><h2 id="co-avance" class="as-titre as-titre--section-ecran">${titre}</h2><p role="status">Un instant…</p><p class="co-etat">${dit}</p>
    <div class="et-question__choix"><button class="as-bouton as-bouton--ouvert" type="button" data-arreter>Arrêter</button></div></div>`)
  document.body.append(d)
  d.addEventListener('cancel', (e) => e.preventDefault())
  $('[data-arreter]', d).addEventListener('click', (e) => { e.target.disabled = true; gardien('arreter') })
  d.showModal()
  try { return await action((t) => { $('[role=status]', d).textContent = t }) } finally { d.close(); d.remove() }
}

export async function securite({ infos, etat, rafraichir }) {
  const [journal, ordi, signature] = await Promise.all([gardien('journal'), demander('ordinateur'), gardien('signature')])
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-fenetre-large co-securite'
  d.setAttribute('aria-labelledby', 'co-securite')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><h2 id="co-securite" class="as-titre as-titre--section-ecran">Sécurité</h2>
      <section><h3>Feuille de secours</h3><p>${etat.feuille ? fin(`Faite ${le(etat.feuille)}`) : 'Pas encore faite.'} Elle rouvre le coffre si vous oubliez votre phrase.</p>
        <div class="et-actions"><button class="et-lien" type="button" data-faire="feuille">Imprimer la feuille</button><button class="et-lien" type="button" data-faire="moities">L’imprimer en deux moitiés</button></div>
        <p class="co-etat">Deux moitiés, à deux endroits : celui qui en trouve une n’en fait rien. Mais il vous faut les deux.</p></section>
      <section id="co-cles"></section>
      <section><h3>Verrouillage</h3><label class="as-champ"><span class="as-champ__libelle">Sans activité pendant</span><select class="as-champ__saisie" id="co-delai">${DELAIS.map((m) => html`<option value="${m}" ${m === infos.delai ? 'selected' : ''}>${m} minutes</option>`)}</select></label>
        <p class="co-etat">Et tout de suite quand l’écran se verrouille, quand l’ordinateur se met en veille, ou quand cette fenêtre se ferme.</p></section>
      <section><h3>Phrase et clé</h3><div class="et-actions"><button class="et-lien" type="button" data-faire="phrase">Changer la phrase</button><button class="et-lien" type="button" data-faire="cle">Changer la clé</button></div>
        <p class="co-etat">Changer la clé rechiffre tout : l’ancienne feuille de secours n’ouvre plus rien, ni un vieux fichier de clé copié ailleurs, ni une clé USB ou de sécurité. À faire si la feuille est perdue, ou si quelqu’un a pu voir votre phrase.</p></section>
      <section><h3>Votre signature</h3><p>${signature ? html`<b>${signature.nom}</b>, créée ${fin(le(signature.cree))} Son empreinte, à donner à qui veut s’assurer qu’elle est la vôtre : <span class="co-empreinte">${signature.empreinte}</span>` : 'Pas encore créée. Elle prouve qu’un exemplaire n’a pas changé depuis que vous l’avez donné.'}</p>
        <div class="et-actions">${signature ? html`<button class="et-lien" type="button" data-faire="certificat">Enregistrer le certificat</button><button class="et-lien et-lien--doux" type="button" data-faire="signature">En faire une autre</button>` : html`<button class="et-lien" type="button" data-faire="signature">La créer</button>`}</div>
        <p class="co-etat">Seule une signature « qualifiée » vaut d’office celle de votre main. Elle passe par un prestataire agréé, qui vérifie qui vous êtes : celle-ci ne la remplace pas.</p></section>
      <section><h3>Un coffre d’avant</h3><p>Un document effacé trop vite est encore dans vos sauvegardes : ressortez-y « Le coffre, en entier », puis choisissez ce dossier ici.</p>
        <div class="et-actions"><button class="et-lien" type="button" data-faire="ancien">Choisir le dossier</button></div></section>
      <section><h3>Vérification</h3><p id="co-verifie">${etat.verifie ? fin(`${etat.verifie.abimes ? `${pluriel(etat.verifie.abimes, 'document abîmé', 'documents abîmés')} ` : 'Tout se relisait '}${le(etat.verifie.date)}`) : 'Relire chaque document, pour s’assurer qu’aucun n’est abîmé.'}</p><div class="et-actions"><button class="et-lien" type="button" data-faire="verifier">Vérifier maintenant</button></div></section>
      <section><h3>Cet ordinateur</h3><p>${ordi.disque === true ? 'Son disque est chiffré. ' : ordi.disque === false ? html`<b>Son disque n’est pas chiffré.</b> Le coffre l’est, mais l’original d’un document supprimé peut encore être retrouvé sur le disque. ` : 'Établi n’a pas pu savoir si son disque est chiffré. '}${ordi.echange === false && 'Sa mémoire d’échange (swap) non plus : elle peut garder des traces de ce qui a été affiché.'}</p>
        <p class="co-etat">Un programme malveillant lancé sous votre compte peut lire l’écran et le clavier pendant que le coffre est ouvert. Aucun coffre logiciel ne protège de cela.</p></section>
      <section><h3>Journal</h3><ul class="et-liste co-journal">${journal.slice(0, 100).map((x) => html`<li class="et-ligne"><div><b>${x.quoi}</b>${x.nom && html`<br><small>${x.nom}</small>`}</div><span class="et-ligne__date">${le(x.date, { heure: true })}</span></li>`)}</ul></section></div>`)
  document.body.append(d)
  await rubriqueCles($('#co-cles', d), { rafraichir })

  const imprimer = async (deux) => {
    const phrase = await secret('Feuille de secours', 'Votre phrase', 'Continuer', 'Elle est redemandée : un coffre laissé ouvert ne donne pas sa clé.')
    if (!phrase) return
    message('Un instant…')
    const moities = await gardien('secours', phrase, deux)
    if (!await feuilleDeSecours(moities)) return message('Rien n’a été imprimé')
    if (await confirmer({ titre: 'La feuille est-elle bien sortie ?', texte: 'Vérifiez que les 24 mots se lisent tous.', oui: 'Oui, je la range', non: 'Non' })) { await marquerFaite(); await rafraichir(); d.close() }
  }
  boutons(d, {
    fermer: () => d.close(),
    feuille: tenter(() => imprimer(false)),
    moities: tenter(() => imprimer(true)),
    phrase: tenter(async () => {
      // Oubliée, mais une clé est branchée : son code en tient lieu.
      const { cles } = await gardien('clesBranchees'), laquelle = (c) => (c.genre === 'usb' ? `la clé USB « ${c.nom} »` : 'la clé de sécurité')
      const r = await saisir({ titre: 'Changer la phrase', libelle: 'Votre phrase d’aujourd’hui', oui: 'Continuer', secret: true, ...(cles.length ? { choix: cles.map((c, i) => ({ nom: `Je l’ai oubliée : prendre le code de ${laquelle(c)}`, valeur: String(i) })) } : {}) })
      if (!r) return
      const cle = r.choisi ? cles[+r.texte] : null, code = cle && await secret('Changer la phrase', `Le code de ${laquelle(cle)}`, 'Continuer'), ancienne = r.texte ?? r
      if (cle && !code) return
      const neuve = await nouvellePhrase({ titre: 'Changer la phrase', dit: 'Huit mots tirés au hasard. Écrivez-les sur un papier, le temps de les retenir.', oui: 'Changer la phrase' })
      if (!neuve) return
      message('Un instant…')
      await (code ? longuement(message, 'changerPhraseAvecCle', cle, code, neuve) : gardien('changerPhrase', ancienne, neuve))
      message('Votre phrase est changée. Les sauvegardes d’avant s’ouvrent encore avec l’ancienne, et vos clés ouvrent toujours le coffre.')
    }),
    cle: tenter(async () => {
      const phrase = await secret('Changer la clé', 'Votre phrase d’aujourd’hui', 'Continuer')
      if (!phrase) return
      const neuve = await nouvellePhrase({ titre: 'Changer la clé', dit: ['Tout va être rechiffré avec une autre clé, et cette phrase-ci. Écrivez-la sur un papier, le temps de la retenir.', 'Ne gardez celle d’aujourd’hui que si personne n’a pu la voir : elle ouvrirait encore le coffre.'], oui: 'Tout rechiffrer', garder: 'Garder ma phrase' })
      if (!neuve) return
      const avait = (await gardien('cles')).cles.length > 0
      try {
        await avancement('Changement de la clé', 'Chaque document est relu, rechiffré, puis relu encore. L’ancien coffre n’est remplacé qu’à la fin.', (dire) => longuement(dire, 'renouveler', phrase, neuve === GARDER ? null : neuve))
      } catch (e) { if (e.code !== 'arret') throw e; return message('Arrêté : rien n’a changé.') }
      await rafraichir()
      d.close()
      message(`La clé est changée. Faites une nouvelle feuille de secours, et détruisez l’ancienne.${avait ? ' Vos clés USB et de sécurité sont à ajouter de nouveau.' : ''}`)
    }),
    signature: tenter(async () => { if (await creerSignature(signature?.nom)) { d.close(); message('Votre signature est créée. Elle s’ajoute à un exemplaire quand vous le cochez.') } }),
    certificat: tenter(async () => { const ou = await demander('ou', `${signature.nom}.cer`); if (ou) { await gardien('certificat', ou); message('Le certificat est enregistré. Il ne contient pas votre clé.', ['Montrer', () => demander('montrer', ou.chemin)]) } }),
    ancien: tenter(async () => {
      const racine = await demander('choisirCoffre')
      if (!racine) return
      let phrase, l
      try { l = await gardien('manquants', racine) } catch (e) {
        if (e.code !== 'phrase') throw e
        phrase = await secret('Un coffre d’avant', 'La phrase de ce coffre-là', 'Ouvrir', 'Sa clé n’est plus celle d’aujourd’hui : il lui faut la phrase qu’il avait alors.')
        if (!phrase) return
        message('Un instant…')
        l = await gardien('manquants', racine, phrase)
      }
      if (!l.length) return message('Tout ce qu’il contient est déjà ici')
      const f = document.createElement('dialog')
      f.className = 'as-fenetre et-fenetre-large'
      f.setAttribute('aria-labelledby', 'co-ancien')
      poser(f, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre d’avant</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
        <form class="as-fenetre__corps"><h2 id="co-ancien" class="as-titre as-titre--section-ecran">${l.every((d) => !d.preuve) ? pluriel(l.length, 'document qui n’est plus ici', 'documents qui ne sont plus ici') : pluriel(l.length, 'document à reprendre', 'documents à reprendre')}</h2>
          <ul class="et-liste co-journal">${l.map((d) => html`<li class="et-ligne"><label class="as-case"><input type="checkbox" name="id" value="${d.id}" ${d.corbeille ? '' : 'checked'}><span><b>${d.nom}</b><br><small>${[d.preuve && 'il est ici, mais sans sa preuve de date', d.pour ? `exemplaire pour ${d.pour}` : SORTES[d.sorte]?.toLowerCase(), d.dossier && lisible(d.dossier), poids(d.taille), `ajouté ${le(d.ajoute)}`, d.corbeille && 'était dans la corbeille'].filter(Boolean).join(' · ')}</small></span></label></li>`)}</ul>
          <div class="et-actions"><button class="as-bouton" type="submit">Remettre ceux qui sont cochés</button></div></form>`)
      document.body.append(f)
      boutons(f, { fermer: () => f.close() })
      f.addEventListener('close', () => f.remove())
      $('form', f).addEventListener('submit', tenter(async (e) => {
        e.preventDefault()
        const ids = new FormData(e.target).getAll('id')
        if (!ids.length) return
        message('Un instant…')
        const n = await gardien('reprendreDe', racine, ids, phrase)
        f.close()
        d.close()
        await rafraichir()
        message(`${pluriel(n, 'document remis', 'documents remis')} dans le coffre`)
      }))
      f.showModal()
    }),
    verifier: tenter(async () => {
      const dit = $('#co-verifie', d), r = await longuement((t) => { dit.textContent = t }, 'verifier')
      dit.textContent = r.abimes.length ? `Abîmés : ${r.abimes.map((x) => x.nom).join(', ')}. Ressortez « Le coffre, en entier » d’une sauvegarde, puis reprenez-les par « Un coffre d’avant ».` : `${pluriel(r.documents, 'document')} : tout se relit.`
      await rafraichir()
    }),
  })
  $('#co-delai', d).addEventListener('change', tenter(async (e) => { infos.delai = await demander('delai', +e.target.value); await rafraichir() }))
  d.addEventListener('click', (e) => { if (e.target === d) d.close() })
  d.addEventListener('close', () => d.remove())
  d.showModal()
}
