import {
  Injectable,
  Logger,
  OnModuleInit,
  BadRequestException,
} from '@nestjs/common';
import { Client } from 'minio';

/**
 * Stockage des supports de cours (PDF, vidéo, image, audio) dans MinIO.
 * La configuration est lue depuis les variables d'environnement (voir .env.example).
 */
@Injectable()
export class MinioService implements OnModuleInit {
  private readonly logger = new Logger(MinioService.name);
  private readonly client: Client;
  private readonly bucket: string;
  private readonly endPoint: string;
  private readonly port: number;
  private readonly useSSL: boolean;

  constructor() {
    this.endPoint = process.env.MINIO_ENDPOINT || 'localhost';
    this.port = Number(process.env.MINIO_PORT || 9000);
    this.useSSL = process.env.MINIO_USE_SSL === 'true';
    this.bucket = process.env.MINIO_BUCKET || 'cours';

    this.client = new Client({
      endPoint: this.endPoint,
      port: this.port,
      useSSL: this.useSSL,
      accessKey: process.env.MINIO_ROOT_USER || 'minioadmin',
      secretKey: process.env.MINIO_ROOT_PASSWORD || 'minioadmin123',
    });
  }

  async onModuleInit() {
    try {
      const exists = await this.client.bucketExists(this.bucket);
      if (!exists) await this.client.makeBucket(this.bucket, 'us-east-1');
      this.logger.log(`Bucket MinIO "${this.bucket}" prêt`);
    } catch (error) {
      // Ne pas empêcher le démarrage si MinIO n'est pas encore disponible.
      this.logger.warn(
        `MinIO indisponible au démarrage : ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private get publicBaseUrl() {
    return (
      process.env.MINIO_PUBLIC_URL ||
      `${this.useSSL ? 'https' : 'http'}://${this.endPoint}:${this.port}/${this.bucket}`
    );
  }

  async upload(
    key: string,
    file: Express.Multer.File,
  ): Promise<string> {
    if (!file?.buffer) {
      throw new BadRequestException('Fichier vide ou introuvable');
    }

    await this.client.putObject(
      this.bucket,
      key,
      file.buffer,
      file.buffer.length,
      { 'Content-Type': file.mimetype },
    );

    return `${this.publicBaseUrl}/${key}`;
  }

  async deleteByUrl(url: string): Promise<void> {
    if (!url) return;
    const marker = `/${this.bucket}/`;
    const index = url.indexOf(marker);
    if (index === -1) return;
    const key = url.slice(index + marker.length);
    await this.client.removeObject(this.bucket, key);
  }
}
