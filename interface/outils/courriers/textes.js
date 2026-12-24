// Les formules et les modèles de courrier.
// L'ordre de APPELS et de POLITESSES ne change jamais : un courrier enregistré les désigne par leur rang.
// Une formule nouvelle s'ajoute à la fin.

export const APPELS = [
  'Madame, Monsieur,', 'Madame,', 'Monsieur,',
  'Madame la Directrice,', 'Monsieur le Directeur,',
  'Madame la Présidente,', 'Monsieur le Président,',
  'Madame la Préfète,', 'Monsieur le Préfet,',
  'Madame la Maire,', 'Monsieur le Maire,',
  'Maître,', 'Docteur,',
]

export const POLITESSES = [
  'Je vous prie d’agréer, {appel}, l’expression de mes salutations distinguées.',
  'Veuillez agréer, {appel}, mes salutations distinguées.',
  'Je vous prie de croire, {appel}, en l’assurance de ma considération distinguée.',
  'Je vous prie d’agréer, {appel}, l’expression de mes sentiments distingués.',
  'Je vous prie d’agréer, {appel}, l’expression de ma haute considération.',
  'Dans l’attente de votre réponse, je vous prie d’agréer, {appel}, l’expression de mes salutations distinguées.',
  'Vous remerciant par avance de l’attention portée à ma demande, je vous prie d’agréer, {appel}, l’expression de mes salutations distinguées.',
  'Restant à votre disposition pour tout complément d’information, je vous prie d’agréer, {appel}, l’expression de mes salutations distinguées.',
  'Je vous prie de recevoir, {appel}, mes salutations respectueuses.',
  'Je me tiens à votre disposition pour un entretien et vous prie d’agréer, {appel}, l’expression de mes salutations distinguées.',
  'Dans l’espoir de vous exposer mes motivations lors d’un entretien, je vous prie d’agréer, {appel}, l’expression de mes salutations distinguées.',
]

export const MENTIONS = [
  ['', 'Aucune'],
  ['Lettre recommandée avec accusé de réception', 'Recommandée avec accusé de réception'],
  ['Lettre recommandée', 'Recommandée simple'],
  ['Courrier suivi', 'Courrier suivi'],
  ['Remise en main propre contre décharge', 'Remise en main propre'],
  ['Envoyé par courriel et par voie postale', 'Courriel et voie postale'],
]

