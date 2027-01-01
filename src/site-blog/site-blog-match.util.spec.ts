import { textMatchesDestination } from './site-blog-match.util';

describe('site blog destination match', () => {
  it('matches Tokyo aliases used by the questionnaire and the site', () => {
    expect(textMatchesDestination(['Tóquio', 'Japão'], 'Tokyo')).toBe(true);
    expect(textMatchesDestination(['Quioto'], 'Kyoto')).toBe(true);
    expect(textMatchesDestination(['Seul'], 'Seoul')).toBe(true);
  });
});
