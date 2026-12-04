// Think'UP — ce que fait l'application : génération du document Word de présentation.
//
//   npm --prefix outils/guide install      # une seule fois : range la bibliothèque docx dans outils/guide
//   node outils/guide/generer-presentation.js
//
// Écrit « ThinkUP-Appli-Presentation.docx » à la racine du projet. Chaque description reprend ce que
// l'application affiche réellement : à relire quand le site ou l'application change.

const fs = require("fs");
const path = require("path");
const { Document, Packer, Paragraph, BorderStyle, ShadingType } = require("docx");
const B = require("./briques");

const SORTIE = path.resolve(__dirname, "..", "..", "ThinkUP-Appli-Presentation.docx");
const DATE = "3 décembre 2026";

const gras = (t) => [{ t, gras: true }];
function encadre(intitule, contenu) {
  // Un exemple détaché du texte : filet vert à gauche, fond léger. Jamais coupé entre deux pages.
  return new Paragraph({
    spacing: { before: 40, after: 160, line: B.LIGNE }, indent: { left: 200, right: 200 }, keepLines: true,
    shading: { type: ShadingType.CLEAR, fill: "F4F6F5", color: "auto" },
    border: { left: { style: BorderStyle.SINGLE, size: 12, color: "38665F", space: 8 } },
    children: [B.texte(intitule, { bold: true }), B.texte(" " + contenu)],
  });
}

