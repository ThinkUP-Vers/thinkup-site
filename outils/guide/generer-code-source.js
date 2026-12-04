// Think'UP — code source du programme : génération du document Word d'archive.
//
//   npm --prefix outils/guide install      # une seule fois : range la bibliothèque docx dans outils/guide
//   node outils/guide/generer-code-source.js
//
// Écrit « ThinkUP-Appli-Code-source.docx » à la racine du projet : page de garde, sommaire,
// inventaire, puis le texte intégral des fichiers écrits à la main (application, outils, tests).
// Ne sont pas reproduits : les fichiers issus du site (js/donnees.js, contenu.js, pages.js),
// régénérés à chaque mise à jour, et les images et documents, qui ne sont pas du texte.
// Les chiffres qui décrivent le dossier appli/ (version, pages, images, documents) sont lus dans
// les fichiers ; le nombre de contrôles et sa date viennent de tests/journal-mise-a-jour.log.
// Un fichier ajouté à appli/ sans être reproduit ni classé arrête la génération.
//
// Après génération, appliquer les deux scripts du module Word (pieds de page, sommaire) :
//   fix_footer_fields.py <docx>   puis   add_toc_placeholders.py <docx> --entries '<numéros de page>'
// Le mode --auto du second script numérote au voisinage : les numéros justes se mesurent sur un
// rendu du document, et Word les recalcule de lui-même à l'ouverture.

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const vm = require("vm");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, AlignmentType, HeadingLevel,
  WidthType, BorderStyle, ShadingType, TableLayoutType, SectionType, NumberFormat, TableOfContents,
} = require("docx");
const B = require("./briques");

const RACINE = path.resolve(__dirname, "..", "..");
const SORTIE = path.resolve(RACINE, "ThinkUP-Appli-Code-source.docx");
const DATE = "4 décembre 2026";                    // date d'établissement du document
const DATE_CONTROLES = "3 décembre 2026";          // dernière chaîne complète de vérification (tests/journal-mise-a-jour.log)
const MONO = "Courier New";               // chasse fixe, présente sur Windows, macOS et Linux : le document voyage
const TAILLE_CODE = 15;                   // 7,5 pt : environ 95 signes par ligne

// ── Fichiers reproduits, dans l'ordre du document ─────────────────────────────
const GROUPES = [
  {
    chapitre: "3. Application — dossier appli/", court: "Tableau 2 — Application (appli/)",
    fichiers: [
      ["appli/index.html", "Page d'entrée : coque de l'application (barre, onglets, icônes), écran d'accueil, chargement des scripts."],
      ["appli/sw.js", "Service worker : range les fichiers dans l'appareil, les sert hors ligne, prend les mises à jour."],
      ["appli/manifest.webmanifest", "Fiche d'installation : nom, icônes, couleurs, raccourcis."],
      ["appli/.htaccess", "Réglages du dossier sur l'hébergement : types de fichiers, cache de la page d'entrée."],
      ["appli/css/app.css", "Feuille de style de l'application : mise en page, thèmes clair et sombre."],
      ["appli/js/app.js", "Démarrage : déclaration des écrans, mise en route, enregistrement du service worker."],
      ["appli/js/noyau.js", "Noyau : utilitaires, stockage des réponses, thème, navigation, coque et menu d'options."],
      ["appli/js/moteurs.js", "Moteurs de calcul des outils : le code même du site, chargé et exécuté tel quel."],
      ["appli/js/lecteur.js", "Lecteur des pages du site (articles, méthode, pages légales) dans l'application."],
      ["appli/js/vues.js", "Écrans de contenu : accueil, offres, ressources, blog, contact, lecture des pages."],
      ["appli/js/vues-outils.js", "Écrans des quatre outils et de « Mes résultats »."],
      ["appli/fichiers.json", "Inventaire des images et documents à ranger hors ligne (généré par la synchronisation)."],
    ],
  },
  {
    chapitre: "4. Outils — dossier outils/", court: "Tableau 3 — Outils (outils/)",
    fichiers: [
      ["outils/mettre-a-jour.py", "La commande unique : relire le site, régénérer, contrôler, tester, empaqueter."],
      ["outils/synchroniser.mjs", "Relit le site et régénère le contenu de l'application."],
      ["outils/controle-generation.mjs", "Contrôle que le contenu généré est complet et cohérent."],
      ["outils/empaqueter.py", "Date l'adresse des fichiers et fabrique le paquet de mise en ligne."],
      ["outils/serveur-local.py", "Serveur local de contrôle, avec en option le cache d'un hébergeur."],
      ["outils/generer-icones.py", "Dessine les icônes de l'application à partir du logo du site."],
      ["outils/apercu-pages.mjs", "Aperçu structurel des pages du site : titres, éléments interactifs."],
      ["outils/guide/briques.js", "Mise en page commune aux documents Word du projet."],
      ["outils/guide/generer-guide.js", "Génère ThinkUP-Appli-Guide.docx."],
      ["outils/guide/generer-presentation.js", "Génère ThinkUP-Appli-Presentation.docx."],
      ["outils/guide/generer-code-source.js", "Génère ce document."],
      ["outils/guide/package.json", "Déclare la bibliothèque Word utilisée (docx 9.7.1)."],
      ["outils/guide/package-lock.json", "Verrouille les versions de cette bibliothèque et de ses dépendances."],
    ],
  },
  {
    chapitre: "5. Tests — dossier tests/", court: "Tableau 4 — Tests (tests/)",
    fichiers: [
      ["tests/e2e.py", "Tests de bout en bout : 1 065 contrôles dans le moteur de Chrome et Edge."],
      ["tests/navigateurs.py", "Contrôles allégés sur le moteur de Safari (et Firefox s'il est installé) : 292 vérifications."],
      ["tests/parite-outils.mjs", "Compare trois outils (Indice Iceberg, IA Act, RGPD) au site : 432 776 comparaisons."],
      ["tests/lighthouse.mjs", "Mesures de performance, d'accessibilité et de bonnes pratiques (Lighthouse)."],
      ["tests/lcp.mjs", "Lit le rapport Lighthouse : quel élément pèse le plus sur le premier écran, et où part le temps."],
    ],
  },
];

