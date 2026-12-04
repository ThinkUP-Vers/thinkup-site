// Think'UP — briques communes aux documents Word du projet (guide, présentation de l'application).
//
// Mise en page : A4, Calibri, interligne 1,3, titres noirs, tableaux à filets, en-tête et numéro de page.

const {
  Paragraph, TextRun, Table, TableRow, TableCell, Header, Footer, PageNumber,
  AlignmentType, HeadingLevel, WidthType, BorderStyle, ShadingType, LevelFormat, TableLayoutType,
} = require("docx");

const POLICE = "Calibri";
const ENCRE = "000000";
const GRIS = "555555";
const LIGNE = 312;                       // interligne 1,3
const MARGES_CELLULE = { top: 60, bottom: 60, left: 120, right: 120 };
const SUIT_TABLE = { spacing: { before: 200, after: 120, line: LIGNE } };   // paragraphe qui suit un tableau

// ── Texte ────────────────────────────────────────────────────────────────────
function typo(t) {
  // Typographie française : espace insécable avant la ponctuation double et les unités, dans les nombres.
  return t.replace(/(\d) (?=\d{3}\b)/g, "$1\u00A0").replace(/ ([:;?%!»€])/g, "\u00A0$1").replace(/« /g, "«\u00A0");
}
function texte(valeur, options) {
  return new TextRun(Object.assign({ text: typo(valeur == null ? "" : String(valeur)), font: POLICE, size: 22, color: ENCRE }, options || {}));
}
function morceaux(contenu, options) {
  // Une phrase ou une cellule : texte seul, ou tableau de { t, gras }.
  if (!Array.isArray(contenu)) return [texte(contenu, options)];
  return contenu.map((m) => texte(m.t, Object.assign({ bold: !!m.gras }, options || {})));
}
function paragraphe(contenu, options) {
  return new Paragraph(Object.assign({ spacing: { before: 0, after: 120, line: LIGNE }, children: morceaux(contenu) }, options || {}));
}
function titre1(t, options) {
  // `pageBreakBefore` : le titre ouvre une nouvelle page (document découpé en pages d'un seul tenant).
  return new Paragraph(Object.assign({ heading: HeadingLevel.HEADING_1, keepNext: true, children: [texte(t, { bold: true, size: 32 })] }, options || {}));
}
function legende(t) {
  return new Paragraph(Object.assign({ keepNext: true, children: [texte(t, { bold: true, size: 21 })] }, SUIT_TABLE));
}
function liste(reference, elements, options) {
  // `serree` : liste de puces sans espace entre les éléments (les puces suffisent à séparer).
  const apres = options && options.serree ? 40 : 80;
  return elements.map((e) => new Paragraph({ numbering: { reference, level: 0 }, spacing: { before: 0, after: apres, line: LIGNE }, children: morceaux(e) }));
}
function numeroListe(reference) {
  return {
    reference,
    levels: [{ level: 0, format: LevelFormat.DECIMAL, text: "%1.", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 600, hanging: 360 } } } }],
  };
}
function numeroPuces(reference) {
  return {
    reference,
    levels: [{ level: 0, format: LevelFormat.BULLET, text: "\u2022", alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 600, hanging: 360 } } } }],
  };
}
function commande(t) {
  return new Paragraph({ spacing: { before: 160, after: 160, line: LIGNE }, indent: { left: 200, right: 200 },
    shading: { type: ShadingType.CLEAR, fill: "F1F3F2", color: "auto" }, children: [texte(t, { bold: true })] });
}