const enfants = [
  // Page 1 — vue d'ensemble ; page 2 — les outils ; page 3 — la pratique. Chaque page tient d'un bloc.
  ...B.bandeauTitre("L'application Think'UP", "Ce qu'elle fait, en clair", "Contenu du site au " + DATE),

  B.paragraphe("", {
    spacing: { before: 0, after: 200, line: B.LIGNE },
    children: [B.texte("L'application Think'UP est la version installable du site think-up.fr. Elle s'installe en un geste depuis le navigateur, sans passer par une boutique d'applications, s'ouvre d'une icône comme une application et fonctionne sans réseau. Un dirigeant y trouve le contenu du site et quatre outils gratuits, sans inscription, pour mesurer ce que l'IA peut lui apporter avant d'investir. Ce qu'il y saisit reste dans son appareil, sauf ce qu'il choisit d'envoyer.", { size: 24 })],
  }),

  B.titre1("1. L'essentiel"),
  B.tableau(["En bref", "Ce qu'il faut retenir"], [
    [gras("Ce qu'on y trouve"), "34 pages du site : sept offres, blog et ses 16 articles, deux documents à télécharger, méthode, résultats, questions fréquentes, pages légales."],
    [gras("Ce qu'on y fait"), "Calculer son Indice Iceberg, simuler le retour d'un chantier IA, situer un système d'IA ou un traitement de données au regard de la loi, puis prendre rendez-vous."],
  ], [1, 3], { ensemble: true }),

  B.titre1("2. Ce que l'on trouve dans chaque onglet"),
  B.tableau(["Onglet", "Contenu"], [
    [gras("Accueil"), "Le message d'accueil du site, la présentation de Patrick Langlais, et l'accès direct aux quatre outils et aux offres."],
    [gras("Outils"), "Les quatre outils de mesure et « Mes résultats », l'historique de ce qui a été calculé sur l'appareil."],
    [gras("Offres"), "Les sept offres de Think'UP, avec leur durée et leur format ; le tarif de deux d'entre elles ; les questions fréquentes ; la demande de devis."],
    [gras("Ressources"), "Deux documents à télécharger, le blog et ses 16 articles, la méthode Index Iceberg, les résultats obtenus, la présentation de Patrick Langlais et les questions fréquentes sur l'IA."],
    [gras("Contact"), "La prise de rendez-vous pour un appel de 30 minutes, le téléphone, l'e-mail et un formulaire de contact."],
  ], [1, 3], { ensemble: true }),

  B.titre1("3. Les quatre outils", { pageBreakBefore: true }),
  B.paragraphe("Quatre outils gratuits, sans inscription ; les réponses ne quittent pas l'appareil. L'IA Act est le règlement européen sur l'intelligence artificielle ; le RGPD, celui sur la protection des données."),
  B.tableau(["Outil", "La question à laquelle il répond", "Ce que l'on obtient", "En pratique"], [
    [gras("Indice Iceberg"),
      "Quelle part du temps de mes équipes disparaît dans des tâches que personne ne mesure ?",
      "Un indice de maturité IA sur 100, le temps de travail invisible estimé par an et la part récupérable, un profil de maturité, une priorité n°1, une feuille de route en trois étapes et un seuil de rentabilité à 12 mois.",
      "3 minutes, 8 questions"],
    [gras("Simulateur de retour"),
      "Un chantier IA se rembourse-t-il, et en combien de temps ?",
      "Les heures libérées par an, le gain annuel, la dépense de la première année, le retour des années 1 et 2 et le nombre de mois pour rembourser.",
      "8 chiffres à saisir"],
    [gras("Diagnostic IA Act"),
      "Mes systèmes d'IA sont-ils visés par l'IA Act, et avec quelles obligations ?",
      "Pour chaque système : sa catégorie (par exemple « haut risque »), ses obligations article par article, la date d'application, et une fiche pour le registre des systèmes d'IA.",
      "Environ 2 minutes par système"],
    [gras("Diagnostic RGPD"),
      "Mes traitements de données sont-ils conformes au RGPD, et ai-je le registre qu'il exige ?",
      "Pour chaque traitement : les points à traiter, ce qu'il faut faire, et une fiche pour le registre des activités de traitement, la liste que le RGPD impose de tenir.",
      "Par traitement"],
  ], [1, 1.7, 3.3, 1.2], { ensemble: true }),
  B.paragraphe("Les trois diagnostics donnent les mêmes résultats que sur le site. Les indices calculés et les deux registres se retrouvent dans « Mes résultats » : l'historique s'y relit, les registres s'exportent (fichier CSV, que tout tableur ouvre) ou s'impriment, et tout s'efface à tout moment. L'Indice Iceberg se partage aussi, ou donne lieu à une restitution personnalisée par e-mail, à la demande expresse de l'utilisateur.", B.SUIT_TABLE),
  B.paragraphe("Les outils éclairent une décision : ils préparent l'échange avec un conseil, ils ne le remplacent pas. Les deux diagnostics de conformité ne constituent pas une consultation juridique."),
  encadre("Exemple.",
    "En route vers un rendez-vous, sans réseau, un dirigeant répond aux huit questions de l'Indice Iceberg. Trois minutes plus tard, il a sa priorité n°1 et l'ordre de grandeur du temps que son entreprise perd chaque année dans des tâches que personne ne mesure."),

  B.titre1("4. Ce qui change par rapport au site", { pageBreakBefore: true }),
  B.tableau(["", "Site think-up.fr", "Application"], [
    [gras("Réseau"), "Indispensable",
      "Inutile après la première ouverture : tout le contenu est dans l'appareil. Restent en ligne : message, rendez-vous, lien extérieur"],
    [gras("Installation"), "Aucune",
      "Un geste dans le navigateur, ou le bouton « Installer » de l'accueil ; sinon, comme un site ordinaire"],
    [gras("Contenu, offres, outils"), "La référence, à jour à chaque publication",
      "Les mêmes, mais après une mise à jour de l'application : lancer la commande, puis la remettre en ligne (quelques minutes)"],
    [gras("Mesure d'audience"), "Microsoft Clarity et Google Analytics 4, avec l'accord du visiteur", "Aucune"],
    [gras("Moteurs de recherche"), "Référencé", "Volontairement absent, pour ne pas doubler le site"],
  ], [1, 1.7, 2.3], { ensemble: true }),

  B.titre1("5. Ce qu'elle ne fait pas"),
  ...B.liste("limites", [
    "Elle ne se met pas à jour toute seule : après un changement sur le site, il faut lancer sa mise à jour, puis la remettre en ligne. D'ici là, elle montre l'ancien contenu.",
    "Elle ne remplace pas le site : elle en est une seconde porte d'entrée, sans réseau.",
    "Elle ne crée pas de compte : les résultats restent dans un seul navigateur, sur un seul appareil. Changer d'appareil ou de navigateur, c'est repartir de zéro.",
    "À la date de ce document, elle ne prend pas de paiement en ligne : la commande se fait par e-mail, par téléphone ou lors d'un appel de 30 minutes.",
    "Elle n'envoie pas de notifications.",
  ], { serree: true }),

  B.titre1("6. Confidentialité"),
  B.paragraphe("Les réponses aux outils restent dans l'appareil. Rien n'est envoyé à Think'UP, sauf deux gestes délibérés : l'envoi du formulaire de contact, et la demande de restitution de l'Indice Iceberg, qui exige un consentement explicite. Aucune mesure d'audience. La prise de rendez-vous passe par Calendly, un service externe."),
];

const doc = new Document({
  creator: "Think'UP",
  title: "Think'UP — L'application, ce qu'elle fait",
  styles: B.STYLES,
  numbering: { config: [B.numeroPuces("limites")] },
  sections: [{
    properties: { page: B.PAGE },
    headers: { default: B.enTete("Think'UP — Application · Ce qu'elle fait") },
    footers: { default: B.piedDePage() },
    children: enfants,
  }],
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync(SORTIE, buffer);
  console.log("Écrit : " + SORTIE + " (" + Math.round(buffer.length / 1024) + " Ko)");
});