for (const groupe of GROUPES) {
  for (const f of groupe.fichiers) {
    const octets = fs.readFileSync(path.join(RACINE, f[0]));
    const texte = octets.toString("utf8");
    const lignes = texte.split("\n");
    f[2] = { octets: octets.length, lignes: lignes.length - (lignes[lignes.length - 1] === "" ? 1 : 0), empreinte: crypto.createHash("sha256").update(octets).digest("hex").slice(0, 10), texte };
  }
}
const TOUS = GROUPES.flatMap((g) => g.fichiers);
const NB_FICHIERS = TOUS.length;
const NB_LIGNES = TOUS.reduce((s, f) => s + f[2].lignes, 0);
const NB_OCTETS = TOUS.reduce((s, f) => s + f[2].octets, 0);
const EMPREINTE_GENERALE = crypto.createHash("sha256").update(TOUS.map((f) => f[2].empreinte + "  " + f[0] + "\n").join("")).digest("hex").slice(0, 16);

// ── Ce que le dossier appli/ contient en plus, classé (jamais écrit en dur) ──────
const VERSION = crypto.createHash("sha1")   // même calcul qu'outils/empaqueter.py : nom du stockage hors ligne
  .update(fs.readFileSync(path.join(RACINE, "appli/js/app.js"))).update(fs.readFileSync(path.join(RACINE, "appli/sw.js"))).digest("hex").slice(0, 10);
