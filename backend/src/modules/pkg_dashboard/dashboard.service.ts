import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private etabFilter(etablissementId?: string) {
    return etablissementId ? { etablissementId } : {};
  }

  async getStats(etablissementId?: string) {
    const filter = this.etabFilter(etablissementId);

    const [totalEleves, totalProfesseurs, totalClasses, demandesEnAttente] =
      await Promise.all([
        this.prisma.eleve.count({ where: { utilisateur: filter } }),
        this.prisma.utilisateur.count({
          where: { ...filter, role: 'PROFESSEUR', actif: true },
        }),
        this.prisma.classe.count({
          where: {
            niveau: this.etabFilter(etablissementId),
          },
        }),
        this.prisma.eleve.count({
          where: {
            utilisateur: filter,
            statutInscription: 'EN_ATTENTE',
          },
        }),
      ]);

    const pointages = await this.prisma.pointage.findMany({
      where: {
        professeur: this.etabFilter(etablissementId),
      },
      select: { statut: true },
    });
    const tauxAbsenteisme = pointages.length
      ? Math.round(
          (pointages.filter((p) => p.statut !== 'PRESENT').length /
            pointages.length) *
            1000,
        ) / 10
      : 0;

    return {
      totalEleves,
      totalProfesseurs,
      totalClasses,
      tauxAbsenteisme,
      demandesEnAttente,
    };
  }

  async getActivities(etablissementId?: string) {
    const filter = this.etabFilter(etablissementId);
    const activities: {
      id: string;
      type: 'inscription' | 'absence' | 'note' | 'evenement';
      message: string;
      date: string;
    }[] = [];

    const eleves = await this.prisma.eleve.findMany({
      where: { utilisateur: filter },
      include: { utilisateur: true },
      orderBy: { matricule: 'desc' },
      take: 5,
    });
    for (const eleve of eleves) {
      activities.push({
        id: `insc-${eleve.id}`,
        type: 'inscription',
        message: `Inscription de ${eleve.utilisateur.prenom} ${eleve.utilisateur.nom}`,
        date: new Date().toISOString(),
      });
    }

    const pointages = await this.prisma.pointage.findMany({
      where: { professeur: filter, statut: { not: 'PRESENT' } },
      include: { professeur: true },
      orderBy: { datePointage: 'desc' },
      take: 5,
    });
    for (const pointage of pointages) {
      activities.push({
        id: `point-${pointage.id}`,
        type: 'absence',
        message: `${pointage.professeur.prenom} ${pointage.professeur.nom} : ${pointage.statut.toLowerCase()}`,
        date: pointage.datePointage.toISOString(),
      });
    }

    const notes = await this.prisma.note.findMany({
      where: { eleve: { utilisateur: filter } },
      include: { eleve: { include: { utilisateur: true } } },
      orderBy: { dateSaisie: 'desc' },
      take: 5,
    });
    for (const note of notes) {
      activities.push({
        id: `note-${note.id}`,
        type: 'note',
        message: `Note ${note.valeur.toString()} pour ${note.eleve.utilisateur.prenom} ${note.eleve.utilisateur.nom}`,
        date: note.dateSaisie.toISOString(),
      });
    }

    const clubs = await this.prisma.clubEvenement.findMany({
      where: filter,
      orderBy: { nom: 'asc' },
      take: 5,
    });
    for (const club of clubs) {
      activities.push({
        id: `club-${club.id}`,
        type: 'evenement',
        message: `Club/événement : ${club.nom}`,
        date: new Date().toISOString(),
      });
    }

    return activities
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 10);
  }

  async getEvents(etablissementId?: string) {
    const filter = this.etabFilter(etablissementId);
    const evaluations = await this.prisma.evaluation.findMany({
      where: { classe: { niveau: filter } },
      include: { classe: true, matiere: true },
      orderBy: { dateEvaluation: 'asc' },
      take: 10,
    });

    return evaluations.map((evaluation) => ({
      id: evaluation.id,
      title: `${evaluation.titre} — ${evaluation.matiere.nom} (${evaluation.classe.nom})`,
      date: evaluation.dateEvaluation.toISOString().slice(0, 10),
      time: evaluation.dateEvaluation.toISOString().slice(11, 16),
      type: 'examen' as const,
    }));
  }
}
