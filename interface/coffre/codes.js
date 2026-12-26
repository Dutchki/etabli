// Le code d'une clé : ce qu'il faut pour qu'il en soit un. N'affiche rien ; le gardien s'en sert aussi.
// On refuse ce que quelqu'un essaierait d'abord : une suite, une date, un motif du clavier, un prénom, un mot de passe que tout le monde
// prend. Il en reste forcément d'autres : c'est un garde-fou, pas une promesse.

const SEPARE = /[\s._/\\:,;|-]+/g
const jour = (j, m, a) => (a < 100 || (a >= 1900 && a < 2100)) && m >= 1 && m <= 12 && j >= 1 && j <= 31
const enHuit = (t) => [[0, 2, 4], [2, 0, 4], [6, 4, 0]].map(([j, m, a]) => [+t.slice(j, j + 2), +t.slice(m, m + 2), +t.slice(a, a + 4)])
const enSix = (t) => [[0, 2, 4], [2, 0, 4], [4, 2, 0]].map((x) => x.map((i) => +t.slice(i, i + 2)))
/** Une date, dans l'un des ordres où elle s'écrit : 15081999, 150899, 15/8/99, 1999-08-15, 15 août 1999 ; ou à un ou deux signes près. */
function date(c, serre) {
  const n = /^(\d+)[\s._/\\-]+(\d+)[\s._/\\-]+(\d+)$/.exec(c.trim())?.slice(1).map(Number), d = n ? [n, [n[1], n[0], n[2]], [n[2], n[1], n[0]]] : []
  for (let i = 0; serre.length <= 10 && i <= serre.length - 8; i++) if (/^\d{8}$/.test(serre.slice(i, i + 8))) d.push(...enHuit(serre.slice(i, i + 8)))
  if (/^\d{6}$/.test(serre)) d.push(...enSix(serre))
  return d.some((x) => jour(...x)) || /^\d{0,2}(janv(ier)?|fevr(ier)?|mars|avr(il)?|mai|juin|juil(let)?|aout|sept(embre)?|oct(obre)?|nov(embre)?|dec(embre)?)\d{2,4}$/.test(serre)
}
/** Des chiffres, l'alphabet, les rangées et les colonnes du clavier, français puis anglais, et celles du pavé numérique. */
const RANGEES = ['01234567890', '13579', '02468', 'abcdefghijklmnopqrstuvwxyz', 'azertyuiop', 'qsdfghjklm', 'wxcvbn', '1aqw2zsx3edc4rfv5tgb6yhn7uj8ik9ol0pm', 'aqwzsxedcrfvtgbyhnujikolpm', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1qaz2wsx3edc4rfv5tgb6yhn7ujm8ik9ol0p', 'qazwsxedcrfvtgbyhnujmikolp', '147258369', '159357', '789456123'].flatMap((r) => [r, [...r].reverse().join('')])
/** Des morceaux de suites, l'un derrière l'autre, à un ou deux signes près : 12345678, azertyuiop, abcd1234, azerty12, 1aqw2zsx. */
function suite(c) {
  const pres = c.length < 8 ? 1 : 2
  let i = 0, morceaux = 0, reste = 0
  while (i < c.length) {
    let n = 0
    for (const r of RANGEES) { let k = 0; while (i + k < c.length && r.includes(c.slice(i, i + k + 1))) k++; n = Math.max(n, k) }
    if (n < 3 ? ++reste > pres : ++morceaux > 3) return false
    i += n < 3 ? 1 : n
  }
  return morceaux > 0
}
/** Deux suites mêlées, un signe sur deux : a1b2c3d4, 1q2w3e4r, 01020304. */
const melees = (c) => [0, 1].every((r) => { const x = [...c].filter((_, i) => i % 2 === r).join(''); return new Set(x).size === 1 || (x.length > 2 && RANGEES.some((y) => y.includes(x))) })
/** Le même motif, encore et encore : 12121212, 12341234, abcabcab. */
const repete = (c) => { for (let p = 1; p <= c.length / 2; p++) if ([...c].every((x, i) => i < p || x === c[i - p])) return true; return false }

const COURANTS = new Set(`motdepasse monmotdepasse password passe secret azerty qwerty bonjour bonsoir bienvenue welcome soleil sunshine doudou loulou chouchou nounours princesse princess chocolat jetaime iloveyou coucou football foot
  basket tennis pokemon naruto superman batman spiderman starwars dragon monkey vacances famille admin administrateur administrator root toto tata titi test tester trustno shadow master hello liberte amour bisous etabli coffre coffrefort
  moncoffre clef clefusb cleusb usb yubikey yubico sesame sesameouvretoi ouvretoi abracadabra letmein changeme changezmoi olympique juventus barcelone barcelona realmadrid arsenal liverpool chelsea psg france belgique suisse canada algerie maroc tunisie espagne italie portugal
  paris marseille lyon toulouse nice nantes montpellier strasbourg bordeaux lille rennes reims toulon grenoble dijon angers nimes brest tours amiens limoges annecy metz besancon perpignan orleans rouen londres madrid berlin rome bruxelles geneve montreal casablanca rabat tunis alger oran dakar abidjan
  jean marie pierre michel andre philippe rene louis alain jacques bernard marcel daniel roger robert paul claude christian henri georges nicolas francois patrick gerard christophe joseph julien maurice laurent frederic eric david stephane
  pascal sebastien alexandre thierry olivier antoine raymond guillaume dominique didier vincent kevin thomas maxime anthony lucas hugo theo mathieu matthieu romain jerome benjamin quentin arthur nathan enzo leo gabriel raphael adam jules
  mohamed mehdi karim yanis rayan amine samir nabil sofiane bilal ali omar youssef ibrahim jeanne francoise monique catherine nathalie isabelle jacqueline anne sylvie martine madeleine nicole suzanne helene christine marguerite denise louise
  christiane yvonne valerie sophie sandrine stephanie celine chantal brigitte veronique caroline patricia julie laurence sarah laura camille pauline mathilde marine emma lea manon chloe ines jade lola alice lina zoe eva anna rose clara
  juliette charlotte lucie amelie aurelie emilie elodie melanie audrey virginie delphine fatima yasmine nadia samira leila amina karima meriem myriam nora sabrina`.split(/\s+/))
const NOMBRES = new Set(['31415926', '314159265', '3141592653', '314159', '27182818', '271828', '1618033988', '14071789', '16648', '36203620'])
/** P@ssw0rd se lit password. */
const CHIFFRES = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '€': 'e' }
const traduire = (c) => [...c].map((x) => CHIFFRES[x] ?? x).join('')
/** Un mot courant, ou deux, avec un petit nombre autour : camille1999, lyon69004, soleil!!, lyon69lyon, p4ssw0rd2024. */
function courant(c) {
  const chiffres = c.replace(/\D/g, '').length, lettres = (x) => x.replace(/[^a-z]/g, ''), deux = (l) => { for (let i = 3; i <= l.length - 3; i++) if (COURANTS.has(l.slice(0, i)) && COURANTS.has(l.slice(i))) return true; return false }
  return NOMBRES.has(c) || (chiffres <= 5 && COURANTS.has(lettres(c))) || (chiffres <= 2 && deux(lettres(c))) || COURANTS.has(traduire(c)) || COURANTS.has(lettres(traduire(c.replace(/^\d{1,4}(?=\D)|(?<=\D)\d{1,4}$/g, ''))))
}