/** Ce qui est entre crochets est à remplacer. `politesse` : le rang dans POLITESSES. */
export const MODELES = [
  { groupe: 'Candidatures', nom: 'Lettre de motivation : stage', kind: 'candidature', politesse: 9, mention: '', pj: ['Curriculum vitae'],
    objet: 'Candidature pour un stage de [métier visé]',
    corps: '[Accroche tournée vers l’entreprise et son dirigeant : ce qui vous attire chez eux — activité, projet récent, clientèle, valeurs. Un fait précis qui montre que vous les connaissez.]\n\nC’est pourquoi je souhaite effectuer mon stage au sein de [nom de l’entreprise]. Actuellement en formation de [intitulé de la formation, niveau] à [organisme, ville], je recherche un stage de [durée] du [date de début] au [date de fin].\n\n[Votre parcours en deux ou trois phrases : ce que votre expérience vous a appris, et ce que la formation vous apporte.]\n\nAu sein de votre équipe, je souhaite participer à [missions visées]. En retour, je vous apporterai [deux ou trois qualités, chacune appuyée par un exemple concret].' },
  { groupe: 'Candidatures', nom: 'Lettre de motivation : réponse à une offre', kind: 'candidature', politesse: 10, mention: '', pj: ['Curriculum vitae'],
    objet: 'Candidature au poste de [intitulé du poste]', ref: 'Offre [référence] parue sur [site] le [date]',
    corps: 'Votre offre de [intitulé du poste], parue sur [site] le [date], a retenu toute mon attention : [ce qui vous attire dans ce poste et dans votre entreprise — un élément précis].\n\n[Votre profil face aux missions de l’annonce : reprenez deux ou trois exigences de l’offre et répondez à chacune par une compétence ou une réalisation concrète.]\n\n[Ce que vous apporterez à l’équipe : votre manière de travailler et ce qui vous distingue.]\n\nDisponible à partir du [date], je reste à votre disposition pour tout complément d’information.' },
  { groupe: 'Candidatures', nom: 'Candidature spontanée', kind: 'candidature', politesse: 9, mention: '', pj: ['Curriculum vitae'],
    objet: 'Candidature spontanée — [intitulé du poste visé]',
    corps: '[Accroche tournée vers l’entreprise : ce que vous savez d’elle et pourquoi elle vous intéresse précisément — activité, projets, réputation, valeurs.]\n\nC’est la raison pour laquelle je vous adresse ma candidature spontanée pour un poste de [intitulé du poste] [en CDI / CDD / alternance] au sein de [nom de l’entreprise].\n\n[Votre parcours et vos compétences en lien avec ce poste, illustrés par une ou deux réalisations concrètes.]\n\n[Ce que vous apporteriez à l’entreprise : en quoi votre profil répond à ses besoins actuels.]' },
  { groupe: 'Candidatures', nom: 'Relance de candidature', kind: 'candidature', politesse: 6, mention: '', pj: ['Curriculum vitae'],
    objet: 'Suivi de ma candidature du [date]',
    corps: 'Le [date], je vous ai adressé ma candidature pour [un stage de … / le poste de …] au sein de [nom de l’entreprise].\n\nToujours très intéressé par [ce qui vous attire chez eux], je me permets de revenir vers vous afin de savoir si ma candidature a retenu votre attention. Je reste disponible pour un échange, par téléphone ou lors d’un entretien, à la date qui vous conviendra.\n\n[Facultatif : un élément nouveau depuis votre premier envoi — certification obtenue, projet terminé, disponibilités élargies.]' },
  { groupe: 'Démarches', nom: 'Demande d’information', politesse: 5,
    objet: 'Demande d’information relative à …',
    corps: 'Je me permets de vous solliciter afin d’obtenir des informations concernant [objet précis de votre demande].\n\n[Exposez brièvement votre situation et le contexte de votre démarche.]\n\nJe vous serais reconnaissant de bien vouloir me faire parvenir ces éléments, ainsi que toute précision utile sur les démarches à accomplir et les délais applicables.' },
  { groupe: 'Démarches', nom: 'Demande de document ou d’attestation', politesse: 6,
    objet: 'Demande de délivrance de …',
    corps: 'Je vous prie de bien vouloir me délivrer [nature du document demandé], nécessaire à [motif de la demande].\n\nVous trouverez ci-après les éléments permettant d’identifier mon dossier : [références utiles, dates, numéro d’usager].\n\nJe vous remercie de bien vouloir m’adresser ce document à l’adresse figurant en en-tête du présent courrier.' },
  { groupe: 'Démarches', nom: 'Demande de rendez-vous', politesse: 5,
    objet: 'Demande de rendez-vous',
    corps: 'Je souhaiterais obtenir un rendez-vous auprès de vos services afin d’évoquer [objet du rendez-vous].\n\n[Précisez brièvement le contexte et ce que vous attendez de cet entretien.]\n\nJe reste disponible aux jours et horaires qui vous conviendront et vous remercie de bien vouloir m’indiquer les modalités de prise de rendez-vous.' },
  { groupe: 'Démarches', nom: 'Envoi d’un dossier', politesse: 7,
    objet: 'Transmission de mon dossier de …',
    corps: 'Vous trouverez ci-joint le dossier complet relatif à [objet du dossier], accompagné de l’ensemble des pièces justificatives demandées.\n\n[Précisez les éléments transmis et toute information utile à l’instruction de votre demande.]\n\nJe reste à votre disposition pour vous fournir tout document complémentaire qui vous serait nécessaire.' },
  { groupe: 'Démarches', nom: 'Relance d’un courrier sans réponse', politesse: 5,
    objet: 'Relance — courrier du [date] resté sans réponse',
    corps: 'Par courrier du [date], je vous ai adressé [objet du courrier initial], demeuré à ce jour sans réponse.\n\n[Rappelez brièvement l’objet et les références de votre demande initiale.]\n\nJe me permets donc de vous relancer et vous remercie de bien vouloir m’indiquer les suites réservées à ma demande.' },
  { groupe: 'Démarches', nom: 'Réclamation', politesse: 5,
    objet: 'Réclamation — [objet]',
    corps: 'Je souhaite porter à votre connaissance la situation suivante : [exposez les faits, avec les dates et les références utiles].\n\n[Précisez les démarches déjà entreprises et les réponses éventuellement obtenues.]\n\nCette situation me cause [préjudice constaté]. Je vous demande en conséquence de bien vouloir [solution attendue].\n\nÀ défaut de réponse de votre part sous [nombre] jours, je me réserve la possibilité de saisir [médiateur ou autorité compétente].' },
  { groupe: 'Démarches', nom: 'Recours gracieux contre une décision', politesse: 4, mention: 'Lettre recommandée avec accusé de réception',
    objet: 'Recours gracieux contre la décision du [date]',
    corps: 'Par décision en date du [date], référencée [référence], vous avez [rejeté ma demande de … / prononcé …].\n\nJe me permets de former un recours gracieux à l’encontre de cette décision, pour les motifs exposés ci-après.\n\n[Développez vos arguments, en vous appuyant sur les pièces justificatives jointes et, le cas échéant, sur les textes applicables.]\n\nAu regard de ces éléments, je vous prie de bien vouloir procéder au réexamen de ma situation et revenir sur la décision précitée.' },
  { groupe: 'Démarches', nom: 'Résiliation de contrat', politesse: 6, mention: 'Lettre recommandée avec accusé de réception',
    objet: 'Résiliation du contrat n° [numéro]',
    corps: 'Je vous informe par la présente de ma décision de résilier le contrat [nature du contrat] n° [numéro], souscrit auprès de vos services le [date].\n\nConformément aux dispositions contractuelles et légales en vigueur, cette résiliation prendra effet à l’issue du préavis applicable.\n\nJe vous remercie de bien vouloir m’adresser une confirmation écrite de cette résiliation ainsi qu’un décompte de clôture, et de cesser tout prélèvement à compter de cette date.' },
  { groupe: 'Démarches', nom: 'Demande à l’employeur', politesse: 7,
    objet: 'Demande de …',
    corps: 'Je me permets de vous adresser la présente demande relative à [objet de la demande].\n\n[Exposez votre situation, les dates concernées et les éléments utiles à l’examen de votre demande.]\n\nJe vous remercie par avance de l’attention que vous voudrez bien porter à cette demande et reste disponible pour en discuter.' },
]