// ── Tableaux ────────────────────────────────────────────────────────────────
const sansBord = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
const filet = (couleur, epaisseur) => ({ style: BorderStyle.SINGLE, size: epaisseur, color: couleur });
function tableau(entetes, lignes, largeurs, options) {
  // `ensemble` : un tableau court reste sur une seule page — chaque ligne tient avec la suivante.
  // À réserver aux tableaux plus courts qu'une page.
  // Largeurs fixes, en twips (unité de Word) : données en pourcentage, elles ne sont pas respectées
  // par tous les traitements de texte, et les colonnes ressortent à peu près égales.
  const total = largeurs.reduce((s, l) => s + l, 0);
  const texte = PAGE.size.width - PAGE.margin.left - PAGE.margin.right;
  let reste = texte;
  const colonnes = largeurs.map((l, i) => {
    const taille = i === largeurs.length - 1 ? reste : Math.round(texte * l / total);
    reste -= taille;
    return taille;
  });
  const ensemble = !!(options && options.ensemble);
  const cellule = (contenu, enTete, i, tenir) => new TableCell({
    margins: MARGES_CELLULE,
    width: { size: colonnes[i], type: WidthType.DXA },
    shading: enTete ? { type: ShadingType.CLEAR, fill: "DCE7E3", color: "auto" } : undefined,
    children: [new Paragraph(Object.assign({ spacing: { before: 0, after: 0, line: LIGNE } }, tenir ? { keepNext: true } : {},
      { children: morceaux(contenu, { bold: enTete, size: 21 }) }))],
  });
  return new Table({
    width: { size: texte, type: WidthType.DXA },
    columnWidths: colonnes,
    layout: TableLayoutType.FIXED,
    borders: {
      top: filet("8FA8A1", 6), bottom: filet("8FA8A1", 6), left: sansBord, right: sansBord,
      insideHorizontal: filet("D0D8D4", 2), insideVertical: sansBord,
    },
    rows: [
      new TableRow({ tableHeader: true, cantSplit: true, children: entetes.map((h, i) => cellule(h, true, i, ensemble)) }),
      ...lignes.map((l, r) => new TableRow({ cantSplit: true, children: l.map((c, i) => cellule(c, false, i, ensemble && r < lignes.length - 1)) })),
    ],
  });
}

// ── Page ────────────────────────────────────────────────────────────────────
function bandeauTitre(titre, sousTitre, mention) {
  // En tête du document, sans page de garde (documents courts).
  return [
    new Paragraph({ spacing: { before: 0, after: 60, line: LIGNE }, children: [texte(titre, { bold: true, size: 40 })] }),
    new Paragraph({ spacing: { before: 0, after: 40, line: LIGNE }, children: [texte(sousTitre, { size: 28, color: GRIS })] }),
    new Paragraph({ spacing: { before: 0, after: 240, line: LIGNE }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "38665F", space: 6 } },
      children: [texte(mention, { size: 20, color: GRIS })] }),
  ];
}
function enTete(t) {
  return new Header({ children: [new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { before: 0, after: 0, line: 240 },
    children: [texte(t, { size: 18, color: GRIS })] })] });
}
function piedDePage() {
  // Numéro de la page en cours, seul.
  return new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0, line: 240 },
    children: [new TextRun({ children: [PageNumber.CURRENT], font: POLICE, size: 18, color: GRIS })] })] });
}
const PAGE = { size: { width: 11906, height: 16838 }, margin: { top: 1440, bottom: 1440, left: 1701, right: 1417 } };
const STYLES = {
  default: { document: { run: { font: POLICE, size: 22, color: ENCRE }, paragraph: { spacing: { line: LIGNE } } } },
  paragraphStyles: [{
    id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true,
    run: { font: POLICE, size: 32, bold: true, color: ENCRE },
    paragraph: { spacing: { before: 360, after: 140, line: LIGNE }, keepNext: true, outlineLevel: 0 },
  }],
};

module.exports = {
  POLICE, ENCRE, GRIS, LIGNE, SUIT_TABLE,
  typo, texte, morceaux, paragraphe, titre1, legende, liste, numeroListe, numeroPuces, commande, tableau,
  bandeauTitre, enTete, piedDePage, PAGE, STYLES,
};
