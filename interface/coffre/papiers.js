// Les papiers du coffre : les chercher, les ranger, en ajouter, en sortir. Les mêmes quatre dispositions que dans Documents. Ce qui
// est replié et où l'on est s'oublient au verrouillage : un nom de dossier ne s'écrit pas sur le disque.

import { cheminPropre, dedans, lisible, suivre } from '../commun/chemins.js'
import { confirmer, message, saisir, tenter } from '../commun/dialogue.js'
import { choisirDossier, connu, glisser, nomsDe } from '../commun/dossiers.js'
import { Explorateur, boutonsDossier, choixVue, menuDossier } from '../commun/explorateur.js'
import { gestesDossiers } from '../commun/gestes-dossiers.js'
import { $, attendre, boutons, html, pluriel, poser } from '../commun/html.js'
import { enBoutons, volet } from '../commun/menu.js'
import { imprimerPapier, proposerCorbeille, sortirOriginal } from './dehors.js'
import { ouvrirDocument } from './document.js'
import { arreterRecherche, chercherChiffres, faireExemplaire, ouvrirExemplaire, registre, retrouver } from './exemplaires.js'
import { GENRES, titreDuGenre } from './genres.js'
import { lireLesTextes } from './lecture.js'
import { SORTES, demander, gardien, le, poids, pourPdf } from './liens.js'
import { vignettes as nouvellesVignettes } from './vignettes.js'


// Ce qu'on regarde : « dossiers », « tout », « exemplaires », « corbeille », ou un genre de papier. Gardé d'un onglet à l'autre.
let demande = '', choix = 'dossiers', ici = '', vignettes = null, docs = []
const replies = new Set(), genreChoisi = () => (GENRES.some((g) => g.id === choix) ? choix : '')

/**
 * @param {HTMLElement} racine
 * @param {{ etat: () => object, vue: string, surVue: (vue: string) => void, rafraichir: () => Promise<void>, ouvrirAtelier: (depart: object) => Promise<void> }} ctx
 *   `rafraichir` : relit l'état du coffre, puis cet écran
 */
