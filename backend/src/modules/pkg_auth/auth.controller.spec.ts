import { IS_PUBLIC_KEY } from './auth.constants';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UpdateProfilDto } from './dto/update-profil.dto';
import { MotDePasseOublieDto } from './dto/mot-de-passe-oublie.dto';
import { ReinitialiserMotDePasseDto } from './dto/reinitialiser-mot-de-passe.dto';

describe('AuthController', () => {
  let controller: AuthController;
  let service: {
    register: jest.Mock;
    login: jest.Mock;
    issueToken: jest.Mock;
    profile: jest.Mock;
    updateProfile: jest.Mock;
    changePassword: jest.Mock;
    demanderReinitialisationMotDePasse: jest.Mock;
    reinitialiserMotDePasse: jest.Mock;
  };

  beforeEach(() => {
    service = {
      register: jest.fn().mockResolvedValue({ accessToken: 'token' }),
      login: jest.fn().mockResolvedValue({ accessToken: 'token' }),
      issueToken: jest.fn().mockResolvedValue({ accessToken: 'token' }),
      profile: jest.fn().mockResolvedValue({ id: 'u1' }),
      updateProfile: jest.fn().mockResolvedValue({ id: 'u1', nom: 'Modifie' }),
      changePassword: jest
        .fn()
        .mockResolvedValue({ message: 'Mot de passe modifié avec succès' }),
      demanderReinitialisationMotDePasse: jest
        .fn()
        .mockResolvedValue({ message: 'Message générique' }),
      reinitialiserMotDePasse: jest
        .fn()
        .mockResolvedValue({ message: 'Mot de passe réinitialisé' }),
    };
    controller = new AuthController(service as unknown as AuthService);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('délègue register, login, token et profile à AuthService', async () => {
    const registerDto = { email: 'a@b.mg' } as RegisterDto;
    const loginDto = { email: 'a@b.mg', motDePasse: 'secret123' } as LoginDto;

    await controller.register(registerDto);
    expect(service.register).toHaveBeenCalledWith(registerDto);

    await controller.login(loginDto);
    expect(service.login).toHaveBeenCalledWith(loginDto);

    await controller.token(loginDto);
    expect(service.issueToken).toHaveBeenCalledWith(loginDto);

    await controller.profile('u1');
    expect(service.profile).toHaveBeenCalledWith('u1');
  });

  describe('profil et mot de passe (routes authentifiées)', () => {
    it('ne marque PAS updateProfile ni changePassword comme @Public()', () => {
      const prototype = AuthController.prototype as unknown as Record<
        string,
        object
      >;
      expect(
        Reflect.getMetadata(IS_PUBLIC_KEY, prototype['updateProfile']),
      ).toBeFalsy();
      expect(
        Reflect.getMetadata(IS_PUBLIC_KEY, prototype['changePassword']),
      ).toBeFalsy();
      // Les routes de connexion/inscription restent publiques
      expect(Reflect.getMetadata(IS_PUBLIC_KEY, prototype['login'])).toBe(true);
    });

    it('updateProfile passe l’identifiant du JWT (jamais un id du corps) et le DTO au service', async () => {
      const dto: UpdateProfilDto = {
        nom: 'Rakoto',
        prenom: 'Paul',
        telephone: '+261340000000',
      };
      const res = await controller.updateProfile('user-jwt-id', dto);
      expect(service.updateProfile).toHaveBeenCalledWith('user-jwt-id', dto);
      expect(res).toEqual({ id: 'u1', nom: 'Modifie' });
    });

    it('changePassword passe l’identifiant du JWT et le DTO au service', async () => {
      const dto: ChangePasswordDto = {
        motDePasseActuel: 'Ancien123!',
        nouveauMotDePasse: 'Nouveau456!',
      };
      const res = await controller.changePassword('user-jwt-id', dto);
      expect(service.changePassword).toHaveBeenCalledWith('user-jwt-id', dto);
      expect(res).toEqual({ message: 'Mot de passe modifié avec succès' });
    });
  });

  describe('mot de passe oublié et réinitialisation (routes publiques throttlées)', () => {
    it('marque demanderReinitialisation et reinitialiserMotDePasse comme @Public()', () => {
      const prototype = AuthController.prototype as unknown as Record<
        string,
        object
      >;
      expect(
        Reflect.getMetadata(
          IS_PUBLIC_KEY,
          prototype['demanderReinitialisation'],
        ),
      ).toBe(true);
      expect(
        Reflect.getMetadata(
          IS_PUBLIC_KEY,
          prototype['reinitialiserMotDePasse'],
        ),
      ).toBe(true);
    });

    it('délègue demanderReinitialisation au service avec le DTO', async () => {
      const dto: MotDePasseOublieDto = { email: 'jean@ecole.mg' };
      const res = await controller.demanderReinitialisation(dto);
      expect(service.demanderReinitialisationMotDePasse).toHaveBeenCalledWith(
        dto,
      );
      expect(res).toEqual({ message: 'Message générique' });
    });

    it('délègue reinitialiserMotDePasse au service avec le DTO', async () => {
      const dto: ReinitialiserMotDePasseDto = {
        token: 'jwt-reset',
        nouveauMotDePasse: 'Nouveau456!',
      };
      const res = await controller.reinitialiserMotDePasse(dto);
      expect(service.reinitialiserMotDePasse).toHaveBeenCalledWith(dto);
      expect(res).toEqual({ message: 'Mot de passe réinitialisé' });
    });
  });
});
