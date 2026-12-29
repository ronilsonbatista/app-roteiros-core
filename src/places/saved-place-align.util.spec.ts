import {
  descriptionBelongsToTitle,
  isGenericMealTitle,
  pinDisagreesWithPlace,
  savedPlaceNamesAgree,
  savedPlaceQuery,
} from './saved-place-align.util';

describe('saved place align', () => {
  it('trata café da manhã como slot sem estabelecimento', () => {
    expect(isGenericMealTitle('Café da manhã')).toBe(true);
    expect(isGenericMealTitle('Pasticceria Regoli')).toBe(false);
  });

  it('geocodifica o nome quando o endereço gravado é de outro lugar', () => {
    expect(
      savedPlaceQuery({
        title: 'Pasticceria Regoli',
        location: 'Piazza del Colosseo, 1, 00184 Roma RM',
        destination: 'Roma',
      }),
    ).toBe('Pasticceria Regoli, Roma');
  });

  it('geocodifica o endereço do lugar manual quando o texto bate', () => {
    expect(
      savedPlaceQuery({
        title: 'Inserção QA Piazza Navona',
        location: 'Piazza Navona, Roma',
        destination: 'Roma',
      }),
    ).toBe('Piazza Navona, Roma');
    expect(
      savedPlaceNamesAgree('Inserção QA Piazza Navona', 'Piazza Navona, Roma'),
    ).toBe(true);
  });

  it('marca pino do Coliseu como outro lugar em relação a Piazza Navona', () => {
    expect(
      pinDisagreesWithPlace(
        { latitude: 41.8902, longitude: 12.4922 },
        { latitude: 41.8989, longitude: 12.4731 },
      ),
    ).toBe(true);
  });

  it('não aceita descrição do Coliseu para a Pasticceria Regoli', () => {
    expect(
      descriptionBelongsToTitle(
        'Pasticceria Regoli',
        'O Coliseu é um dos símbolos mais icônicos de Roma.',
      ),
    ).toBe(false);
  });
});
