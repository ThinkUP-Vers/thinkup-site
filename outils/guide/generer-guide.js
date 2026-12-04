// Think'UP — guide d'installation et d'entretien de l'application : génération du document Word.
//
//   npm --prefix outils/guide install      # une seule fois : range la bibliothèque docx dans outils/guide
//   node outils/guide/generer-guide.js
//
// Écrit « ThinkUP-Appli-Guide.docx » à la racine du projet. Les chiffres (contrôles, mesures,
// durée, date) sont ceux des dernières vérifications : à remettre à jour ici quand elles changent.

const fs = require("fs");
const path = require("path");
const { Document, Packer } = require("docx");
const B = require("./briques");

const SORTIE = path.resolve(__dirname, "..", "..", "ThinkUP-Appli-Guide.docx");
const DATE = "3 décembre 2026";           // date des dernières vérifications, et du contenu généré
const DATE_TARIFS = "27 novembre 2026";   // date de relevé des tarifs des boutiques d'applications (Apple, Google)

// Dernières vérifications (journal : tests/journal-mise-a-jour.log).
const N_CHROMIUM = 1065;                 // tests/e2e.py (dont mise à jour après publication et documents hors ligne)
const N_WEBKIT = 292;                    // tests/navigateurs.py
const N_PARITE = "432 776";              // tests/parite-outils.mjs
const DUREE_MISE_A_JOUR = "environ 3 minutes";
const PHARES = { ordinateur: [99, 100, 100], telephone: 88 };

