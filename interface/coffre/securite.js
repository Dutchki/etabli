// Le panneau « Sécurité » : le verrouillage, la phrase, la feuille de secours, la clé, la vérification, le journal.

import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { $, boutons, html, pluriel, poser } from '../commun/html.js'
import { demander, gardien, le, longuement, poids } from './liens.js'
import { feuilleDeSecours, marquerFaite } from './secours.js'

const DELAIS = [2, 5, 10, 15, 30, 60]
const secret = (titre, libelle, oui, aide = '') => saisir({ titre, libelle, oui, aide, secret: true })

export async function securite({ infos, etat, rafraichir }) {
  const [journal, ordi] = await Promise.all([gardien('journal'), demander('ordinateur')])
  const d = document.createElement('dialog')
  d.className = 'as-fenetre et-fenetre-large co-securite'
  d.setAttribute('aria-labelledby', 'co-securite')
  poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-faire="fermer">Fermer (Échap)</button></div>
    <div class="as-fenetre__corps"><h2 id="co-securite" class="as-titre as-titre--section-ecran">Sécurité</h2>
      <section><h3>Feuille de secours</h3><p>${etat.feuille ? `Faite ${le(etat.feuille)}.` : 'Pas encore faite.'} Elle rouvre le coffre si vous oubliez votre phrase.</p>
        <div class="et-actions"><button class="et-lien" type="button" data-faire="feuille">Imprimer la feuille</button><button class="et-lien" type="button" data-faire="moities">L’imprimer en deux moitiés</button></div>
        <p class="co-etat">Deux moitiés, à deux endroits : celui qui en trouve une n’en fait rien. Mais il vous faut les deux.</p></section>
      <section><h3>Verrouillage</h3><label class="as-champ"><span class="as-champ__libelle">Sans activité pendant</span><select class="as-champ__saisie" id="co-delai">${DELAIS.map((m) => html`<option value="${m}" ${m === infos.delai ? 'selected' : ''}>${m} minutes</option>`)}</select></label>
        <p class="co-etat">Et tout de suite quand l’écran se verrouille, quand l’ordinateur se met en veille, ou quand cette fenêtre se ferme.</p></section>
      <section><h3>Phrase et clé</h3><div class="et-actions"><button class="et-lien" type="button" data-faire="phrase">Changer la phrase</button><button class="et-lien" type="button" data-faire="cle">Changer la clé</button></div>
        <p class="co-etat">Changer la clé rechiffre tout, et l’ancienne feuille de secours n’ouvre plus rien. À faire si la feuille est perdue, ou si quelqu’un a pu voir votre phrase.</p></section>
      <section><h3>Un coffre d’avant</h3><p>Un document effacé trop vite est encore dans vos sauvegardes : ressortez-y « Le coffre, en entier », puis choisissez ce dossier ici.</p>
        <div class="et-actions"><button class="et-lien" type="button" data-faire="ancien">Choisir le dossier</button></div></section>
      <section><h3>Vérification</h3><p id="co-verifie">${etat.verifie ? `${etat.verifie.abimes ? `${pluriel(etat.verifie.abimes, 'document abîmé', 'documents abîmés')} ` : 'Tout se relisait '}${le(etat.verifie.date)}.` : 'Relire chaque document, pour s’assurer qu’aucun n’est abîmé.'}</p><div class="et-actions"><button class="et-lien" type="button" data-faire="verifier">Vérifier maintenant</button></div></section>
      <section><h3>Cet ordinateur</h3><p>${ordi.disque === true ? 'Son disque est chiffré. ' : ordi.disque === false ? html`<b>Son disque n’est pas chiffré.</b> Le coffre l’est, mais l’original d’un document supprimé peut encore être retrouvé sur le disque. ` : 'Établi n’a pas pu savoir si son disque est chiffré. '}${ordi.echange === false && 'Sa mémoire d’échange (swap) non plus : elle peut garder des traces de ce qui a été affiché.'}</p>
        <p class="co-etat">Un programme malveillant lancé sous votre compte peut lire l’écran et le clavier pendant que le coffre est ouvert. Aucun coffre logiciel ne protège de cela.</p></section>
      <section><h3>Journal</h3><ul class="et-liste co-journal">${journal.slice(0, 100).map((x) => html`<li class="et-ligne"><div><b>${x.quoi}</b>${x.nom && html`<br><small>${x.nom}</small>`}</div><span class="et-ligne__date">${le(x.date, { heure: true })}</span></li>`)}</ul></section></div>`)
  document.body.append(d)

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
      const ancienne = await secret('Changer la phrase', 'Votre phrase d’aujourd’hui', 'Continuer')
      if (!ancienne) return
      const neuve = await saisir({ titre: 'Changer la phrase', libelle: 'La nouvelle', valeur: await gardien('proposer'), aide: 'Celle-ci vient d’être tirée au hasard. Écrivez-la sur un papier avant de continuer.', oui: 'Continuer' })
      if (!neuve) return
      const encore = await secret('Changer la phrase', 'Retapez la nouvelle', 'Changer')
      if (!encore) return
      if (!await gardien('memePhrase', neuve, encore)) throw new Error('Les deux phrases ne sont pas les mêmes : rien n’a changé.')
      message('Un instant…')
      await gardien('changerPhrase', ancienne, neuve)
      message('Votre phrase est changée. Les sauvegardes d’avant s’ouvrent encore avec l’ancienne.')
    }),
    cle: tenter(async () => {
      const phrase = await secret('Changer la clé', 'Votre phrase', 'Tout rechiffrer', 'Chaque document est relu, rechiffré, puis relu encore. L’ancien coffre n’est remplacé qu’à la fin.')
      if (!phrase) return
      await longuement((t) => message(t), 'renouveler', phrase)
      await rafraichir()
      d.close()
      message('La clé est changée. Faites une nouvelle feuille de secours, et détruisez l’ancienne.')
    }),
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
        <form class="as-fenetre__corps"><h2 id="co-ancien" class="as-titre as-titre--section-ecran">${pluriel(l.length, 'document qui n’est plus ici', 'documents qui ne sont plus ici')}</h2>
          <ul class="et-liste co-journal">${l.map((d) => html`<li class="et-ligne"><label class="as-case"><input type="checkbox" name="id" value="${d.id}" ${d.corbeille ? '' : 'checked'}><span><b>${d.nom}</b><br><small>${[d.dossier, poids(d.taille), `ajouté ${le(d.ajoute)}`, d.corbeille && 'était dans la corbeille'].filter(Boolean).join(' · ')}</small></span></label></li>`)}</ul>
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
      dit.textContent = r.abimes.length ? `Abîmés : ${r.abimes.map((x) => x.nom).join(', ')}. Reprenez-les dans une sauvegarde.` : `${pluriel(r.documents, 'document')} : tout se relit.`
      await rafraichir()
    }),
  })
  $('#co-delai', d).addEventListener('change', tenter(async (e) => { infos.delai = await demander('delai', +e.target.value); await rafraichir() }))
  d.addEventListener('click', (e) => { if (e.target === d) d.close() })
  d.addEventListener('close', () => d.remove())
  d.showModal()
}