const VERSION_DATEE = (/js\/app\.js\?v=([0-9a-f]{10})/.exec(fs.readFileSync(path.join(RACINE, "appli/index.html"), "utf8")) || [])[1];
if (VERSION_DATEE !== VERSION) throw new Error("js/app.js est daté « " + VERSION_DATEE + " » dans appli/index.html, mais vaut « " + VERSION + " » : lancer la mise à jour avant de générer le document.");
const marcher = (dossier) => fs.readdirSync(path.join(RACINE, dossier), { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? marcher(dossier + "/" + e.name) : [dossier + "/" + e.name]);
const reproduits = new Set(TOUS.map((f) => f[0]));
const complement = marcher("appli").filter((p) => !reproduits.has(p)).sort();
const REGENERES = complement.filter((p) => /^appli\/js\/(donnees|contenu|pages)\.js$/.test(p));
const IMAGES = complement.filter((p) => /\.(png|jpe?g|webp|gif|svg)$/i.test(p));
const DOCUMENTS = complement.filter((p) => /\.pdf$/i.test(p));
const inconnus = complement.filter((p) => REGENERES.indexOf(p) < 0 && IMAGES.indexOf(p) < 0 && DOCUMENTS.indexOf(p) < 0);
if (inconnus.length) throw new Error("Ni reproduits, ni classés dans appli/ : " + inconnus.join(", "));
const ICONES = IMAGES.filter((p) => /\/icone-/.test(p)).length;
const contextes = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(RACINE, "appli/js/contenu.js"), "utf8"), contextes);
const NB_PAGES = Object.keys(contextes.window.TU_CONTENU.pages).length + contextes.window.TU_CONTENU.lecture.length;
const DOCX = require("./package.json").dependencies.docx;

// ── Page de garde : recette R1 (paragraphe pur, aligné à gauche), palette DM-1 ──
// Fonctions de calcul imposées par le guide de design du module Word.
function splitTitleLines(title, charsPerLine) {
  if (title.length <= charsPerLine) return [title];
  const breakAfter = new Set([...'\uff0c\u3002\u3001\uff1b\uff1a\uff01\uff1f', ...'\u7684\u4e0e\u548c\u53ca\u4e4b\u5728\u4e8e\u4e3a', ...'-_\u2014\u2013\u00b7/', ...' \t']);
  const lines = [];
  let remaining = title;
  while (remaining.length > charsPerLine) {
    let breakAt = -1;
    for (let i = charsPerLine; i >= Math.floor(charsPerLine * 0.6); i--) {
      if (i < remaining.length && breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
    }
    if (breakAt === -1) {
      const limit = Math.min(remaining.length, Math.ceil(charsPerLine * 1.3));
      for (let i = charsPerLine + 1; i < limit; i++) {
        if (breakAfter.has(remaining[i - 1])) { breakAt = i; break; }
      }
    }
    if (breakAt === -1) breakAt = charsPerLine;
    lines.push(remaining.slice(0, breakAt).trim());
    remaining = remaining.slice(breakAt).trim();
  }
  if (remaining) lines.push(remaining);
  if (lines.length > 1 && lines[lines.length - 1].length <= 2) {
    const last = lines.pop();
    lines[lines.length - 1] += last;
  }
  return lines;
}
function calcTitleLayout(title, maxWidthTwips, preferredPt = 40, minPt = 24) {
  const charsPerLine = (pt) => Math.floor(maxWidthTwips / (pt * 20));
  let titlePt = preferredPt;
  let lines;
  while (titlePt >= minPt) {
    const cpl = charsPerLine(titlePt);
    if (cpl < 2) { titlePt -= 2; continue; }
    lines = splitTitleLines(title, cpl);
    if (lines.length <= 3) break;
    titlePt -= 2;
  }
  if (!lines || lines.length > 3) { lines = splitTitleLines(title, charsPerLine(minPt)); titlePt = minPt; }
  return { titlePt, titleLines: lines };
}
function calcCoverSpacing(params) {
  const { titleLineCount = 1, titlePt = 36, hasSubtitle = false, hasEnglishLabel = false, metaLineCount = 0, fixedHeight = 800, pageHeight = 16838, marginTop = 0, marginBottom = 0 } = params;
  const usableHeight = pageHeight - marginTop - marginBottom - 1200;
  const contentHeight = titleLineCount * (titlePt * 23 + 200) + (hasSubtitle ? 12 * 23 + 600 : 0) + (hasEnglishLabel ? 9 * 23 + 600 : 0) +
    metaLineCount * (10 * 23 + 100) + fixedHeight + 3 * 300;
  const safeRemaining = Math.max(usableHeight - contentHeight, 400);
  const rawTop = Math.floor(safeRemaining * 0.45);
  const rawBottom = Math.floor(safeRemaining * 0.45);
  const bottomSpacing = Math.max(rawBottom, 800);
  const topSpacing = Math.max(rawTop - Math.max(0, 800 - rawBottom), 400);
  return { topSpacing, midSpacing: Math.max(safeRemaining - topSpacing - bottomSpacing, 0), bottomSpacing };
}
const NB = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const noBorders = { top: NB, bottom: NB, left: NB, right: NB };
const allNoBorders = { top: NB, bottom: NB, left: NB, right: NB, insideHorizontal: NB, insideVertical: NB };
function buildCoverR1(config) {
  const P = config.palette;
  const padL = 1200, padR = 800;
  const availableWidth = 11906 - padL - padR - 300;
  const { titlePt, titleLines } = calcTitleLayout(config.title, availableWidth, 40, 24);
  const titleSize = titlePt * 2;
  const spacing = calcCoverSpacing({ titleLineCount: titleLines.length, titlePt, hasSubtitle: !!config.subtitle, hasEnglishLabel: !!config.englishLabel, metaLineCount: (config.metaLines || []).length, fixedHeight: 400 });
  const accentLeft = { style: BorderStyle.SINGLE, size: 8, color: P.accent, space: 12 };
  const children = [];
  children.push(new Paragraph({ spacing: { before: spacing.topSpacing } }));
  if (config.englishLabel) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 500 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: P.accent, space: 8 } },
      children: [new TextRun({ text: config.englishLabel.split("").join("  "), size: 18, color: P.accent, font: B.POLICE, characterSpacing: 40 })],
    }));
  }
  for (let i = 0; i < titleLines.length; i++) {
    children.push(new Paragraph({
      indent: { left: padL },
      spacing: { after: i < titleLines.length - 1 ? 100 : 300, line: Math.ceil(titlePt * 23), lineRule: "atLeast" },
      children: [new TextRun({ text: titleLines[i], size: titleSize, bold: true, color: P.titleColor, font: B.POLICE })],
    }));
  }
  if (config.subtitle) {
    children.push(new Paragraph({
      indent: { left: padL, right: padR }, spacing: { after: 800, line: 312 },
      children: [new TextRun({ text: config.subtitle, size: 24, color: P.subtitleColor, font: B.POLICE })],
    }));
  }
  for (const line of (config.metaLines || [])) {
    children.push(new Paragraph({
      indent: { left: padL + 200, right: padR }, spacing: { after: 80, line: 312 }, border: { left: accentLeft },
      children: [new TextRun({ text: line, size: 24, color: P.metaColor, font: B.POLICE })],
    }));
  }
  children.push(new Paragraph({ spacing: { before: spacing.bottomSpacing } }));
  children.push(new Paragraph({
    indent: { left: padL, right: padR },
    border: { top: { style: BorderStyle.SINGLE, size: 2, color: P.accent, space: 8 } },
    spacing: { before: 200 },
    children: [
      new TextRun({ text: config.footerLeft || "", size: 16, color: P.footerColor, font: B.POLICE }),
      new TextRun({ text: "                                        " }),
      new TextRun({ text: config.footerRight || "", size: 16, color: P.footerColor, font: B.POLICE }),
    ],
  }));
  return [new Table({
    width: { size: 100, type: WidthType.PERCENTAGE }, layout: TableLayoutType.FIXED, borders: allNoBorders,
    rows: [new TableRow({ height: { value: 16838, rule: "exact" }, children: [new TableCell({ shading: { type: ShadingType.CLEAR, fill: P.bg }, borders: noBorders, children })] })],
  })];
}