export async function monter(racine, ctx) {
  let travaux = { enCours: [], de: {} }, crees = []
  poser(racine, html`<h1 class="as-masque">Documents du coffre</h1>
    <div class="co-outils"><label class="as-masque" for="cq">Chercher dans le coffre</label><input class="as-champ__saisie" id="cq" type="search" autocomplete="off" placeholder="Un nom, un mot du document…" value="${demande}"><span id="vues" class="ex-vues"></span></div>
    <div class="et-choix co-choisir" id="choix" role="group" aria-label="Montrer"></div>
    <div id="encours"></div><div id="liste"></div>`)
  const liste = $('#liste', racine)
  vignettes ??= nouvellesVignettes((id) => docs.find((d) => d.id === id))
  const ex = new Explorateur(liste, {
    titre: 'Coffre', attributs: (d) => html`data-id="${d.id}"`, ouvre: () => 'ouvrir', sous, menu: (d) => volet(actionsDe(d)), fiche: (d) => enBoutons(actionsDe(d)), ligne, vignettes, rien, menuDossier,
    actions: (c) => html`<button class="et-lien" type="button" data-faire="ajouter-ici" data-chemin="${c}">Ajouter</button>${boutonsDossier(c)}`,
    surEtat: () => { ici = ex.ici; if (ex.vue !== ctx.vue) ctx.surVue(ex.vue) },
  }, { vue: ctx.vue, ici, fermes: replies })
  const un = (id) => docs.find((d) => d.id === id), idDe = (b) => b.closest('[data-id]').dataset.id

  // ---------- à l'écran ----------
  async function rafraichir() {
    const corbeille = choix === 'corbeille', [tous, vus, t] = await Promise.all([gardien('lister', {}), gardien('lister', { demande, corbeille }), gardien('travaux')]), etat = ctx.etat()
    docs = tous.map((d) => ({ ...d, cle: d.id }))
    travaux = t
    crees = etat.dossiers
    const noms = nomsDe(docs, crees), combien = (g) => tous.filter((d) => d.genre === g).length
    const vues = [['dossiers', 'Dossiers', noms.length], ['tout', 'Tout', tous.length], ...GENRES.map((g) => [g.id, g.titre, combien(g.id)]).filter(([, , n]) => n), ...(combien('') && combien('') < tous.length ? [['autres', 'Autres', combien('')]] : []), ['exemplaires', 'Exemplaires', etat.exemplaires], ...(etat.corbeille ? [['corbeille', 'Corbeille', etat.corbeille]] : [])]
    if (!vues.some(([id]) => id === choix)) { choix = 'dossiers'; return rafraichir() } // le dernier de son genre vient de partir
    poser($('#choix', racine), html`${vues.map(([id, nom, n]) => html`<button type="button" data-faire="montrer" data-id="${id}" aria-pressed="${String(choix === id)}">${nom}<small>${n}</small></button>`)}`)
    const special = choix === 'exemplaires' || corbeille
    poser($('#vues', racine), special ? '' : choixVue(ex.vue))
    poser($('#encours', racine), !special && !demande.trim() && travaux.enCours.length ? html`<section class="co-encours"><h2 class="et-rubrique">PDF commencés <small>${travaux.enCours.length}</small></h2><ul class="et-liste">${travaux.enCours.map((x) => html`<li class="et-ligne" data-travail="${x.id}"><button class="et-ligne__texte" type="button" data-faire="continuer"><b>${x.nom}</b><span>Dans l’atelier PDF, pas encore enregistré</span></button><div class="et-ligne__actions"><span class="et-ligne__date">${le(x.modifie)}</span><button class="et-lien et-lien--doux" type="button" data-faire="jeter-travail">Jeter</button></div></li>`)}</ul></section>` : '')
    if (choix === 'exemplaires') return registre(liste, demande)
    if (corbeille) return poser(liste, vus.length ? html`<ul class="et-liste">${vus.map((d) => ligneJetee(d))}</ul><p class="et-actions" style="margin-top:var(--px-4)"><button class="et-lien" type="button" data-faire="vider">Vider la corbeille</button><span class="co-etat">Ce qu’elle contient y reste trente jours.</span></p>` : html`<p class="et-vide">Rien ne correspond.</p>`)
    const gardes = new Set(vus.filter((d) => ['dossiers', 'tout'].includes(choix) || d.genre === (choix === 'autres' ? '' : choix)).map((d) => d.id))
    ex.montrer({ liste: docs.filter((d) => gardes.has(d.id)), crees, plat: choix !== 'dossiers', recherche: !!demande.trim() })
  }
  function rien() {
    return docs.length || demande.trim() ? html`<p class="et-vide">Rien ne correspond.</p>`
      : html`<div class="co-vide"><h2 class="et-rubrique" style="justify-content:center">Déposez ici vos papiers</h2><p>PDF, photos, scans, textes : tout type de fichier. L’original reste où il est, jusqu’à ce que vous décidiez.</p></div>`
  }
  const echeance = (d) => { const n = d.expire ? Math.round((Date.parse(d.expire) - Date.now()) / 864e5) : null; return n !== null && n < 90 && html`<span class="co-proche">${n < 0 ? 'expiré' : n === 0 ? 'expire aujourd’hui' : `expire dans ${n} j`}</span>` }
  function sous(d) { return html`${d.genre && html`<span class="et-genre">${titreDuGenre(d.genre)}</span> · `}${echeance(d) || le(d.modifie)}${d.manque && html` · <span class="co-proche">fichier manquant</span>`}` }
  function ligne(d, dansLui) {
    const genre = !genreChoisi() && titreDuGenre(d.genre), dossier = !dansLui && d.dossier && d.dossier !== genre && lisible(d.dossier)
    return html`<li class="et-ligne" data-id="${d.id}" ${dansLui && html`draggable="true" data-glisse="${d.id}"`}><button class="et-ligne__texte" type="button" data-faire="ouvrir"><b>${d.nom}</b><span>${genre && html`<span class="et-genre" style="display:inline">${genre}</span> · `}${poids(d.taille)}${dossier && ` · dans ${dossier}`}${d.note && ` · ${d.note.split('\n')[0].slice(0, 80)}`}${d.manque && html` · <span class="co-proche">fichier manquant</span>`}</span></button>
      <div class="et-ligne__actions"><span class="et-ligne__date">${echeance(d) || le(d.modifie)}</span>${volet(actionsDe(d))}</div></li>`
  }
  const ligneJetee = (d) => html`<li class="et-ligne" data-id="${d.id}"><button class="et-ligne__texte" type="button" data-faire="reprendre"><b>${d.exemplaire ? d.exemplaire.pour : d.titre}</b><span>${SORTES[d.sorte] && html`<span class="et-genre" style="display:inline">${SORTES[d.sorte]}</span> · `}${poids(d.taille)}${d.dossier && ` · dans ${lisible(d.dossier)}`}</span></button>
    <div class="et-ligne__actions"><span class="et-ligne__date">${le(d.supprime)}</span><button class="et-lien" type="button" data-faire="reprendre">Remettre</button><button class="et-lien et-lien--doux" type="button" data-faire="effacer">Effacer</button></div></li>`

  /** Ce qu'on peut faire d'un papier. Rien n'en sort sans « Sortir une copie » ou « Imprimer ». */
  function actionsDe(d) {
    const pdf = pourPdf(d) && !d.manque
    return [
      ['ouvrir', 'Ouvrir'],
      pdf && ['atelier', travaux.de[d.id] ? 'Reprendre dans l’atelier PDF' : 'Modifier dans l’atelier PDF', 'Écrire dessus, signer, réunir. Rien ne quitte le coffre'],
      pdf && ['imprimer', 'Imprimer'],
      pdf && ['exemplaire', 'En faire un exemplaire pour quelqu’un'],
      null,
      ['ranger', 'Ranger dans un dossier'],
      !d.manque && ['sortir', 'Sortir une copie', 'En clair, là où vous le dites'],
      null,
      ['jeter', 'Mettre à la corbeille du coffre'],
    ]
  }

  // ---------- ranger ----------
  const noms = () => nomsDe(docs, crees)
  /** Range d'un coup, le dit, et permet d'y revenir. Un dossier où l'on range existe ensuite même vide. */
  async function ranger({ documents = [], dossiers = crees, dit }) {
    const avant = await gardien('ranger', { documents, dossiers: [...new Set(dossiers)].filter(Boolean) })
    await ctx.rafraichir()
    message(dit, ['Annuler', tenter(async () => { await gardien('ranger', avant); await ctx.rafraichir() })])
  }
  const mettre = (d, la) => ranger({ documents: [{ id: d.id, dossier: la }], dossiers: [...crees, la], dit: la ? `Rangé dans « ${lisible(la)} »` : 'Sorti de son dossier' })
  const porter = (avant, apres, dit) => ranger({ documents: docs.filter((d) => d.dossier && dedans(d.dossier, avant)).map((d) => ({ id: d.id, dossier: suivre(d.dossier, avant, apres) })), dossiers: [...crees.map((c) => (dedans(c, avant) ? suivre(c, avant, apres) : c)), apres], dit })
  const { deposer: poserSur, actions: desDossiers } = gestesDossiers({ ex, tous: () => docs, noms, porter, defaire: porter, creer: (chemin, dit) => ranger({ dossiers: [...crees, chemin], dit }), mettre })
  glisser(liste, poserSur)

  // ---------- ajouter ----------
  /** Ajoute des fichiers, puis propose de ne pas laisser les originaux en clair. `la` : le dossier où ils vont ; null : celui dont chacun vient. */
  const ajouter = tenter(async (l, la = null) => {
    if (!l.length) return
    const faits = [], rates = []
    for (const [i, { chemin: c, dossier = '' }] of l.entries()) {
      message(l.length > 1 ? `Chiffrement ${i + 1} sur ${l.length}…` : 'Chiffrement…')
      try { faits.push({ chemin: c, ...await gardien('ajouter', c, { dossier: la ? cheminPropre(`${la}/${dossier}`) : dossier, genre: genreChoisi() }) }) } catch (e) { rates.push(`${c.split('/').at(-1)} : ${e.message}`) }
    }
    if (choix === 'corbeille' || choix === 'autres') choix = 'dossiers'
    await ctx.rafraichir()
    if (rates.length) message(rates.length > 1 ? `${rates[0]} (et ${rates.length - 1} de plus)` : rates[0])
    else {
      const combien = (x) => faits.filter((y) => y[x]).length, deja = combien('deja'), repares = combien('repare'), neufs = faits.length - deja - repares
      const quoi = [neufs && pluriel(neufs, 'document ajouté', 'documents ajoutés'), repares && pluriel(repares, 'fichier abîmé remplacé', 'fichiers abîmés remplacés'), deja && (deja === faits.length ? 'Déjà dans le coffre' : `${deja} déjà là`)].filter(Boolean).join(', ')
      proposerCorbeille(`${quoi}. ${faits.length > 1 ? 'Les originaux sont' : 'L’original est'} encore en clair sur le disque.`, faits.map((x) => x.chemin))
    }
    suivreTextes()
  })
  /** Pour de bon. Des pages qu'un PDF encore modifiable montre restent cachées avec lui : cela se dit. */
  async function effacer(id) {
    const { gardent } = await gardien('effacer', id)
    await ctx.rafraichir()
    if (gardent.length) message(`Effacé. Ses pages restent, cachées, avec « ${gardent[0]} »${gardent.length > 1 ? ` et ${gardent.length - 1} de plus` : ''}, qui les montre encore.`)
  }
  const suivreTextes = () => lireLesTextes(async (d) => { if (racine.isConnected && (demande || !d.genre)) await rafraichir() })

  boutons(racine, {
    vue: (b) => { ex.changerVue(b.dataset.vue); poser($('#vues', racine), choixVue(ex.vue)) },
    montrer: (b) => { choix = b.dataset.id; tenter(ctx.rafraichir)() },
    ouvrir: tenter((b) => ouvrirDocument(idDe(b), { noms: noms(), rafraichir: ctx.rafraichir, ouvrirAtelier: ctx.ouvrirAtelier })),
    atelier: tenter((b) => ctx.ouvrirAtelier({ document: un(idDe(b)) })),
    continuer: tenter((b) => ctx.ouvrirAtelier({ travail: b.closest('[data-travail]').dataset.travail })),
    'jeter-travail': tenter(async (b) => { const id = b.closest('[data-travail]').dataset.travail; await gardien('jeter', id); await ctx.rafraichir(); message('Ce PDF commencé est jeté', ['Annuler', tenter(async () => { await gardien('reprendre', id); await ctx.rafraichir() })]) }),
    imprimer: tenter((b) => imprimerPapier(un(idDe(b)))),
    exemplaire: tenter(async (b) => { const d = un(idDe(b)); await faireExemplaire({ nom: d.nom, type: d.type, octets: (await gardien('lire', d.id)).octets, source: d.id, prudent: d.genre === 'identite' }, { rafraichir: ctx.rafraichir }) }),
    sortir: tenter(async (b) => { const d = un(idDe(b)); await sortirOriginal(d.id, d.nom) }),
    ranger: tenter(async (b) => {
      const d = un(idDe(b)), la = await choisirDossier({ titre: `Ranger « ${d.nom} »`, actuel: d.dossier, noms: noms() })
      if (la !== null && la !== d.dossier) await mettre(d, la)
    }),
    jeter: tenter(async (b) => { const d = un(idDe(b)); await gardien('jeter', d.id); await ctx.rafraichir(); message(`« ${d.nom} » est à la corbeille du coffre, pour trente jours`, ['Annuler', tenter(async () => { await gardien('reprendre', d.id); await ctx.rafraichir() })]) }),
    'ajouter-ici': tenter(async (b) => ajouter(await demander('choisir'), b.dataset.chemin)),
    ...desDossiers,
    reprendre: tenter(async (b) => { await gardien('reprendre', idDe(b)); await ctx.rafraichir(); message('Remis dans le coffre') }),
    effacer: tenter(async (b) => { if (await confirmer({ titre: 'Effacer ce document', texte: 'Il quitte le coffre pour de bon. Vos sauvegardes d’avant le gardent encore.', oui: 'Effacer', danger: true })) await effacer(idDe(b)) }),
    vider: tenter(async () => { if (await confirmer({ titre: 'Vider la corbeille du coffre', texte: 'Ces documents quittent le coffre pour de bon. Vos sauvegardes d’avant les gardent encore.', oui: 'Vider', danger: true })) { choix = 'dossiers'; await effacer(null) } }),
    // ---------- les exemplaires ----------
    'ouvrir-exemplaire': tenter((b) => ouvrirExemplaire(idDe(b), { rafraichir: ctx.rafraichir })),
    'exemplaire-dehors': tenter(async () => { const c = await demander('choisirUn', 'Le document dont faire un exemplaire'); if (c) await faireExemplaire({ ...await gardien('lireDehors', c), chemin: c }, { rafraichir: ctx.rafraichir }) }),
    retrouver: tenter(async () => { const c = await demander('choisirUn', 'Le document retrouvé'); if (c) await retrouver([c]) }),
    'arreter-recherche': arreterRecherche,
  })
  $('#cq', racine).addEventListener('input', attendre(() => { demande = $('#cq', racine).value; tenter(ctx.rafraichir)() }, 120))
  const chiffres = attendre(() => { if ($('#co-tape', racine)) chercherChiffres() }, 150)
  liste.addEventListener('input', (e) => { if (e.target.id === 'co-tape') chiffres() })

  await rafraichir()
  suivreTextes()
  return {
    rafraichir,
    /** Sur un dossier, des fichiers du bureau y vont ; ailleurs, là où l'on est. Dans le registre, un fichier déposé est un exemplaire retrouvé : il n'entre pas au coffre. */
    cible: (e) => (choix === 'dossiers' ? e.target.closest?.('#liste [data-depot]') : null),
    deposer: async (chemins, sur) => (choix === 'exemplaires' ? retrouver(chemins) : ajouter(await demander('deposes', chemins), (sur ? sur.dataset.depot : choix === 'dossiers' ? ex.ou : '') || null)),
    quitter: () => vignettes.arreter(),
    neuf: {
      fichiers: async () => ajouter(await demander('choisir'), ex.ou || null),
      dossier: async () => { if (choix !== 'dossiers') { choix = 'dossiers'; await rafraichir() } await desDossiers['dossier-neuf']() },
      numerisation: async () => {
        const { numeriserIci } = await import('./numeriser.js'), dossier = ex.ou
        let id = null
        await numeriserIci({ dossier, garder: async (r) => { ({ id } = await gardien('ecrire', r.nom, r.octets, { type: r.type, genre: genreChoisi(), dossier })) } })
        if (!id) return
        await ctx.rafraichir()
        await ouvrirDocument(id, { noms: noms(), rafraichir: ctx.rafraichir, ouvrirAtelier: ctx.ouvrirAtelier, nommer: true })
        message('Rangé dans le coffre. Donnez-lui un nom, un dossier : tout s’enregistre à mesure.')
      },
      pdf: () => ctx.ouvrirAtelier({ dossier: ex.ou }),
      note: async () => {
        const nom = await saisir({ titre: 'Écrire une note', libelle: 'Son nom', valeur: '', aide: 'Des codes de secours, un numéro de contrat, ce qu’il faut retrouver un jour.', oui: 'Écrire' })
        if (!nom) return
        const { id } = await gardien('ecrire', /\.[a-z]{2,4}$/i.test(nom) ? nom : `${nom}.txt`, new TextEncoder().encode(`${nom}\n`), { type: 'text/plain', genre: genreChoisi(), dossier: ex.ou })
        await ctx.rafraichir()
        await ouvrirDocument(id, { noms: noms(), rafraichir: ctx.rafraichir, ouvrirAtelier: ctx.ouvrirAtelier })
      },
    },
  }
}

