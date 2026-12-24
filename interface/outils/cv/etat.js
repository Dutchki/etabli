// Le CV ouvert. `S` et `base` sont lus partout ; seul `poserCV` les change.
export let S = null
export let base = 'it'
export function poserCV(cv, b) { S = cv; base = b }
export const estPvt = () => base === 'canada'