// ── Briques propres au listing ────────────────────────────────────────────────
function titre2(t, options) {
  return new Paragraph(Object.assign({ heading: HeadingLevel.HEADING_2, keepNext: true, children: [B.texte(t, { bold: true, size: 24, font: MONO })] }, options || {}));
}
function ligne(t, options) {
  // Une ligne de code, telle quelle. Les lignes trop longues reviennent à la ligne en retrait :
  // on distingue ainsi la suite d'une ligne d'une nouvelle ligne. Une ligne vide garde sa hauteur.
  const nud = t === "" ? "\u00a0" : t;
  return new Paragraph(Object.assign({
    spacing: { before: 0, after: 0, line: B.LIGNE }, indent: { left: 284, hanging: 170 }, wordWrap: false,
    border: { left: { style: BorderStyle.SINGLE, size: 6, color: "D0D8D4", space: 8 } },
    children: [new TextRun({ text: nud, font: MONO, size: TAILLE_CODE, color: "1A1A1A" })],
  }, options || {}));
}
const LARGEURS = [4.05, 2.6, 0.9, 1.34];   // le chemin le plus long tient sur une ligne (37 signes)
function tableauInventaire(entetes, lignes) {
  // Même dessin que B.tableau ; chemin et empreinte en chasse fixe, nombre de lignes aligné à droite.
  const total = LARGEURS.reduce((s, l) => s + l, 0);
  const largeur = B.PAGE.size.width - B.PAGE.margin.left - B.PAGE.margin.right;
  let reste = largeur;
  const colonnes = LARGEURS.map((l, i) => { const taille = i === LARGEURS.length - 1 ? reste : Math.round(largeur * l / total); reste -= taille; return taille; });
  const fixe = [true, false, false, true];
  const cellule = (contenu, enTete, i) => new TableCell({
    margins: { top: 50, bottom: 50, left: 100, right: 100 }, width: { size: colonnes[i], type: WidthType.DXA },
    shading: enTete ? { type: ShadingType.CLEAR, fill: "DCE7E3", color: "auto" } : undefined,
    children: [new Paragraph(Object.assign({ spacing: { before: 0, after: 0, line: B.LIGNE } }, i === 2 ? { alignment: AlignmentType.RIGHT } : {},
      { children: [B.texte(contenu, { bold: enTete, size: fixe[i] && !enTete ? 17 : 19, font: fixe[i] && !enTete ? MONO : B.POLICE })] }))],
  });
  return new Table({
    width: { size: largeur, type: WidthType.DXA }, columnWidths: colonnes, layout: TableLayoutType.FIXED,
    borders: { top: { style: BorderStyle.SINGLE, size: 6, color: "8FA8A1" }, bottom: { style: BorderStyle.SINGLE, size: 6, color: "8FA8A1" }, left: NB, right: NB, insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: "D0D8D4" }, insideVertical: NB },
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: entetes.map((h, i) => cellule(h, true, i)) }),
      ...lignes.map((l) => new TableRow({ cantSplit: true, children: l.map((c, i) => cellule(c, false, i)) })),
    ],
  });
}
const nb = (n) => B.typo(String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " "));   // 1 065, en espace insécable
const enToutesLettres = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize"];
const gras = (t) => [{ t, gras: true }];

