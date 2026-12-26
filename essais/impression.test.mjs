import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { capacites, imprimantes, imprimer } from '../principal/impression.js'
import { dossierJetable, fausseImprimante } from './exemples.mjs'

const avec = async (d, action) => { const avant = process.env.PATH; process.env.PATH = `${d}:${avant}`; try { return await action() } finally { process.env.PATH = avant } }

test('les imprimantes, leur nom comme on le lit, celle d’habitude, et ce que chacune sait faire', async () => {
  await avec(fausseImprimante().dossier, async () => {
    assert.deepEqual(await imprimantes(), [{ nom: 'Salon', titre: 'Imprimante d’essai', defaut: true, arretee: false }, { nom: 'Bureau_2', titre: 'Bureau 2', defaut: false, arretee: true }])
    assert.deepEqual([await capacites('Salon'), await capacites('Bureau_2')], [{ deuxCotes: false, gris: 'KGray' }, { deuxCotes: true, gris: null }])
  })
})

test('le document part par un tube, avec ce qu’on a choisi, et rien d’autre', async () => {
  const f = fausseImprimante()
  await avec(f.dossier, async () => {
    assert.equal(await imprimer(Buffer.from('%PDF-essai'), { imprimante: 'Salon', exemplaires: 3, pages: '1-3, 5', gris: 'KGray;rm', titre: 'Une « lettre »' }), 'Salon-7')
    const { arguments: a, octets } = f.travaux()[0]
    assert.equal(octets.toString(), '%PDF-essai')
    assert.deepEqual(a, ['-d', 'Salon', '-n', '3', '-t', 'Une « lettre »', '-o', 'collate=true', '-o', 'media=A4', '-o', 'print-scaling=none', '-o', 'sides=one-sided', '-o', 'ColorModel=KGrayrm', '-o', 'print-color-mode=monochrome', '-P', '1-3,5', '--', '-'])
    await imprimer(Buffer.from('x'), { imprimante: 'Bureau_2', deuxCotes: true, reelle: false, exemplaires: 'zz' })
    assert.deepEqual(['print-scaling=fit', 'sides=two-sided-long-edge'].every((x) => f.travaux()[1].arguments.includes(x)), true)
    assert.equal(f.travaux()[1].arguments[3], '1')
    await assert.rejects(imprimer(Buffer.from('x'), { imprimante: '--help' }), /n’est plus là/)
    await assert.rejects(imprimer(Buffer.from('x'), { imprimante: 'Salon', pages: '1;2' }), /1-3, 5/)
    assert.equal(f.travaux().length, 2, 'un refus n’envoie rien')
  })
})

test('sans service d’impression, ou quand il refuse, la raison est dite', async () => {
  const vide = dossierJetable('vide'), avant = process.env.PATH
  process.env.PATH = vide
  try { await assert.rejects(imprimantes(), /cups-client/) } finally { process.env.PATH = avant }
  const f = fausseImprimante()
  writeFileSync(join(f.dossier, 'lp'), '#!/bin/sh\necho "lp: Error - no space" >&2\nexit 1\n')
  await avec(f.dossier, () => assert.rejects(imprimer(Buffer.alloc(3e6), { imprimante: 'Salon' }), /refusé ce document : Error - no space/))
})