// ── Contenu ──────────────────────────────────────────────────────────────────
// Un nombre s'écrit avec une espace entre chaque groupe de trois chiffres (« 1 332 »).
const nb = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const nControles = B.typo(nb(N_CHROMIUM + N_WEBKIT));
const enfants = [
  ...B.bandeauTitre("Think'UP — l'application", "Guide d'installation et d'entretien",
    "Version du " + DATE + " · paquet : thinkup-appli-deploy.zip"),

  B.titre1("1. Ce que contient l'application"),
  B.paragraphe("L'application est la version installable de ton site : elle se fixe sur l'écran d'accueil d'un téléphone ou dans le menu d'un ordinateur, s'ouvre comme une application et fonctionne sans réseau. Elle reprend le contenu du site et ses trois outils de diagnostic, aux résultats identiques, et ajoute un simulateur de retour sur investissement tiré de l'un de tes articles."),
  B.legende("Tableau 1 — Les cinq onglets"),
  B.tableau(["Onglet", "Contenu"], [
    ["Accueil", "La page d'accueil du site, avec l'accès direct aux outils et aux offres."],
    ["Outils", "Indice Iceberg, simulateur de retour, diagnostic IA Act, diagnostic RGPD, et « Mes résultats » : ce qui a été calculé sur l'appareil."],
    ["Offres", "Les sept offres du site et leurs tarifs — hors taxes, TVA de 20 % en sus, comme sur la boutique —, les questions fréquentes, la commande."],
    ["Ressources", "Blog (16 articles), deux documents à télécharger, l'accès aux deux diagnostics de conformité, cinq pages à lire : méthode, résultats, Patrick Langlais, questions fréquentes, consultant IA à Versailles."],
    ["Contact", "Prendre rendez-vous, appeler, écrire, formulaire de contact."],
  ], [1, 3]),
  B.paragraphe("Le site a été relu le " + DATE + " : ses 34 pages sont reprises, dont 25 pages de lecture et 9 écrans. Les réponses aux diagnostics restent dans l'appareil du visiteur, aucune mesure d'audience n'est installée, et le formulaire de contact n'envoie rien tant qu'on ne clique pas sur « Envoyer ».", B.SUIT_TABLE),

  B.titre1("2. Mettre l'application en ligne"),
  B.paragraphe("L'application se place dans un sous-dossier de ton hébergement actuel, à côté du site : aucun hébergement supplémentaire, aucun compte à créer, aucun coût ajouté."),
  ...B.liste("mise-en-ligne", [
    "Dans hPanel, ouvre Fichiers, puis Gestionnaire de fichiers.",
    "Crée le dossier public_html/appli.",
    "Dépose thinkup-appli-deploy.zip dans ce dossier.",
    "Extrais l'archive. Avant de valider, regarde le dossier de destination proposé : ce doit être public_html/appli lui-même. L'extracteur peut proposer de créer un sous-dossier : un niveau en trop est déjà apparu ainsi, lors de la mise en ligne de Météo Pilote le 20 novembre.",
    "Vérifie que index.html se trouve directement dans public_html/appli. Si l'extracteur a créé un sous-dossier, entre dedans, sélectionne tout, déplace-le d'un niveau (Move) et supprime le dossier vide.",
    "Vérifie que le fichier .htaccess est lui aussi dans ce dossier : il donne au fichier d'installation de l'application son type exact et règle le cache de la page d'entrée. Le gestionnaire de fichiers d'hPanel affiche les fichiers cachés, il n'y a rien à activer. S'il manque, l'extracteur ne l'a pas repris : dépose-le depuis l'archive ouverte sur ton ordinateur.",
    "Supprime l'archive du serveur.",
    "Ouvre l'adresse : https://think-up.fr/appli/",
  ]),
  B.paragraphe("Puis contrôle, dans l'ordre :", { spacing: { before: 120, after: 100, line: B.LIGNE } }),
  B.legende("Tableau 2 — Contrôles après mise en ligne"),
  B.tableau(["Contrôle", "Résultat attendu"], [
    ["Ouvrir l'adresse", "L'accueil s'affiche. Dans les options de l'application, la note indique « Contenu du site mis à jour le " + DATE + " »."],
    ["Parcourir les cinq onglets et ouvrir un article", "Chaque écran s'affiche, sans vide ni message d'erreur."],
    ["Installer l'application (section 3), couper le réseau, la rouvrir", "L'application démarre ; un article déjà ouvert s'affiche."],
    ["Envoyer un message par l'onglet Contact", "Le formulaire laisse place à un message de confirmation, et tu reçois le message."],
  ], [2, 3]),

  B.titre1("3. Installer l'application sur un appareil"),
  B.legende("Tableau 3 — Marche à suivre selon l'appareil"),
  B.tableau(["Appareil", "Marche à suivre"], [
    ["Android (Chrome, Edge)", "Ouvrir l'adresse, menu du navigateur (trois points), « Installer l'application » ou « Ajouter à l'écran d'accueil »."],
    ["iPhone, iPad (Safari)", "Ouvrir l'adresse dans Safari, bouton Partager, « Sur l'écran d'accueil » (les versions anciennes d'iOS disent « Ajouter à l'écran d'accueil »)."],
    ["Ordinateur (Edge, Chrome)", "Ouvrir l'adresse, puis cliquer sur l'icône d'installation dans la barre d'adresse, ou passer par le menu du navigateur : « Installer ce site en tant qu'application »."],
    ["Sans installation", "L'adresse fonctionne comme un site ordinaire, hors ligne compris une fois la page visitée. L'installation ajoute l'icône et l'ouverture en plein écran, sans barre d'adresse."],
  ], [1, 3]),
  B.paragraphe("Le bouton « Installer » de l'accueil et l'entrée « Installer l'application » des options de l'application mènent au même résultat, quand le navigateur le permet.", B.SUIT_TABLE),

  B.titre1("4. Mettre l'application à jour"),
  B.paragraphe("À faire après chaque changement sur le site (texte, offre, tarif, article) et après chaque changement de l'application elle-même. Le plus simple est de confier cette mise à jour à ton assistant IA, en lui donnant ce guide. À la main, une seule commande enchaîne tout, à lancer depuis le dossier du projet :"),
  B.commande("python -I -X utf8 outils/mettre-a-jour.py"),
  B.paragraphe("Compte " + DUREE_MISE_A_JOUR + ", Node.js et Python installés. La commande s'arrête d'elle-même à la première vérification qui échoue et laisse alors le paquet précédent en place. Les vérifications navigateur demandent les navigateurs de test de Playwright : ils sont installés sur le poste où l'application a été construite ; ailleurs, seule l'option --rapide tourne sans installation supplémentaire."),
  B.legende("Tableau 4 — Ce que fait la commande"),
  B.tableau(["Étape", "Action"], [
    ["1. Relire le site", "Retélécharge les 34 pages et régénère le contenu de l'application."],
    ["2. Contrôler", "Vérifie que la génération est complète et que les trois outils donnent, sur " + N_PARITE + " cas, les mêmes résultats que le site."],
    ["3. Tester", "Ouvre l'application dans des navigateurs de test (moteur de Chrome, moteur de Safari), en téléphone et en grand écran, hors ligne comprise : " + nControles + " contrôles."],
    ["4. Empaqueter", "Date l'adresse des fichiers, fabrique thinkup-appli-deploy.zip et le compare au paquet précédent : identique, il n'y a rien à remettre en ligne."],
  ], [1, 3]),
  B.paragraphe("L'option --rapide passe l'étape 3. À réserver à un essai : ne mets pas en ligne un paquet vérifié seulement ainsi.", B.SUIT_TABLE),
  B.paragraphe("Un fichier au contenu inchangé garde la même adresse : les applications déjà installées ne retéléchargent que ce qui a changé, et la note de l'application (« Contenu du site mis à jour le… ») n'avance que si le site a changé."),
  B.paragraphe("Remets ensuite le paquet en ligne : supprime d'abord le contenu du dossier appli/ sur le serveur, il ne contient que des fichiers venus du paquet, puis dépose et extrais le nouveau comme en section 2. Le temps de l'opération, quelques minutes, un visiteur qui a déjà l'application continue avec la copie rangée dans son appareil ; un nouveau visiteur peut trouver la page absente."),
  B.paragraphe("Les visiteurs qui ont l'application ont la nouvelle version à leur ouverture suivante : à chaque ouverture, l'application relit sa page sur le serveur. L'empaquetage change aussi l'adresse des fichiers modifiés, car ton hébergeur garde un an les fichiers en cache sans les revérifier. Une image ou un document remplacé sous le même nom apparaît à l'ouverture d'après."),
  B.paragraphe("Dernier geste, après chaque remise en ligne : vide le cache du réseau de diffusion de l'hébergeur, dans hPanel → Performance → CDN → Flush cache. Sans cela, un visiteur qui découvre l'application peut encore recevoir l'ancienne page d'entrée une fois : ce cache garde les pages plusieurs jours (constaté le " + DATE + ")."),
  B.legende("Tableau 5 — Où intervenir selon ce que tu veux changer"),
  B.tableau(["Tu veux changer…", "Où"], [
    ["Un texte, un chiffre, une offre, un article, une image, un document", "Sur le site, puis lancer la mise à jour."],
    ["Un tarif de la boutique", "Le fichier boutique-config.js, à la racine du site, puis lancer la mise à jour. L'ordre et la présentation des offres restent ceux de la page Offres ; le prix s'affiche comme sur la boutique, hors taxes avec la TVA en sus quand elle s'applique."],
    ["Activer le paiement en ligne d'une offre", "Coller le lien de paiement (Qonto ou Stripe) dans paymentUrl de l'offre, dans ce même fichier, puis lancer la mise à jour : le bouton « Acheter » apparaît pour cette offre, la commande par e-mail reste en second choix."],
    ["Le nom, les questions ou les règles d'un outil", "Dans la page de l'outil sur le site. L'application exécute ce code tel quel."],
    ["L'apparence de l'application", "Le fichier appli/css/app.css pour le style, le dossier appli/js pour les écrans."],
    ["Le démarrage, le stockage hors ligne, la page « hors ligne »", "Le fichier appli/sw.js. Toute correction de ce fichier change la version de l'application : les appareils installés changent de stockage à l'ouverture suivante, l'ancien service worker est remplacé partout."],
    ["Les icônes de l'application", "Le script outils/generer-icones.py les dessine à partir du favicon du site. Le relancer, puis lancer la mise à jour. Un appareil où l'application est déjà installée peut garder l'ancienne icône."],
    ["Les pages de lecture, l'accueil, les textes du site", "Nulle part dans l'application : ils viennent tous du site. Les fichiers générés (js/donnees.js, js/contenu.js, js/pages.js, fichiers.json) sont réécrits à chaque mise à jour : ne pas les modifier à la main."],
  ], [1, 2]),

  B.titre1("5. Ce qui est vérifié, ce qui ne l'est pas"),
  B.legende("Tableau 6 — Vérifié le " + DATE),
  B.tableau(["Point", "Résultat"], [
    ["Écrans et parcours (moteur de Chrome et Edge), téléphone et grand écran", B.typo(nb(N_CHROMIUM) + " contrôles automatiques, aucune anomalie.")],
    ["Écrans, outils, tarifs, thème (moteur de Safari)", B.typo(nb(N_WEBKIT) + " contrôles, aucune anomalie. Le mode hors ligne ne se teste pas sur ce navigateur de test : sans réseau, il coupe toute demande avant le service worker.")],
    ["Résultats des trois outils comparés au site", N_PARITE + " cas comparés, identiques."],
    ["Hors ligne, installation dans un sous-dossier", "Vérifiés sur le moteur de Chrome et Edge, documents téléchargeables compris : lecture simple, lecture par morceaux, ouverture dans un autre onglet, bouton de téléchargement."],
    ["Mise à jour publiée après une première visite", "Vérifiée sur le moteur de Chrome et Edge, avec le cache de l'hébergeur simulé : article modifié, document remplacé sous le même nom, document nouveau, service worker corrigé ; le visiteur de retour comme le nouveau visiteur obtiennent le nouveau contenu, hors ligne compris, et l'ancien stockage est retiré."],
    ["Installation reconnue par le navigateur", "Oui le " + DATE + ", sur le navigateur de test de Chrome, avec les fichiers définitifs : manifeste, icônes et service worker, aucune réserve. Ce verdict vaut pour ce navigateur de test, pas pour un appareil réel (tableau 7)."],
    ["Mesures sur ordinateur (Lighthouse, l'outil de Google)", "Performance " + PHARES.ordinateur[0] + "/100, accessibilité " + PHARES.ordinateur[1] + "/100, bonnes pratiques " + PHARES.ordinateur[2] + "/100. Mesurées le 26 novembre 2026, sur une version antérieure aux changements du 27 novembre et du " + DATE + "."],
    ["Mesures en téléphone bridé (Lighthouse)", PHARES.telephone + "/100 sur un poste de test qui reçoit les fichiers sans compression. Ton hébergeur les compresse (vérifié le " + DATE + ") : le chiffre réel devrait être meilleur."],
  ], [1, 1]),
  B.legende("Tableau 7 — Ce qui reste à vérifier"),
  B.tableau(["Point", "Comment"], [
    ["Installation et mode hors ligne sur un téléphone réel", "Suivre la section 3 sur ton téléphone, couper le réseau, rouvrir."],
    ["Envoi réel du formulaire depuis l'application en ligne", "T'envoyer un message par l'onglet Contact une fois en ligne."],
    ["Extraction de l'archive par le gestionnaire de fichiers", "Première mise en ligne : regarder les étapes 4 à 6 de la section 2."],
    ["Règle de cache de la page d'entrée chez l'hébergeur", "Le fichier .htaccess demande que la page d'entrée soit revérifiée à chaque demande. Après la mise en ligne, demander à ton assistant de contrôler les en-têtes de l'adresse /appli/ ; si l'hébergeur ne la respecte pas, vider son cache après chaque mise à jour (section 4) suffit."],
    ["Mise à jour sur le vrai hébergeur", "Le parcours est vérifié avec le cache de l'hébergeur simulé d'après les en-têtes relevés le " + DATE + ". À refaire une fois en ligne : publier une mise à jour, rouvrir l'application, vérifier le nouveau contenu."],
    ["Firefox", "Non testé : ce navigateur n'est pas installé sur le poste de test."],
  ], [1, 1]),

  B.titre1("6. Choix faits par défaut"),
  B.paragraphe("Rien ne t'a été demandé pendant la construction : chaque choix ci-dessous est donc retenu par défaut et modifiable. L'alternative indique ce qu'elle coûte."),
  B.legende("Tableau 8 — Choix retenus et alternatives"),
  B.tableau(["Choix retenu", "Alternative"], [
    ["Application web installable, sans passer par les boutiques d'applications", "Une application native impose un compte développeur (Apple : 99 USD par an ; Google : 25 USD une fois — tarifs relevés le " + DATE_TARIFS + ") et le délai de validation des boutiques."],
    ["Adresse think-up.fr/appli/", "Un autre sous-dossier : rien à changer dans l'application. Un sous-domaine (appli.think-up.fr) : même application, sous-domaine à créer et à rattacher au dossier."],
    ["Aucune mesure d'audience", "En ajouter une : le site utilise Microsoft Clarity et Google Analytics 4, avec le consentement du visiteur. Les reprendre imposerait la bannière de consentement dans l'application et une politique de confidentialité mise à jour."],
    ["Thème clair à l'ouverture ; thème sombre ou réglage de l'appareil au choix dans les options", "Thème sombre à l'ouverture, ou réglage de l'appareil comme sur le site : sombre d'emblée sur un appareil réglé ainsi."],
    ["Nom de marque en texte dans la barre", "Le logotype dessiné du site, illisible à la taille d'une barre."],
    ["Simulateur de retour sur investissement ajouté aux trois outils du site", "Le retirer : il tient dans un seul écran."],
    ["Pages de l'application non référencées par les moteurs de recherche", "Les référencer : elles feraient concurrence aux pages du site."],
  ], [1, 1]),

  B.titre1("7. Écarts relevés sur le site"),
  B.paragraphe("Vérifiés sur la version du site du " + DATE + ". Ils concernent le site lui-même : l'application en tient compte, elle ne les corrige pas."),
  ...B.liste("ecarts", [
    [{ t: "Positionnement.", gras: true }, { t: " L'accueil et la page Offres présentent « Un outil livré, une équipe formée » (30 jours) comme offre principale. La boutique présente encore trois offres en séquence : Atelier, Diagnostic à 6 900 € HT, Pilotage « 90 jours jusqu'au ROI mesuré ». L'application suit la page Offres et lit les tarifs dans boutique-config.js." }],
    [{ t: "Auto-diagnostic.", gras: true }, { t: " La page annonce « 7 questions » et en pose 8 : la dernière, l'effectif, sert au calcul. L'application n'affiche pas ce nombre." }],
    [{ t: "Article « Calculer le ROI de l'IA avant d'investir ».", gras: true }, { t: " Avec ses propres chiffres, le retour de la première année vaut 80 % (et non 79 %) et celui de la deuxième 880 % (et non 780 %) ; le texte parle de 52 semaines, l'exemple en utilise 48. Le simulateur applique la formule : il affiche 80 % et 880 % pour l'exemple de l'article." }],
    [{ t: "Conditions générales de vente.", gras: true }, { t: " La page des CGV renvoie à une version datée (cgv-2026-11-20.html) absente du plan de site. L'application la reprend automatiquement." }],
    [{ t: "Politique de confidentialité.", gras: true }, { t: " Elle décrit la mesure d'audience du site (Microsoft Clarity, Google Analytics 4, chargés avec le consentement du visiteur) et ne dit rien de l'application, qui n'en comporte aucun. Une phrase sur le site suffirait ; l'application la reprendrait à la mise à jour suivante." }],
    [{ t: "Mention « Paiement 100 % sécurisé ».", gras: true }, { t: " La page Boutique du site l'affiche, et l'application la reprend, alors qu'aucun lien de paiement n'est configuré (paymentUrl vide dans boutique-config.js) : la commande se fait par e-mail. À corriger sur le site : supprimer la mention, ou activer le paiement." }],
    [{ t: "Cache du réseau de diffusion du site.", gras: true }, { t: " Le " + DATE + ", la page d'accueil de think-up.fr était servie depuis une copie de plus de huit jours. Après chaque publication sur le site, vide ce cache (hPanel → Performance → CDN → Flush cache), sinon les visiteurs risquent de voir l'ancienne page pendant plusieurs jours. Non vérifié : le délai réel après une publication." }],
  ]),
];

const doc = new Document({
  creator: "Think'UP",
  title: "Think'UP — Guide d'installation et d'entretien de l'application",
  styles: B.STYLES,
  numbering: { config: [B.numeroListe("mise-en-ligne"), B.numeroListe("ecarts")] },
  sections: [{
    properties: { page: B.PAGE },
    headers: { default: B.enTete("Think'UP — Application · Guide") },
    footers: { default: B.piedDePage() },
    children: enfants,
  }],
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync(SORTIE, buffer);
  console.log("Écrit : " + SORTIE + " (" + Math.round(buffer.length / 1024) + " Ko)");
});
