import { publicWebsiteUri } from './saved-website.util';

describe('publicWebsiteUri', () => {
  it('devolve o site já gravado', () => {
    expect(publicWebsiteUri('https://www.enzoal29.com/')).toBe(
      'https://www.enzoal29.com/',
    );
  });

  it('não trata foto de refeição como site', () => {
    expect(publicWebsiteUri('https://cdn.example/enzo.jpg')).toBeUndefined();
    expect(
      publicWebsiteUri('https://core.example/uploads/place-photos/enzo.jpg'),
    ).toBeUndefined();
  });
});