/** Pourquoi ce code ne va pas ; rien s'il convient. `moins` : combien de caractères, sans compter ce qui les sépare. */
function reproche(code, moins) {
  const c = String(code ?? '').slice(0, 1000).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(), serre = c.replace(SEPARE, ''), tasse = serre.replace(/(.)\1+/g, '$1')
  if ([...serre].length < moins) return `${moins === 6 ? 'Six' : 'Huit'} caractères au moins, des chiffres ou des lettres, sans compter les espaces et les tirets.`
  if (new Set(serre).size < 4 || repete(serre)) return 'Ce code se devine : toujours la même chose. Prenez-en un autre.'
  if (suite(serre) || suite(tasse) || melees(serre)) return 'Ce code se devine : c’est une suite, ou un motif du clavier. Prenez-en un autre.'
  if (date(c, serre)) return 'Ce code ressemble à une date : ce sont les premières qu’on essaie. Prenez-en un autre.'
  if (/^(\+?33|0033|0)[1-9]\d{8}$/.test(serre)) return 'Ce code ressemble à un numéro de téléphone : le vôtre se trouve. Prenez-en un autre.'
  if (courant(serre)) return 'Ce code se devine : un prénom, une ville, un mot que tout le monde prend. Prenez-en un autre.'
  return ''
}
/** Une clé USB se copie : à qui l'a eue en main, il ne reste que ce code à trouver, avec tout son temps. Il en faut donc davantage. */
export const reprocheUsb = (code) => reproche(code, 8) || (String(code).length > 200 ? 'Ce code est trop long.' : '')
/** Une clé de sécurité se bloque après huit essais. Elle prend 63 octets au plus. */
export const reprocheFido = (code) => reproche(code, 6) || (new TextEncoder().encode(code).length > 63 ? 'Ce code est trop long pour une clé de sécurité.' : '')
