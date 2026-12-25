import { Injectable, Logger } from '@nestjs/common';
import { TypeCommunication } from '@prisma/client';
import * as nodemailer from 'nodemailer';
import { PrismaService } from '../../../prisma/prisma.service';
import { MessagerieGateway } from '../messagerie/messagerie.gateway';

export interface NotificationPayload {
  id: string;
  type: 'MESSAGE' | 'ANNONCE' | 'NOTIFICATION';
  titre: string;
  contenu: string;
  lien: string;
}

export interface MessageNotificationInput {
  id: string;
  discussionId: string;
  expediteurId: string;
  contenu: string;
  fichierJoint?: string | null;
  expediteur?: { nom: string; prenom: string } | null;
  discussion?: { nom: string } | null;
}

export interface CommunicationNotificationInput {
  id: string;
  etablissementId: string;
  type: TypeCommunication;
  titre: string;
  contenu: string | null;
  destinataireId?: string | null;
  publiePar: string | null;
}

interface Destinataire {
  id: string;
  email: string;
  nom: string;
  prenom: string;
}

const EXTRAIT_MAX = 400;

@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);
  private transporter: nodemailer.Transporter | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly gateway: MessagerieGateway,
  ) {}

  private get appUrl() {
    return process.env.APP_URL || 'http://localhost:5173';
  }

  private get smtpConfigured() {
    return Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);
  }

  private getTransporter(): nodemailer.Transporter {
    if (!this.transporter) {
      const user = process.env.SMTP_USER;
      this.transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: process.env.SMTP_SECURE === 'true',
        ...(user
          ? { auth: { user, pass: process.env.SMTP_PASSWORD ?? '' } }
          : {}),
      });
    }
    return this.transporter;
  }

  private async sendMail(to: string, subject: string, text: string) {
    if (!this.smtpConfigured) return;
    try {
      await this.getTransporter().sendMail({
        from: process.env.SMTP_FROM,
        to,
        subject,
        text,
      });
    } catch (err) {
      this.logger.warn(
        `Envoi d'email impossible pour ${to} : ${(err as Error).message}`,
      );
    }
  }

  /** Push Socket.io à tous les destinataires + email si l'utilisateur est hors ligne. */
  private async dispatch(
    destinataires: Destinataire[],
    payload: NotificationPayload,
    mailSubject: string,
    mailBody: string,
  ) {
    await Promise.all(
      destinataires.map(async (destinataire) => {
        this.gateway.emitNotification(destinataire.id, payload);
        if (!this.gateway.estConnecte(destinataire.id) && destinataire.email) {
          await this.sendMail(
            destinataire.email,
            mailSubject,
            `${mailBody}\n\nOuvrir : ${this.appUrl}${payload.lien}`,
          );
        }
      }),
    );
  }

  async notifyNewMessage(message: MessageNotificationInput) {
    try {
      await this.dispatchNewMessage(message);
    } catch (err) {
      this.logger.warn(
        `Notification de nouveau message impossible : ${(err as Error).message}`,
      );
    }
  }

  private async dispatchNewMessage(message: MessageNotificationInput) {
    const membres = await this.prisma.discussionMembre.findMany({
      where: {
        discussionId: message.discussionId,
        utilisateurId: { not: message.expediteurId },
      },
      select: {
        utilisateur: {
          select: { id: true, email: true, nom: true, prenom: true },
        },
      },
    });
    const destinataires = membres.map((m) => m.utilisateur);
    if (!destinataires.length) return;

    const auteur = message.expediteur
      ? `${message.expediteur.prenom} ${message.expediteur.nom}`.trim()
      : 'Un membre';
    const extrait =
      message.contenu.trim() ||
      (message.fichierJoint ? 'Pièce jointe envoyée' : 'Nouveau message');
    const titre = `Nouveau message · ${message.discussion?.nom ?? 'Discussion'}`;
    const apercu = `${auteur} : ${extrait}`.slice(0, EXTRAIT_MAX);

    await this.dispatch(
      destinataires,
      {
        id: message.id,
        type: 'MESSAGE',
        titre,
        contenu: apercu,
        lien: '/messagerie',
      },
      titre,
      apercu,
    );
  }

  async notifyCommunication(communication: CommunicationNotificationInput) {
    try {
      await this.dispatchCommunication(communication);
    } catch (err) {
      this.logger.warn(
        `Notification de communication impossible : ${(err as Error).message}`,
      );
    }
  }

  private async dispatchCommunication(
    communication: CommunicationNotificationInput,
  ) {
    const where =
      communication.type === TypeCommunication.NOTIFICATION &&
      communication.destinataireId
        ? {
            id: communication.destinataireId,
            etablissementId: communication.etablissementId,
          }
        : {
            etablissementId: communication.etablissementId,
            ...(communication.publiePar
              ? { id: { not: communication.publiePar } }
              : {}),
          };

    const destinataires = await this.prisma.utilisateur.findMany({
      where,
      select: { id: true, email: true, nom: true, prenom: true },
    });
    if (!destinataires.length) return;

    const contenu = (communication.contenu ?? '').slice(0, EXTRAIT_MAX);
    const payload: NotificationPayload = {
      id: communication.id,
      type:
        communication.type === TypeCommunication.ANNONCE
          ? 'ANNONCE'
          : 'NOTIFICATION',
      titre: communication.titre,
      contenu,
      lien: '/annonces',
    };

    await this.dispatch(
      destinataires,
      payload,
      communication.titre,
      contenu,
    );
  }
}
