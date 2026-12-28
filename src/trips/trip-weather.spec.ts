import { weatherIconFromCode } from './trip-weather';

describe('weatherIconFromCode', () => {
  it('mapeia os códigos WMO do catálogo', () => {
    expect(weatherIconFromCode(0)).toBe('clear');
    expect(weatherIconFromCode(2)).toBe('partly');
    expect(weatherIconFromCode(3)).toBe('cloudy');
    expect(weatherIconFromCode(45)).toBe('fog');
    expect(weatherIconFromCode(61)).toBe('rain');
    expect(weatherIconFromCode(71)).toBe('snow');
    expect(weatherIconFromCode(95)).toBe('storm');
  });
});
