// Ce qu'une fiche ou un contact sait écrire dans un formulaire : [libellé, texte], une valeur par case qu'on rencontre. N'affiche rien.

const enLigne = (t) => String(t ?? '').split('\n').map((x) => x.trim()).filter(Boolean).join(', ')
const reunir = (l, entre = ' ') => l.map((x) => String(x ?? '').trim()).filter(Boolean).join(entre)

/** @param {object} c  la fiche (adresse, cp, ville, tel, mail) ou un contact du carnet (adresses, tels, mails : des listes) */
export function valeursDe(c) {
  const adresses = c.adresses ?? [{ rue: c.adresse, cp: c.cp, ville: c.ville }], tels = c.tels?.map((x) => x.num) ?? [c.tel], mails = c.mails?.map((x) => x.adr) ?? [c.mail], rang = (l, i) => (l.length > 1 ? ` ${i + 1}` : '')
  const l = [
    ['Prénom et nom', c.prenom && c.nom ? reunir([c.prenom, c.nom]) : ''], ['Nom', c.nom], ['Prénom', c.prenom], ['Organisme', c.org], ['Fonction', c.fonction],
    ...adresses.flatMap((a, i) => { const n = rang(adresses, i), ville = reunir([a.cp, a.ville]); return [[`Adresse${n}`, enLigne(a.rue)], [`Code postal${n}`, a.cp], [`Ville${n}`, a.ville], [`Code postal et ville${n}`, a.cp && a.ville ? ville : ''], [`Adresse complète${n}`, a.rue && ville ? reunir([enLigne(a.rue), ville, a.pays], ', ') : ''], [`Pays${n}`, a.pays]] }),
    ...tels.map((x, i) => [`Téléphone${rang(tels, i)}`, x]), ...mails.map((x, i) => [`E-mail${rang(mails, i)}`, x]), ['Site', c.site], ['Date de naissance', /^\d{4}-/.test(c.anniversaire ?? '') ? c.anniversaire.split('-').reverse().join('/') : ''],
  ]
  return l.map(([nom, v]) => [nom, String(v ?? '').trim()]).filter(([, v]) => v)
}
