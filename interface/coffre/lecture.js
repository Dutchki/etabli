// Les mots des PDF, pour la recherche : lus un par un, chacun dans son propre cadre, et gardés dans la liste chiffrée.

import { gardien, visionneuse } from './liens.js'

const LOURD = 40 * 1024 * 1024
let enCours = false
const passes = new Set() // abîmés : la vérification les dira, la lecture passe

/** Lit ceux qui ne l'ont pas encore été. `apres` est appelé quand l'un d'eux vient de l'être : une recherche déjà tapée le trouve. */
export async function lireLesTextes(apres) {
  if (enCours) return
  enCours = true
  try {
    for (;;) {
      const d = (await gardien('lister', {})).find((x) => !x.lu && !x.manque && !passes.has(x.id) && x.type === 'application/pdf' && x.taille < LOURD)
      if (!d) break
      let lu
      try { lu = await gardien('lire', d.id) } catch (e) { if (e.code !== 'abime' && e.code !== 'manque') throw e; passes.add(d.id); continue }
      const v = visionneuse(document.body, { cache: true }), rien = { texte: '' }
      let r = rien
      // Un PDF qui n'en finit pas est laissé au bout d'une minute : il ne retarde pas les autres.
      try { r = await Promise.race([v.demander({ sorte: 'lire', id: d.id, ...lu }, 'lu'), new Promise((ok) => { setTimeout(ok, 60000, rien) })]) } finally { v.retirer() }
      await gardien('modifier', d.id, { texte: r.texte })
      await apres(d)
    }
  } catch { /* verrouillé entre-temps : la prochaine ouverture reprendra */ } finally { enCours = false }
}
