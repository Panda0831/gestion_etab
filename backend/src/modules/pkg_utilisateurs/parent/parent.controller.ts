import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { ParentService } from './parent.service';
import { CreateParentDto } from './dto/create-parent.dto';
import { UpdateParentDto } from './dto/update-parent.dto';
import { Public } from '../../pkg_auth/decorators/public.decorator';
import {
  ApiCreeGenerique,
  ApiErreursCrud,
  ApiObjetGenerique,
  ApiSecurise,
  EXEMPLE_PARAM_ID,
} from '../../../common/swagger/swagger-decorators';

const EXEMPLE_PARENT = {
  id: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
  utilisateurId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
  profession: 'Commerçant',
  utilisateur: {
    id: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
    nom: 'Rakoto',
    prenom: 'Paul',
    email: 'paul.rakoto@example.mg',
    telephone: '+261341122233',
  },
};

@ApiTags('Parents')
@Controller('parent')
export class ParentController {
  constructor(private readonly parentService: ParentService) {}

  @Public()
  @Post()
  @ApiOperation({ summary: 'Créer un profil parent (public, inscription)' })
  @ApiCreeGenerique('Profil parent créé', EXEMPLE_PARENT)
  @ApiErreursCrud({ conflict: 'Un profil parent existe déjà pour cet utilisateur' })
  create(@Body() createParentDto: CreateParentDto) {
    return this.parentService.create(createParentDto);
  }

  @Get()
  @ApiSecurise()
  @ApiOperation({ summary: 'Lister les parents' })
  @ApiOkResponse(
    ApiObjetGenerique('Liste des profils parents', [EXEMPLE_PARENT]),
  )
  findAll() {
    return this.parentService.findAll();
  }

  @Get(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Consulter un parent' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Profil parent trouvé', EXEMPLE_PARENT))
  @ApiErreursCrud({ notFound: 'Parent introuvable' })
  findOne(@Param('id') id: string) {
    return this.parentService.findOne(id);
  }

  @Patch(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Modifier un profil parent' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse(ApiObjetGenerique('Profil parent mis à jour', EXEMPLE_PARENT))
  @ApiErreursCrud({ notFound: 'Parent introuvable' })
  update(@Param('id') id: string, @Body() updateParentDto: UpdateParentDto) {
    return this.parentService.update(id, updateParentDto);
  }

  @Delete(':id')
  @ApiSecurise()
  @ApiOperation({ summary: 'Supprimer un profil parent' })
  @ApiParam(EXEMPLE_PARAM_ID)
  @ApiOkResponse({ description: 'Profil parent supprimé' })
  @ApiErreursCrud({ notFound: 'Parent introuvable' })
  remove(@Param('id') id: string) {
    return this.parentService.remove(id);
  }
}
