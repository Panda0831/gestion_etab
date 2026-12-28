import { Injectable, NotFoundException } from '@nestjs/common';
import { CoursMedia } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { CreateCoursMediaDto } from './dto/create-cours-media.dto';
import { UpdateCoursMediaDto } from './dto/update-cours-media.dto';

/** Convertit taille (BigInt) en chaîne JSON pour éviter les erreurs de sérialisation. */
const serialiserMedia = <T extends { taille?: bigint | null }>(media: T) => ({
  ...media,
  taille: media.taille != null ? media.taille.toString() : null,
});

@Injectable()
export class CoursMediaService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createCoursMediaDto: CreateCoursMediaDto) {
    const { taille, ...rest } = createCoursMediaDto;
    const item = await this.prisma.coursMedia.create({
      data: {
        ...rest,
        ...(taille !== undefined ? { taille: BigInt(taille) } : {}),
      } as never,
    });
    return serialiserMedia(item);
  }

  async findAll() {
    const items = await this.prisma.coursMedia.findMany({
      include: {
        cours: true,
      },
    });
    return items.map(serialiserMedia);
  }

  async findOne(id: string) {
    const item = await this.prisma.coursMedia.findUnique({
      where: { id },
      include: {
        cours: true,
      },
    });
    if (!item) {
      throw new NotFoundException(`CoursMedia avec ID ${id} non trouvé`);
    }
    return serialiserMedia(item);
  }

  async update(id: string, updateCoursMediaDto: UpdateCoursMediaDto) {
    await this.findOne(id);
    const { taille, ...rest } = updateCoursMediaDto;
    const item = await this.prisma.coursMedia.update({
      where: { id },
      data: {
        ...rest,
        ...(taille !== undefined ? { taille: BigInt(taille) } : {}),
      } as never,
    });
    return serialiserMedia(item as CoursMedia);
  }

  async remove(id: string) {
    await this.findOne(id);
    const item = await this.prisma.coursMedia.delete({ where: { id } });
    return serialiserMedia(item);
  }
}