// ── Corps du document ─────────────────────────────────────────────────────────
const NB_PAR_GROUPE = GROUPES.map((g) => enToutesLettres[g.fichiers.length]);
const NB_CONTROLES = "1 357";   // tests/e2e.py (1 065) + tests/navigateurs.py (292), voir tests/journal-mise-a-jour.log
const enfants = [
  B.titre1("1. Ce que contient ce document"),
  B.paragraphe("Ce document rassemble le programme entier de l'application Think'UP, reproduit à l'identique : " + nb(NB_FICHIERS) + " fichiers, " + nb(NB_LIGNES) + " lignes, tels qu'ils se trouvent dans le dossier du projet au " + DATE + ". Il est fait pour être conservé et transmis : à un autre prestataire, à un autre outil, ou relu plus tard."),
  B.paragraphe("Le code ne se lit pas comme un rapport. Chaque ligne est une instruction destinée à la machine ; les commentaires, c'est-à-dire les passages qui commencent par //, /*, # ou <!--, sont les seuls écrits pour un lecteur. Pour comprendre ce que fait l'application, lire ThinkUP-Appli-Presentation.docx ; pour l'installer, la mettre à jour et la réparer, lire ThinkUP-Appli-Guide.docx. Ce document est la pièce d'archive : il dit ce qui a été construit et permet de le reconstruire (chapitre 6)."),
  B.legende("Tableau 1 — Ce que reproduit ce document"),
  B.tableau(["", "Contenu"], [
    [gras("Reproduit à l'identique"), nb(NB_FICHIERS) + " fichiers texte : l'application (" + NB_PAR_GROUPE[0] + "), les outils (" + NB_PAR_GROUPE[1] + "), les tests (" + NB_PAR_GROUPE[2] + "). Chapitres 3 à 5."],
    [gras("Non reproduit, régénéré par une commande"), enToutesLettres[REGENERES.length] + " fichiers issus du site (" + REGENERES.map((p) => p.replace("appli/", "")).join(", ") + ") : le texte des " + nb(NB_PAGES) + " pages de think-up.fr et les règles de ses trois outils (Indice Iceberg, IA Act, RGPD). outils/synchroniser.mjs les réécrit à chaque mise à jour ; ils appartiennent au site, pas au programme."],
    [gras("Non reproduit, non textuel"), enToutesLettres[IMAGES.length] + " images (" + enToutesLettres[ICONES] + " icônes, " + enToutesLettres[IMAGES.length - ICONES] + " portraits) et " + enToutesLettres[DOCUMENTS.length] + " documents PDF : ils sont dans le paquet de mise en ligne et dans l'archive des sources."],
    [gras("Non reproduit, tierce partie"), "La bibliothèque docx " + DOCX + ", qui sert aux trois documents Word : elle se réinstalle par une commande (chapitre 6)."],
  ], [1, 3]),
  B.paragraphe("Chaque fichier du chapitre 2 porte les dix premiers signes de son empreinte SHA-256. Une empreinte est une signature numérique : deux fichiers identiques ont toujours la même, un seul caractère changé la change. On peut ainsi vérifier qu'une copie du programme est bien celle-ci.", B.SUIT_TABLE),
  B.paragraphe("Le dossier appli/ du chapitre 3 est celui qui a passé les " + NB_CONTROLES + " contrôles du " + DATE_CONTROLES + " et donné le paquet de mise en ligne version " + VERSION + ", fabriqué par les outils du chapitre 4 au moyen des tests du chapitre 5."),

  B.titre1("2. Inventaire des fichiers", { pageBreakBefore: true }),
  B.paragraphe("Trois tableaux, un par dossier. Le rôle de chaque fichier tient en une ligne ; son texte intégral suit aux chapitres 3 à 5, où chaque fichier commence en haut d'une page."),
];
for (const groupe of GROUPES) {
  enfants.push(B.legende(groupe.court));
  enfants.push(tableauInventaire(["Fichier", "Rôle", "Lignes", "Empreinte"], groupe.fichiers.map((f) => [f[0], f[1], nb(f[2].lignes), f[2].empreinte])));
}
for (const groupe of GROUPES) {
  enfants.push(B.titre1(groupe.chapitre, { pageBreakBefore: true }));
  groupe.fichiers.forEach(([chemin, role, f], i) => {
    enfants.push(titre2(chemin, i > 0 ? { pageBreakBefore: true } : { pageBreakBefore: false }));   // le titre du chapitre ouvre déjà la page du premier fichier
    enfants.push(B.paragraphe("", { keepNext: true, spacing: { before: 0, after: 160, line: B.LIGNE }, children: [B.texte(role + " ", { size: 20, color: B.GRIS }), B.texte(nb(f.lignes) + " lignes · " + nb(f.octets) + " octets · empreinte " + f.empreinte + ".", { size: 20, color: B.GRIS, font: MONO })] }));
    for (const l of f.texte.split("\n").slice(0, f.lignes)) enfants.push(ligne(l));
  });
}
const TITRE_LONG = "Think'UP — Application · Code source";
const STYLES = {
  default: B.STYLES.default,
  paragraphStyles: [...B.STYLES.paragraphStyles, {
    id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true,
    run: { font: MONO, size: 24, bold: true, color: B.ENCRE },
    paragraph: { spacing: { before: 0, after: 120, line: B.LIGNE }, keepNext: true, outlineLevel: 1 },
  }],
};