/** Un document qu'Établi propose de mettre ici : sous quel nom, et dans quel dossier. Un fichier de l'ordinateur (`chemin`) peut ensuite aller à la corbeille. */
export async function rangerPropose({ nom, octets, chemin, dossier = '', reste = 0 }, { rafraichir, etat }) {
  const tous = await gardien('lister', {}), noms = nomsDe(tous, etat().dossiers), point = nom.lastIndexOf('.'), suffixe = point > 0 ? nom.slice(point) : ''
  const r = await new Promise((repondre) => {
    let reponse = null
    const d = document.createElement('dialog')
    d.className = 'as-fenetre et-question'
    d.setAttribute('aria-labelledby', 'co-ranger')
    poser(d, html`<div class="as-fenetre__barre"><p class="as-fenetre__chemin">coffre</p><button class="as-fenetre__fermer" type="button" data-non>Fermer (Échap)</button></div>
      <form class="as-fenetre__corps" autocomplete="off"><h2 id="co-ranger" class="as-titre as-titre--section-ecran">Ranger dans le coffre</h2>${reste > 0 && html`<p>Encore ${pluriel(reste, 'document')} ensuite.</p>`}
        <label class="as-champ"><span class="as-champ__libelle">Nom</span><input class="as-champ__saisie" name="nom" value="${suffixe ? nom.slice(0, point) : nom}" required maxlength="180"></label>
        <label class="as-champ"><span class="as-champ__libelle">Dossier</span><input class="as-champ__saisie" name="dossier" value="${lisible(dossier)}" list="co-ou" placeholder="Sans dossier"><datalist id="co-ou">${noms.map((n) => html`<option value="${lisible(n)}"></option>`)}</datalist></label>
        <label class="as-champ"><span class="as-champ__libelle">Type</span><select class="as-champ__saisie" name="genre"><option value="">Le deviner</option>${GENRES.map((g) => html`<option value="${g.id}">${g.titre}</option>`)}</select></label>
        <div class="et-question__choix"><button class="as-bouton" type="submit">Ranger</button><button class="as-bouton as-bouton--ouvert" type="button" data-non>Ne pas le ranger</button></div></form>`)
    document.body.append(d)
    const f = $('form', d)
    f.addEventListener('submit', (e) => { e.preventDefault(); reponse = { nom: `${f.nom.value.trim() || nom}${suffixe}`, dossier: connu(cheminPropre(f.dossier.value), noms), genre: f.genre.value }; d.close() })
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-non]')) d.close() })
    d.addEventListener('close', () => { d.remove(); repondre(reponse) })
    d.showModal()
    f.nom.select()
  })
  if (!r) return
  const { deja } = chemin ? await gardien('ajouter', chemin, r) : await gardien('ecrire', r.nom, octets, r)
  await rafraichir()
  const ou = r.dossier ? ` dans « ${lisible(r.dossier)} »` : ''
  if (chemin) proposerCorbeille(`${deja ? 'Déjà dans le coffre' : `« ${r.nom} » est chiffré${ou}`}. Celui de Documents est encore en clair.`, [chemin])
  else message(deja ? 'Déjà dans le coffre' : `« ${r.nom} » est rangé${ou}. Le document qui a servi à le faire est toujours dans Documents, en clair.`)
}
