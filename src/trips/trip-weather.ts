/** WMO weather codes from Open-Meteo → icon keys used by the app timeline. */
export type WeatherIconKey =
  | 'clear'
  | 'partly'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'snow'
  | 'storm';

export function weatherIconFromCode(code: number | null | undefined): WeatherIconKey {
  if (code == null || Number.isNaN(Number(code))) return 'cloudy';
  const value = Number(code);
  if (value === 0) return 'clear';
  if (value === 1 || value === 2) return 'partly';
  if (value === 3) return 'cloudy';
  if (value === 45 || value === 48) return 'fog';
  if (value >= 51 && value <= 67) return 'rain';
  if (value >= 71 && value <= 77) return 'snow';
  if (value >= 80 && value <= 82) return 'rain';
  if (value >= 85 && value <= 86) return 'snow';
  if (value >= 95) return 'storm';
  return 'cloudy';
}
