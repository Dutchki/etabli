// La personne est-elle là ? Quand elle n'y est plus, le coffre se verrouille.
//
// Un vrai geste, c'est le processus principal qui le voit : une touche, la souris, le curseur qui bouge. Aucune page ne peut
// l'inventer. Ce que la fenêtre annonce (un document qu'on fait défiler, un long travail qu'on attend) compte aussi, mais un quart
// d'heure au plus après le dernier vrai geste : un document piégé ne garde donc pas le coffre ouvert.

export const MINUTE = 60 * 1000
const ATTENTE = 15
/** Les gestes qu'Electron rapporte et qui viennent du système. Un défilement, lui, peut être renvoyé par un cadre. */
const GESTES = new Set(['mouseDown', 'mouseMove', 'mouseWheel', 'touchStart', 'keyDown', 'rawKeyDown'])

/**
 * Ce que le gardien est en train de faire. Une nouvelle clé, une vérification (`long`) valent un geste, pour qu'elles s'achèvent, mais
 * seulement tant qu'elles avancent : retenues par un disque qui ne répond plus, elles ne gardent pas le coffre ouvert.
 */
export class Travail {
  constructor(long = false) { this.long = long; this.avance() }
  avance() { this.depuis = Date.now() }
  /** Ce qu'il faut en dire au processus principal : « long », « occupe », ou rien. */
  dit() { return Date.now() - this.depuis > 10 * MINUTE ? '' : this.long ? 'long' : 'occupe' }
}

export class Presence {
  constructor() { this.geste() }
  geste() { this.vrai = this.dernier = Date.now() }
  annonce() { this.dernier = Date.now() }
  /** Un événement vu par le processus principal (`input-event`, `before-input-event`). */
  evenement(type) { if (GESTES.has(type)) this.geste() }

  /**
   * À chaque ronde, ce que dit le système : où est le curseur, et depuis combien de secondes personne n'a rien touché. Dans un
   * cadre isolé, le processus principal ne voit pas les clics : c'est là qu'il apprend que la souris bouge.
   * @param {{ devant: boolean, curseur: { x: number, y: number }, oisif: number }} s  `devant` : la fenêtre du coffre a la main
   */
  systeme({ devant, curseur, oisif }) {
    const bouge = curseur.x !== this.curseur?.x || curseur.y !== this.curseur?.y
    // Un système qui ne sait pas depuis quand il est seul répond toujours zéro : on ne le croit qu'une fois qu'il a dit autre chose.
    if (oisif >= 4) this.sait = true
    if (devant && ((this.curseur && bouge) || (this.sait && oisif < 3))) this.geste()
    this.curseur = curseur
  }
  /** Depuis combien de minutes n'est-elle plus là ? Zéro tant qu'il ne faut pas verrouiller. `delai` : celui qu'elle a choisi, en minutes. */
  partie(delai) {
    const t = Date.now(), attente = Math.max(ATTENTE, delai)
    return t - this.dernier > delai * MINUTE ? delai : t - this.vrai > attente * MINUTE ? attente : 0
  }
}
