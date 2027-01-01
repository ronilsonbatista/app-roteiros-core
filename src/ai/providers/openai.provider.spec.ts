import { inferCurrency, OpenAIProvider } from './openai.provider';
import { GenerateGuestItineraryInput } from './ai-provider.interface';

function guestDays(count: number, startDay = 23) {
  return Array.from({ length: count }, (_, i) => ({
    dayNumber: i + 1,
    date: `2026-12-${String(startDay + i).padStart(2, '0')}`,
    destination: 'Capadócia',
    title: `Dia ${i + 1}`,
    items: [
      {
        title: `Atividade ${i + 1}`,
        category: 'TOURIST_ATTRACTION',
        period: 'Manhã',
        timeLabel: '09:00 - 12:00',
        duration: 180,
      },
      {
        title: `Jantar ${i + 1}`,
        category: 'RESTAURANT',
        period: 'Jantar',
        timeLabel: '19:00 - 20:00',
        duration: 60,
      },
    ],
  }));
}

function capadociaGuestInput(): GenerateGuestItineraryInput {
  return {
    journeyId: 'journey-capadocia',
    destinations: [
      {
        name: 'Capadócia',
        order: 1,
        arrivalDate: '2026-12-23',
        departureDate: '2026-12-27',
      },
    ],
    travelers: { adults: 2, children: 0, elders: 0 },
    interests: ['cultura'],
  };
}

function openaiResponse(days: unknown[]) {
  return {
    choices: [{ message: { content: JSON.stringify({ days }) } }],
    usage: { total_tokens: 12 },
    model: 'gpt-4o-mini',
  };
}

describe('OpenAIProvider & inferCurrency', () => {
  describe('inferCurrency', () => {
    it('should infer EUR for European destinations', () => {
      expect(inferCurrency('Roma')).toBe('EUR');
      expect(inferCurrency('Paris, França')).toBe('EUR');
      expect(inferCurrency('Madrid, Espanha')).toBe('EUR');
      expect(inferCurrency('Lisboa, Portugal')).toBe('EUR');
    });

    it('should infer JPY for Japanese destinations', () => {
      expect(inferCurrency('Tóquio')).toBe('JPY');
      expect(inferCurrency('Kyoto, Japan')).toBe('JPY');
      expect(inferCurrency('Osaka')).toBe('JPY');
    });

    it('should infer KRW for South Korea', () => {
      expect(inferCurrency('Seul')).toBe('KRW');
      expect(inferCurrency('Seoul, South Korea')).toBe('KRW');
    });

    it('should infer THB for Thailand', () => {
      expect(inferCurrency('Bangkok')).toBe('THB');
      expect(inferCurrency('Phuket, Tailândia')).toBe('THB');
    });

    it('should infer USD for United States', () => {
      expect(inferCurrency('Nova York, Estados Unidos')).toBe('USD');
      expect(inferCurrency('Miami, USA')).toBe('USD');
    });

    it('should infer BRL only for Brazilian destinations', () => {
      expect(inferCurrency('Rio de Janeiro, Brasil')).toBe('BRL');
      expect(inferCurrency('São Paulo')).toBe('BRL');
    });

    it('should return null for unknown destinations without defaulting to EUR', () => {
      expect(inferCurrency('Cidade Desconhecida')).toBeNull();
      expect(inferCurrency('')).toBeNull();
      expect(inferCurrency(undefined)).toBeNull();
    });
  });

  describe('OpenAIProvider instantiation', () => {
    it('should instantiate cleanly without apiKey in test environment', () => {
      const provider = new OpenAIProvider();
      expect(provider).toBeDefined();
    });
  });

  describe('guest short itinerary inclusive day count', () => {
    function providerWithCreate(create: jest.Mock) {
      const provider = new OpenAIProvider();
      (provider as any).openai = { chat: { completions: { create } } };
      return provider;
    }

    it('buildGuestPrompt asks for exactly 5 inclusive days for Capadócia 23–27', () => {
      const provider = new OpenAIProvider();
      const prompt = (provider as any).buildGuestPrompt(capadociaGuestInput());

      expect(prompt).toContain('2026-12-23');
      expect(prompt).toContain('2026-12-27');
      expect(prompt).toMatch(/exatamente 5 dias/i);
      expect(prompt).toMatch(/incluindo o dia de chegada e o dia de partida/i);
      expect(prompt).toMatch(/NÃO é o número de noites/i);
      expect(prompt).toContain('1. 2026-12-23');
      expect(prompt).toContain('5. 2026-12-27');
      expect(prompt).toContain('dayNumber 1 até 5');
    });

    it('sends the short guest prompt with 5 inclusive days and accepts a 5-day itinerary', async () => {
      const create = jest
        .fn()
        .mockResolvedValue(openaiResponse(guestDays(5)));
      const provider = providerWithCreate(create);

      const result = await provider.generateGuestItinerary(
        capadociaGuestInput(),
      );

      expect(create).toHaveBeenCalledTimes(1);
      const userPrompt = create.mock.calls[0][0].messages[1].content as string;
      expect(userPrompt).toMatch(/exatamente 5 dias/i);
      expect(userPrompt).toContain('2026-12-23');
      expect(userPrompt).toContain('2026-12-27');
      expect(result.parsedData.days).toHaveLength(5);
      expect(result.parsedData.days[0].date).toBe('2026-12-23');
      expect(result.parsedData.days[4].date).toBe('2026-12-27');
    });

    it('retries when the model returns fewer days and succeeds on a later attempt', async () => {
      const create = jest
        .fn()
        .mockResolvedValueOnce(openaiResponse(guestDays(4)))
        .mockResolvedValueOnce(openaiResponse(guestDays(5)));
      const provider = providerWithCreate(create);

      const result = await provider.generateGuestItinerary(
        capadociaGuestInput(),
      );

      expect(create).toHaveBeenCalledTimes(2);
      const retryPrompt = create.mock.calls[1][0].messages[1].content as string;
      expect(retryPrompt).toMatch(/exatamente 5 dias/i);
      expect(retryPrompt).toMatch(/resposta anterior veio com 4 dias/i);
      expect(result.parsedData.days).toHaveLength(5);
    });

    it('rejects a short itinerary after limited retries instead of padding missing days', async () => {
      const create = jest
        .fn()
        .mockResolvedValue(openaiResponse(guestDays(4)));
      const provider = providerWithCreate(create);

      await expect(
        provider.generateGuestItinerary(capadociaGuestInput()),
      ).rejects.toEqual(
        expect.objectContaining({
          message: expect.stringMatching(
            /resultou em 4 dias, mas eram esperados 5/,
          ),
        }),
      );
      expect(create).toHaveBeenCalledTimes(3);
    });
  });
});