const doc = new Document({
  creator: "Think'UP", title: TITRE_LONG, styles: STYLES,
  numbering: { config: [B.numeroListe("reinstallation")] },
  sections: [
    {
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 0, bottom: 0, left: 0, right: 0 } } },
      children: buildCoverR1({
        title: "Code source",
        subtitle: "L'application Think'UP et ses outils, reproduits intégralement",
        englishLabel: "THINK'UP",
        metaLines: ["Version " + VERSION + " · " + DATE, nb(NB_FICHIERS) + " fichiers · " + nb(NB_LIGNES) + " lignes · " + nb(Math.round(NB_OCTETS / 1024)) + " Ko de texte", "Établi à la demande de Patrick Langlais"],
        footerLeft: "Think'UP — application", footerRight: "Document d'archive",
        palette: { bg: "162235", titleColor: "FFFFFF", subtitleColor: "B0B8C0", metaColor: "90989F", accent: "37DCF2", footerColor: "687078" },
      }),
    },
    {
      properties: { type: SectionType.NEXT_PAGE, page: { size: B.PAGE.size, margin: B.PAGE.margin, pageNumbers: { start: 1, formatType: NumberFormat.UPPER_ROMAN } } },
      headers: { default: B.enTete(TITRE_LONG) }, footers: { default: B.piedDePage() },
      children: [
        new Paragraph({ spacing: { before: 0, after: 60, line: B.LIGNE }, children: [B.texte("Sommaire", { bold: true, size: 40 })] }),
        new Paragraph({ spacing: { before: 0, after: 240, line: B.LIGNE }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "38665F", space: 6 } }, children: [B.texte("Sept chapitres, " + nb(NB_FICHIERS) + " fichiers", { size: 20, color: B.GRIS })] }),
        new TableOfContents("Sommaire", { hyperlink: true, headingStyleRange: "1-2" }),
        new Paragraph({ spacing: { before: 200 }, children: [B.texte("Sommaire généré automatiquement. Dans Word, un clic droit sur le sommaire puis « Mettre à jour les champs » rafraîchit les numéros de page.", { italics: true, size: 18, color: "888888" })] }),
      ],
    },
    {
      properties: { type: SectionType.NEXT_PAGE, page: { size: B.PAGE.size, margin: B.PAGE.margin, pageNumbers: { start: 1, formatType: NumberFormat.DECIMAL } } },
      headers: { default: B.enTete(TITRE_LONG) }, footers: { default: B.piedDePage() },
      children: [...enfants,
        B.titre1("6. Réinstaller et relancer le programme", { pageBreakBefore: true }),
        B.paragraphe("L'archive des sources (ThinkUP-Appli-Sources.zip) contient les mêmes fichiers, avec le dossier appli/ complet, images et documents compris, le compte rendu de la vérification du " + DATE_CONTROLES + " (tests/journal-mise-a-jour.log) et un fichier LISEZ-MOI.txt qui donne l'empreinte de chacun. Sur un nouvel ordinateur, dans l'ordre :"),
        ...B.liste("reinstallation", [
          "Installer Node.js et Python. Versions utilisées le " + DATE + " : Node 24.22.3, Python 3.14.10.",
          "Décompresser l'archive et ouvrir un terminal dans le dossier obtenu : toutes les commandes qui suivent s'y tapent, telles quelles.",
          "Installer les deux modules Python des tests : python -m pip install playwright pillow (versions utilisées : playwright 1.61.0, pillow 12.3.0), puis les navigateurs de test : python -m playwright install chromium webkit.",
          "Pour les documents Word seulement : npm --prefix outils/guide install (installe docx " + DOCX + " d'après package-lock.json).",
          "Relancer le programme : python -I -X utf8 outils/mettre-a-jour.py. Il relit le site, régénère le contenu, passe les " + NB_CONTROLES + " contrôles et fabrique le paquet de mise en ligne.",
        ]),
        B.paragraphe("La mise à jour lit le site en ligne : elle a donc besoin d'une connexion. Les mesures Lighthouse (tests/lighthouse.mjs) demandent en plus Lighthouse, installé par npm install -g lighthouse : elles ne font pas partie de la chaîne de mise à jour.", B.SUIT_TABLE),
        B.titre1("7. Empreinte générale"),
        B.paragraphe("L'empreinte générale des " + nb(NB_FICHIERS) + " fichiers, pris dans l'ordre du chapitre 2, vaut " + EMPREINTE_GENERALE + ". On la retrouve dans le fichier LISEZ-MOI.txt de l'archive des sources, avec la marche à suivre pour la vérifier : si elle coïncide, l'archive contient exactement les fichiers reproduits ici."),
      ],
    },
  ],
});

Packer.toBuffer(doc).then((buffer) => {
  fs.writeFileSync(SORTIE, buffer);
  console.log("Écrit : " + SORTIE + " (" + Math.round(buffer.length / 1024) + " Ko) — " + NB_FICHIERS + " fichiers, " + NB_LIGNES + " lignes, empreinte générale " + EMPREINTE_GENERALE);
});
