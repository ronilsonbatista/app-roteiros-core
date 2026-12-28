import {
  acceptCommercialFreeLicense,
  stripHtml,
} from './wikimedia-license';
import { placeNamesMatch } from './place-photo-match';

describe('licença livre comercial', () => {
  it('aceita CC0, domínio público, CC BY e CC BY-SA', () => {
    expect(
      acceptCommercialFreeLicense({ shortName: 'CC0' })?.name,
    ).toBe('CC0');
    expect(
      acceptCommercialFreeLicense({ shortName: 'Public domain' })?.name,
    ).toBe('Public domain');
    expect(
      acceptCommercialFreeLicense({
        shortName: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
      })?.name,
    ).toBe('CC BY 4.0');
    expect(
      acceptCommercialFreeLicense({
        shortName: 'CC BY-SA 4.0',
        usageTerms: 'Creative Commons Attribution-Share Alike 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      })?.url,
    ).toBe('https://creativecommons.org/licenses/by-sa/4.0');
  });

  it('recusa NC, ND, fair use e licença vazia', () => {
    expect(
      acceptCommercialFreeLicense({ shortName: 'CC BY-NC 4.0' }),
    ).toBeNull();
    expect(
      acceptCommercialFreeLicense({ shortName: 'CC BY-ND 4.0' }),
    ).toBeNull();
    expect(
      acceptCommercialFreeLicense({ shortName: 'CC BY-NC-SA 4.0' }),
    ).toBeNull();
    expect(acceptCommercialFreeLicense({ shortName: 'Fair use' })).toBeNull();
    expect(acceptCommercialFreeLicense({})).toBeNull();
  });

  it('tira HTML do autor', () => {
    expect(
      stripHtml(
        '<a href="//commons.wikimedia.org/wiki/User:FeaturedPics">FeaturedPics</a>',
      ),
    ).toBe('FeaturedPics');
  });
});

describe('casamento de nome', () => {
  it('casa Coliseu com o rótulo do anfiteatro e não exige igualdade exata', () => {
    expect(placeNamesMatch('Coliseu', ['Colosseum', 'Coliseu de Roma'])).toBe(
      true,
    );
    expect(placeNamesMatch('Colosseo', ['Colosseum'])).toBe(false);
  });
});
