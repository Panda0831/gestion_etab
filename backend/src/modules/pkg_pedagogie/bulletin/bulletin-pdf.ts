import PDFDocument from 'pdfkit';
import { Response } from 'express';

export interface BulletinPdfData {
  periode: string;
  numeroPeriode: number;
  anneeScolaire: string;
  moyenneGenerale: unknown;
  rang: number | null;
  mention: string | null;
  dateGeneration: Date;
  eleve: {
    matricule: string;
    utilisateur: { nom: string; prenom: string };
  };
  details: {
    moyenneMatiere: unknown;
    coefficient: unknown;
    note: {
      valeur: unknown;
      appreciation?: string | null;
      evaluation: {
        titre: string;
        coefficient: unknown;
        matiere: { nom: string };
      };
    };
  }[];
}

export function streamBulletinPdf(
  res: Response,
  data: BulletinPdfData,
  etablissementNom: string,
): void {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="bulletin-${data.eleve.matricule}-${data.periode.toLowerCase()}-${data.numeroPeriode}.pdf"`,
  );
  doc.pipe(res);

  doc
    .fontSize(18)
    .fillColor('#1e3a8a')
    .text(etablissementNom || 'Établissement scolaire', { align: 'center' });
  doc
    .fontSize(13)
    .fillColor('#0f172a')
    .text('BULLETIN DE NOTES', { align: 'center' })
    .moveDown(0.5);

  doc
    .fontSize(10)
    .fillColor('#475569')
    .text(
      `${data.periode} ${data.numeroPeriode} · Année scolaire ${data.anneeScolaire}`,
      { align: 'center' },
    )
    .moveDown(1);

  doc
    .fontSize(11)
    .fillColor('#0f172a')
    .text(
      `Élève : ${data.eleve.utilisateur.prenom} ${data.eleve.utilisateur.nom}  (Matricule : ${data.eleve.matricule})`,
    )
    .text(`Édité le : ${new Date(data.dateGeneration).toLocaleDateString('fr-FR')}`)
    .moveDown(0.8);

  const moyenne = Number(data.moyenneGenerale ?? 0).toFixed(2);
  doc
    .fontSize(12)
    .text(`Moyenne générale : ${moyenne}/20`)
    .text(`Rang : ${data.rang ?? '—'}`)
    .text(`Mention : ${data.mention ?? '—'}`)
    .moveDown(1);

  // Regroupement des notes par matière
  const parMatiere = new Map<
    string,
    { nom: string; moyenne: number; coefficient: number; evaluations: string[] }
  >();
  data.details.forEach((detail) => {
    const nom = detail.note.evaluation.matiere.nom;
    const current = parMatiere.get(nom) ?? {
      nom,
      moyenne: Number(detail.moyenneMatiere ?? 0),
      coefficient: Number(detail.coefficient ?? 1),
      evaluations: [],
    };
    current.evaluations.push(
      `${detail.note.evaluation.titre} : ${Number(detail.note.valeur).toFixed(2)}/20 (coef. ${Number(detail.note.evaluation.coefficient).toFixed(2)})`,
    );
    parMatiere.set(nom, current);
  });

  doc.fontSize(12).fillColor('#1e3a8a').text('Matières');
  doc.moveDown(0.4);
  doc.fontSize(10).fillColor('#0f172a');
  parMatiere.forEach((m) => {
    doc.text(
      `${m.nom} — Moyenne ${m.moyenne.toFixed(2)}/20 · Coefficient ${m.coefficient.toFixed(2)}`,
    );
    m.evaluations.forEach((line) => doc.fillColor('#475569').text(`   ${line}`));
    doc.fillColor('#0f172a');
  });

  doc.moveDown(1);
  doc
    .fontSize(9)
    .fillColor('#64748b')
    .text('Document généré par EduGest — les appréciations sont conservées dans le détail des notes.', {
      align: 'center',
    });

  doc.end();
}
