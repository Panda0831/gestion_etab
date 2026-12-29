import {
  bornerTailleJsonAudit,
  construireActionAudit,
  construireNouvelleValeurAudit,
  estCleSensibleAudit,
  estObjetNonTableau,
  estUuidValide,
  LONGUEUR_MAX_CHAINE_AUDIT,
  NB_MAX_CLES_OBJET_AUDIT,
  NB_MAX_ELEMENTS_TABLEAU_AUDIT,
  normaliserCleAudit,
  PROFONDEUR_MAX_AUDIT,
  resoudreEntiteAudit,
  sanitiserPourAudit,
  TAILLE_MAX_JSON_AUDIT,
  VALEUR_MASQUEE_AUDIT,
} from './audit-log.utils';

const UUID_VALIDE = '550e8400-e29b-41d4-a716-446655440000';

describe('audit-log.utils — masquage, bornage et helpers d’audit', () => {
  describe('normaliserCleAudit et estCleSensibleAudit', () => {
    it('normalise la casse, les underscores, tirets, points et espaces', () => {
      expect(normaliserCleAudit('access_token')).toBe('accesstoken');
      expect(normaliserCleAudit('Access-Token')).toBe('accesstoken');
      expect(normaliserCleAudit(' mot.De Passe ')).toBe('motdepasse');
    });

    it('détecte les variantes de mots de passe, jetons et secrets', () => {
      const sensibles = [
        'motDePasse',
        'MOT_DE_PASSE',
        'motDePasseActuel',
        'nouveauMotDePasse',
        'password',
        'PASSWORD',
        'token',
        'accessToken',
        'access_token',
        'refreshToken',
        'refresh-token',
        'secret',
        'jwt_secret',
        'jwtSecret',
        'Authorization',
        'Cookie',
        'api_key',
      ];
      for (const cle of sensibles) {
        expect(estCleSensibleAudit(cle)).toBe(true);
      }

      const nonSensibles = [
        'nom',
        'prenom',
        'email',
        'statut',
        'montant',
        'id',
      ];
      for (const cle of nonSensibles) {
        expect(estCleSensibleAudit(cle)).toBe(false);
      }
    });
  });

  describe('estUuidValide et estObjetNonTableau', () => {
    it('valide uniquement les chaînes au format UUID', () => {
      expect(estUuidValide(UUID_VALIDE)).toBe(true);
      expect(estUuidValide('00000000-0000-4000-8000-000000000099')).toBe(true);
      expect(estUuidValide('pas-un-uuid')).toBe(false);
      expect(estUuidValide('123')).toBe(false);
      expect(estUuidValide('')).toBe(false);
      expect(estUuidValide(undefined)).toBe(false);
      expect(estUuidValide(null)).toBe(false);
      expect(estUuidValide(123)).toBe(false);
      expect(estUuidValide({ id: UUID_VALIDE })).toBe(false);
    });

    it('distingue les objets simples des tableaux et des null', () => {
      expect(estObjetNonTableau({ a: 1 })).toBe(true);
      expect(estObjetNonTableau([])).toBe(false);
      expect(estObjetNonTableau(null)).toBe(false);
      expect(estObjetNonTableau('texte')).toBe(false);
      expect(estObjetNonTableau(42)).toBe(false);
    });
  });

  describe('sanitiserPourAudit', () => {
    it('masque récursivement tous les champs sensibles imbriqués', () => {
      const resultat = sanitiserPourAudit({
        nom: 'Rakoto',
        motDePasse: 'secret1',
        profil: {
          PASSWORD: 'secret2',
          credentials: { access_token: 'tok-abc', refreshToken: 'ref-xyz' },
          liste: [{ jwtSecret: 'jwt-secret-val', email: 'a@b.mg' }],
        },
        headers: { Authorization: 'Bearer tok', Cookie: 'sid=1' },
      }) as Record<string, Record<string, unknown>>;

      const json = JSON.stringify(resultat);
      for (const secret of [
        'secret1',
        'secret2',
        'tok-abc',
        'ref-xyz',
        'jwt-secret-val',
        'Bearer tok',
        'sid=1',
      ]) {
        expect(json).not.toContain(secret);
      }
      expect(resultat.nom).toBe('Rakoto');
      expect(resultat.motDePasse).toBe(VALEUR_MASQUEE_AUDIT);
      expect(resultat.profil.PASSWORD).toBe(VALEUR_MASQUEE_AUDIT);
      const profilCreds = resultat.profil.credentials as Record<
        string,
        unknown
      >;
      expect(profilCreds.access_token).toBe(VALEUR_MASQUEE_AUDIT);
      expect(profilCreds.refreshToken).toBe(VALEUR_MASQUEE_AUDIT);
    });

    it('normalise null, undefined, nombres non finis, bigint, Date, Buffer, fonctions et symboles', () => {
      const date = new Date('2026-12-01T10:20:30.000Z');
      const resultat = sanitiserPourAudit({
        rien: null,
        absent: undefined,
        nan: NaN,
        inf: Infinity,
        moinsInf: -Infinity,
        grand: BigInt('9007199254740993'),
        quand: date,
        binaire: Buffer.from('donnees secretes'),
        fn: () => 'x',
        sym: Symbol('cle'),
      }) as Record<string, unknown>;

      expect(resultat).toEqual({
        rien: null,
        absent: null,
        nan: 'NaN',
        inf: 'Infinity',
        moinsInf: '-Infinity',
        grand: '9007199254740993',
        quand: '2026-12-01T10:20:30.000Z',
        binaire: '[BINAIRE]',
        fn: '[NON_SÉRIALISABLE]',
        sym: '[NON_SÉRIALISABLE]',
      });
      expect(JSON.stringify(resultat)).not.toContain('donnees secretes');
    });

    it('tronque les chaînes longues au-delà de LONGUEUR_MAX_CHAINE_AUDIT', () => {
      const court = 'a'.repeat(10);
      const long = 'b'.repeat(LONGUEUR_MAX_CHAINE_AUDIT + 100);
      expect(sanitiserPourAudit(court)).toBe(court);
      const tronque = sanitiserPourAudit(long) as string;
      expect(tronque).toHaveLength(LONGUEUR_MAX_CHAINE_AUDIT + 1);
      expect(tronque.endsWith('…')).toBe(true);
    });

    it('borne la profondeur, le nombre de clés et le nombre d’éléments de tableaux', () => {
      const profond = {
        l1: { l2: { l3: { l4: { l5: { l6: 'trop profond' } } } } },
      };
      const sanitiseProfond = sanitiserPourAudit(profond) as Record<
        string,
        Record<string, Record<string, Record<string, unknown>>>
      >;
      expect(sanitiseProfond.l1.l2.l3.l4.l5).toBe('[PROFONDEUR_MAX]');
      expect(PROFONDEUR_MAX_AUDIT).toBe(5);

      const grandObjet: Record<string, number> = {};
      for (let i = 0; i < NB_MAX_CLES_OBJET_AUDIT + 15; i++) {
        grandObjet[`cle${i}`] = i;
      }
      const objetBorne = sanitiserPourAudit(grandObjet) as Record<
        string,
        number
      >;
      expect(Object.keys(objetBorne)).toHaveLength(NB_MAX_CLES_OBJET_AUDIT);

      const grandTableau = Array.from(
        { length: NB_MAX_ELEMENTS_TABLEAU_AUDIT + 20 },
        (_, i) => i,
      );
      const tableauBorne = sanitiserPourAudit(grandTableau) as number[];
      expect(tableauBorne).toHaveLength(NB_MAX_ELEMENTS_TABLEAU_AUDIT);
    });

    it('détecte les références circulaires sans bloquer les références partagées non cycliques', () => {
      const cyclique: Record<string, unknown> = { nom: 'racine' };
      cyclique.moiMeme = cyclique;

      const partage = { valeur: 42 };
      const resultat = sanitiserPourAudit({
        cyclique,
        gauche: partage,
        droite: partage,
      }) as Record<string, unknown>;

      expect(resultat.cyclique).toEqual({
        nom: 'racine',
        moiMeme: '[CIRCULAIRE]',
      });
      expect(resultat.gauche).toEqual({ valeur: 42 });
      expect(resultat.droite).toEqual({ valeur: 42 });
      expect(JSON.stringify(resultat)).toBeTruthy();
    });
  });

  describe('bornerTailleJsonAudit', () => {
    it('renvoie undefined pour undefined et conserve les petits JSON intacts', () => {
      expect(bornerTailleJsonAudit(undefined)).toBeUndefined();
      const petit = { a: 1 };
      expect(bornerTailleJsonAudit(petit)).toBe(petit);
    });

    it('remplace un JSON dépassant la limite par un aperçu tronqué respectant la taille maximale', () => {
      const enorme = { texte: 'x'.repeat(TAILLE_MAX_JSON_AUDIT + 1000) };
      const borne = bornerTailleJsonAudit(
        enorme,
        TAILLE_MAX_JSON_AUDIT,
      ) as Record<string, unknown>;
      expect(borne.tronque).toBe(true);
      expect(typeof borne.apercu).toBe('string');
      expect(JSON.stringify(borne).length).toBeLessThanOrEqual(
        TAILLE_MAX_JSON_AUDIT,
      );

      const borneMinuscule = bornerTailleJsonAudit(enorme, 20);
      expect(borneMinuscule).toEqual({ tronque: true });
    });

    it('retourne un objet de secours si JSON.stringify lève une erreur', () => {
      const piege = {};
      Object.defineProperty(piege, 'probleme', {
        enumerable: true,
        get() {
          throw new Error('getter cassé');
        },
      });
      expect(bornerTailleJsonAudit(piege)).toEqual({
        tronque: true,
        apercu: 'Sérialisation JSON impossible',
      });
    });
  });

  describe('construireNouvelleValeurAudit', () => {
    it('utilise le corps sanitisé non vide sans y mélanger la réponse', () => {
      const valeur = construireNouvelleValeurAudit({
        method: 'post',
        body: { nom: 'Sixième A', motDePasse: 'mdp-clair' },
        query: { page: '1' },
        params: { id: UUID_VALIDE },
      }) as Record<string, unknown>;

      expect(valeur).toEqual({
        nom: 'Sixième A',
        motDePasse: VALEUR_MASQUEE_AUDIT,
      });
      expect(valeur.accessToken).toBeUndefined();
    });

    it('retombe sur methode + query + params quand le corps est vide ou non objet', () => {
      expect(
        construireNouvelleValeurAudit({
          method: 'delete',
          body: {},
          query: { confirm: 'oui' },
          params: { id: UUID_VALIDE },
        }),
      ).toEqual({
        methode: 'DELETE',
        query: { confirm: 'oui' },
        params: { id: UUID_VALIDE },
      });

      expect(
        construireNouvelleValeurAudit({
          method: 'POST',
          body: 'texte brut',
        }),
      ).toEqual({ methode: 'POST' });

      expect(
        construireNouvelleValeurAudit({
          method: 'PATCH',
          body: { accessToken: 'secret-corps-vide-filtre' },
        }),
      ).toEqual({ accessToken: VALEUR_MASQUEE_AUDIT });
    });
  });

  describe('construireActionAudit et resoudreEntiteAudit', () => {
    it('construit une action METHOD /chemin bornée à 100 caractères', () => {
      expect(construireActionAudit('patch', '/eleve/:id')).toBe(
        'PATCH /eleve/:id',
      );
      expect(construireActionAudit('post', '')).toBe('POST /');
      expect(construireActionAudit('post', '/' + 'x'.repeat(200))).toHaveLength(
        100,
      );
    });

    it('déduit l’entité du nom du contrôleur en priorité puis du premier segment de l’URL', () => {
      expect(resoudreEntiteAudit('EleveController', '/eleve')).toBe('Eleve');
      expect(resoudreEntiteAudit('NiveauController', '/niveau')).toBe('Niveau');
      expect(resoudreEntiteAudit('AuditLogController', '/audit-log')).toBe(
        'AuditLog',
      );
      expect(resoudreEntiteAudit('SondeSpeciale', '/sonde')).toBe(
        'SondeSpeciale',
      );
      expect(resoudreEntiteAudit('Controller', '/niveau')).toBe('niveau');
      expect(resoudreEntiteAudit(undefined, '/api-mvola/pay')).toBe(
        'api-mvola',
      );
      expect(resoudreEntiteAudit('', '/')).toBe('inconnu');
      expect(
        resoudreEntiteAudit(`${'A'.repeat(80)}Controller`, '/a'),
      ).toHaveLength(50);
    });
  });
});
