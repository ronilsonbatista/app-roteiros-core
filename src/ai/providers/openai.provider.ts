import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import {
  AIProvider,
  GenerateItineraryInput,
  GenerateGuestItineraryInput,
  AIProviderResult,
} from './ai-provider.interface';
import { ItineraryCategory } from '@prisma/client';
import OpenAI from 'openai';
import {
  alignGeneratedDaysToCalendar,
  buildGuestDayCalendar,
  resolveGuestJourneyDayCount,
} from '../../planning/guest-journey-calendar';
import { findIncompleteWindowDays } from '../day-window.util';

export function inferCurrency(destinationName?: string): string | null {
  const norm = (destinationName || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/japao|japan|toquio|tokyo|quioto|kyoto|osaka|hiroshima|nara|hokkaido|fukuoka/.test(norm)) return 'JPY';
  if (/coreia|korea|seul|seoul|busan/.test(norm)) return 'KRW';
  if (/tailandia|thailand|bangkok|bangcoc|phuket|chiang mai|krabi/.test(norm)) return 'THB';
  if (
    /italia|italy|roma|rome|milao|milan|florenca|florence|veneza|venice|napoles|franca|france|paris|espanha|spain|madrid|barcelona|portugal|lisboa|porto|alemanha|germany|berlim|grecia|greece|atenas|holanda|amsterdam|austria|viena|irlanda|dublin|belgica|bruxelas|finlandia|helsinki|europa/.test(
      norm,
    )
  )
    return 'EUR';
  if (/reino unido|united kingdom|londres|london|inglaterra|england|escocia|scotland/.test(norm)) return 'GBP';
  if (/estados unidos|usa|united states|nova york|new york|miami|orlando|los angeles|san francisco|las vegas|chicago/.test(norm)) return 'USD';
  if (/brasil|brazil|rio de janeiro|sao paulo|salvador|florianopolis|fortaleza|recife|curitiba|brasilia|belo horizonte|manaus|fernando de noronha/.test(norm)) return 'BRL';
  if (/argentina|buenos aires|mendoza|bariloche/.test(norm)) return 'ARS';
  if (/chile|santiago|valparaiso|atacama/.test(norm)) return 'CLP';
  if (/mexico|cancun|cidade do mexico|mexico city/.test(norm)) return 'MXN';
  if (/canada|toronto|vancouver|montreal/.test(norm)) return 'CAD';
  if (/australia|sydney|melbourne/.test(norm)) return 'AUD';
  if (/suica|switzerland|zurique|genebra/.test(norm)) return 'CHF';
  if (/emirados|emirates|dubai|abu dhabi/.test(norm)) return 'AED';
  return null;
}

function normalizeCategory(category: string): ItineraryCategory {
  const upper = String(category || '').toUpperCase().trim();
  const valid = Object.values(ItineraryCategory);
  if (valid.includes(upper as ItineraryCategory)) {
    return upper as ItineraryCategory;
  }
  if (upper.includes('BREAKFAST') || upper.includes('CAFE') || upper.includes('COFFEE') || upper.includes('PADARIA')) {
    return ItineraryCategory.CAFE;
  }
  if (upper.includes('LUNCH') || upper.includes('DINNER') || upper.includes('ALMOCO') || upper.includes('JANTAR') || upper.includes('RESTAURANTE')) {
    return ItineraryCategory.RESTAURANT;
  }
  if (upper.includes('BAR') || upper.includes('PUB') || upper.includes('ROOFTOP')) {
    return ItineraryCategory.BAR;
  }
  if (upper.includes('NIGHT') || upper.includes('NOITE') || upper.includes('BALADA')) {
    return ItineraryCategory.NIGHTLIFE;
  }
  if (upper.includes('MUSEU') || upper.includes('MUSEUM') || upper.includes('GALERIA')) {
    return ItineraryCategory.MUSEUM;
  }
  if (upper.includes('PARK') || upper.includes('PARQUE') || upper.includes('JARDIM')) {
    return ItineraryCategory.PARK;
  }
  if (upper.includes('PRAIA') || upper.includes('BEACH')) {
    return ItineraryCategory.BEACH;
  }
  if (upper.includes('SHOP') || upper.includes('COMPRA') || upper.includes('MERCADO')) {
    return ItineraryCategory.SHOPPING;
  }
  if (upper.includes('TRANS') || upper.includes('VOO') || upper.includes('TREM') || upper.includes('SHINKANSEN') || upper.includes('METRO') || upper.includes('AEROPORTO')) {
    return ItineraryCategory.TRANSPORT;
  }
  if (upper.includes('EVENT') || upper.includes('SHOW')) {
    return ItineraryCategory.EVENT;
  }
  if (upper.includes('EXP') || upper.includes('TOUR') || upper.includes('PASSEIO') || upper.includes('CAMINHADA')) {
    return ItineraryCategory.EXPERIENCE;
  }
  return ItineraryCategory.TOURIST_ATTRACTION;
}

@Injectable()
export class OpenAIProvider implements AIProvider {
  private readonly openai: OpenAI;
  private readonly logger = new Logger(OpenAIProvider.name);
  private readonly model: string;

  constructor() {
    this.model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const apiKey = process.env.OPENAI_API_KEY;
    if (apiKey) {
      this.openai = new OpenAI({ apiKey });
    } else {
      this.openai = null as any;
      this.logger.warn(
        'OpenAI API Key is not configured. AI integration will fail if called.',
      );
    }
  }

  async generateItinerary(
    input: GenerateItineraryInput,
  ): Promise<AIProviderResult> {
    if (!this.openai) {
      throw new Error(
        'OpenAI API Key is not configured. Please set the OPENAI_API_KEY environment variable.',
      );
    }

    const { numberOfDays } = input;

    // Single chunk for short itineraries (<= 5 days)
    if (numberOfDays <= 5) {
      return this.executeSingleItinerary(input);
    }

    // Multi-chunk orchestrated generation for long itineraries (> 5 days)
    return this.executeChunkedItinerary(input);
  }

  async generateGuestItinerary(
    input: GenerateGuestItineraryInput,
  ): Promise<AIProviderResult> {
    if (!this.openai) {
      throw new Error(
        'OpenAI API Key is not configured. Please set the OPENAI_API_KEY environment variable.',
      );
    }

    const totalDays = this.calculateGuestTotalDays(input);

    if (totalDays <= 5) {
      return this.executeSingleGuestItinerary(input);
    }

    return this.executeChunkedGuestItinerary(input, totalDays);
  }

  private calculateGuestTotalDays(input: GenerateGuestItineraryInput): number {
    return Math.max(1, resolveGuestJourneyDayCount(input.destinations) || 3);
  }

  // ==========================================
  // SINGLE GENERATION (Short trips <= 5 days)
  // ==========================================

  private async executeSingleItinerary(
    input: GenerateItineraryInput,
  ): Promise<AIProviderResult> {
    const prompt = this.buildPrompt(input);
    this.logger.log(
      `Calling OpenAI (Single chunk) for ${input.destination} (${input.numberOfDays} days) with model ${this.model}`,
    );

    const response = await this.openai.chat.completions.create(
      {
        model: this.model,
        messages: [
          { role: 'system', content: this.getSystemPrompt() },
          { role: 'user', content: prompt },
        ],
        response_format: { type: 'json_object' },
        temperature: 0.7,
      },
      { timeout: 90000, maxRetries: 1 },
    );

    const content = response.choices[0]?.message?.content;
    if (!content) {
      throw new BadRequestException('A OpenAI retornou uma resposta vazia.');
    }

    const parsedData = JSON.parse(content);
    const normalizedDays = this.normalizeDays(
      parsedData.days || [],
      input.destination,
      input.numberOfDays,
    );
    const incomplete = findIncompleteWindowDays(normalizedDays);
    if (incomplete.length > 0) {
      throw new BadRequestException(
        `O roteiro não cobriu 09:00–20:00 nos dias ${incomplete.join(', ')}.`,
      );
    }

    return {
      rawResponse: content,
      parsedData: { days: normalizedDays },
      tokensUsed: response.usage?.total_tokens || 0,
      model: response.model || this.model,
      provider: 'OPENAI',
    };
  }

  private async executeSingleGuestItinerary(
    input: GenerateGuestItineraryInput,
  ): Promise<AIProviderResult> {
    const prompt = this.buildGuestPrompt(input);
    const primaryDest = input.destinations?.[0]?.name || 'Destino';
    const totalDays = this.calculateGuestTotalDays(input);
    const maxAttempts = 3;
    this.logger.log(
      `Calling OpenAI Guest (Single chunk) for ${primaryDest} (${totalDays} inclusive days) with model ${this.model}`,
    );

    let tokensUsed = 0;
    let lastModel = this.model;
    let lastReceivedDays = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const userPrompt =
        attempt === 1
          ? prompt
          : `${prompt}\n\nATENÇÃO: a resposta anterior veio com ${lastReceivedDays} dias. O pedido é exatamente ${totalDays} dias inclusivos, da chegada até a partida. Gere exatamente ${totalDays} dias no JSON (dayNumber 1 até ${totalDays}). Não devolva apenas as noites.`;

      const response = await this.openai.chat.completions.create(
        {
          model: this.model,
          messages: [
            { role: 'system', content: this.getGuestSystemPrompt() },
            { role: 'user', content: userPrompt },
          ],
          response_format: { type: 'json_object' },
          temperature: 0.7,
        },
        { timeout: 90000, maxRetries: 1 },
      );

      tokensUsed += response.usage?.total_tokens || 0;
      lastModel = response.model || this.model;

      const content = response.choices[0]?.message?.content;
      if (!content) {
        throw new BadRequestException('A OpenAI retornou uma resposta vazia.');
      }

      const parsedData = JSON.parse(content);
      const rawDays = Array.isArray(parsedData.days) ? parsedData.days : [];
      lastReceivedDays = rawDays.length;

      // Count raw model days before calendar align, which pads missing slots.
      if (rawDays.length < totalDays) {
        this.logger.warn(
          `Geração Guest curta devolveu ${rawDays.length} dias; eram esperados ${totalDays} (tentativa ${attempt}/${maxAttempts}).`,
        );
        if (attempt >= maxAttempts) {
          throw new BadRequestException(
            `O roteiro Guest resultou em ${rawDays.length} dias, mas eram esperados ${totalDays}.`,
          );
        }
        continue;
      }

      const calendarAligned = alignGeneratedDaysToCalendar(
        rawDays,
        input.destinations,
      );
      if (calendarAligned.length < totalDays) {
        throw new BadRequestException(
          `O roteiro Guest resultou em ${calendarAligned.length} dias, mas eram esperados ${totalDays}.`,
        );
      }
      const normalizedDays = this.normalizeDays(
        calendarAligned,
        primaryDest,
        totalDays,
      );
      const incomplete = findIncompleteWindowDays(normalizedDays, {
        arrivalTime: input.destinations?.[0]?.arrivalTime,
        departureTime:
          input.destinations?.[input.destinations.length - 1]?.departureTime,
      });
      if (incomplete.length > 0) {
        this.logger.warn(
          `Geração Guest com dias fora da janela 09:00–20:00: ${incomplete.join(', ')} (tentativa ${attempt}/${maxAttempts}).`,
        );
        if (attempt >= maxAttempts) {
          throw new BadRequestException(
            `O roteiro Guest não cobriu 09:00–20:00 nos dias ${incomplete.join(', ')}.`,
          );
        }
        continue;
      }

      return {
        rawResponse: content,
        parsedData: { days: normalizedDays },
        tokensUsed,
        model: lastModel,
        provider: 'OPENAI',
      };
    }

    throw new BadRequestException(
      `O roteiro Guest resultou em ${lastReceivedDays} dias, mas eram esperados ${totalDays}.`,
    );
  }

  // ==========================================
  // CHUNKED GENERATION (Long trips > 5 days)
  // ==========================================

  private async executeChunkedItinerary(
    input: GenerateItineraryInput,
  ): Promise<AIProviderResult> {
    const { numberOfDays, destination } = input;
    const chunks = this.planItineraryChunks(input);

    this.logger.log(
      `Iniciando geração de roteiro longo (${numberOfDays} dias) em ${chunks.length} etapas sequenciais para máxima estabilidade e qualidade.`,
    );

    let totalTokens = 0;
    const chunkResults: any[][] = [];

    for (const chunk of chunks) {
      this.logger.log(
        `Disparando etapa: Dias ${chunk.startDay} a ${chunk.endDay} (${chunk.city || destination})...`,
      );

      const chunkPrompt = this.buildChunkPrompt(input, chunk);
      let attempts = 0;
      const maxAttempts = 3;
      let chunkSuccess = false;

      while (attempts < maxAttempts && !chunkSuccess) {
        attempts++;
        try {
          const response = await this.openai.chat.completions.create(
            {
              model: this.model,
              messages: [
                { role: 'system', content: this.getSystemPrompt() },
                { role: 'user', content: chunkPrompt },
              ],
              response_format: { type: 'json_object' },
              temperature: 0.7,
            },
            { timeout: 90000, maxRetries: 2 },
          );

          totalTokens += response.usage?.total_tokens || 0;
          const content = response.choices[0]?.message?.content;
          if (!content) throw new Error('Resposta vazia da OpenAI no chunk');

          const parsed = JSON.parse(content);
          const rawChunkDays = Array.isArray(parsed.days) ? parsed.days : [];

          const expectedCount = chunk.endDay - chunk.startDay + 1;
          if (rawChunkDays.length !== expectedCount) {
            throw new Error(
              `Esperava ${expectedCount} dias no chunk, recebeu ${rawChunkDays.length}`,
            );
          }

          const processedDays: any[] = [];
          rawChunkDays.forEach((d: any, idx: number) => {
            const currentDayNumber = chunk.startDay + idx;
            d.dayNumber = currentDayNumber;
            if (!d.destination) d.destination = chunk.city || destination;
            processedDays.push(d);
          });

          const incompleteChunk = findIncompleteWindowDays(processedDays);
          if (incompleteChunk.length > 0) {
            throw new Error(
              `Dias ${incompleteChunk.join(', ')} sem programação completa das 09:00 às 20:00`,
            );
          }

          this.logger.log(
            `Etapa Dias ${chunk.startDay} a ${chunk.endDay} (${chunk.city || destination}) concluída com sucesso!`,
          );
          chunkResults.push(processedDays);
          chunkSuccess = true;
        } catch (err: any) {
          this.logger.warn(
            `Falha na etapa Dias ${chunk.startDay}-${chunk.endDay} (tentativa ${attempts}/${maxAttempts}): ${err.message}`,
          );
          if (attempts >= maxAttempts) {
            throw new BadRequestException(
              `Falha na geração detalhada dos dias ${chunk.startDay} a ${chunk.endDay}: ${err.message}`,
            );
          }
        }
      }
    }

    const allDays = chunkResults.flat();
    allDays.sort((a, b) => (a.dayNumber || 0) - (b.dayNumber || 0));

    if (allDays.length !== numberOfDays) {
      throw new BadRequestException(
        `O roteiro longo resultou em ${allDays.length} dias, mas eram esperados ${numberOfDays}.`,
      );
    }

    const normalizedDays = this.normalizeDays(allDays, destination, numberOfDays);

    return {
      rawResponse: JSON.stringify({ days: normalizedDays }),
      parsedData: { days: normalizedDays },
      tokensUsed: totalTokens,
      model: this.model,
      provider: 'OPENAI',
    };
  }

  private async executeChunkedGuestItinerary(
    input: GenerateGuestItineraryInput,
    totalDays: number,
  ): Promise<AIProviderResult> {
    const chunks = this.planGuestChunks(input, totalDays);
    const primaryDest = input.destinations?.[0]?.name || 'Destino';

    this.logger.log(
      `Iniciando geração GuestJourney longa (${totalDays} dias) em ${chunks.length} etapas paralelas.`,
    );

    let totalTokens = 0;

    const chunkResults = await Promise.all(
      chunks.map(async (chunk) => {
        this.logger.log(
          `Disparando etapa Guest: Dias ${chunk.startDay} a ${chunk.endDay} (${chunk.city})...`,
        );

        const chunkPrompt = this.buildGuestChunkPrompt(input, chunk, totalDays);
        let attempts = 0;
        const maxAttempts = 3;

        while (attempts < maxAttempts) {
          attempts++;
          try {
            const response = await this.openai.chat.completions.create(
              {
                model: this.model,
                messages: [
                  { role: 'system', content: this.getGuestSystemPrompt() },
                  { role: 'user', content: chunkPrompt },
                ],
                response_format: { type: 'json_object' },
                temperature: 0.7,
              },
              { timeout: 120000, maxRetries: 2 },
            );

            totalTokens += response.usage?.total_tokens || 0;
            const content = response.choices[0]?.message?.content;
            if (!content) throw new Error('Resposta vazia da OpenAI no chunk');

            const parsed = JSON.parse(content);
            const rawChunkDays = Array.isArray(parsed.days) ? parsed.days : [];
            const expectedCount = chunk.endDay - chunk.startDay + 1;

            if (rawChunkDays.length !== expectedCount) {
              throw new Error(
                `Esperava ${expectedCount} dias no chunk, recebeu ${rawChunkDays.length}`,
              );
            }

            const processedDays: any[] = [];
            rawChunkDays.forEach((d: any, idx: number) => {
              const currentDayNumber = chunk.startDay + idx;
              d.dayNumber = currentDayNumber;
              if (!d.destination) d.destination = chunk.city;
              processedDays.push(d);
            });

            const incomplete = findIncompleteWindowDays(processedDays);
            if (incomplete.length > 0) {
              throw new Error(
                `Dias ${incomplete.join(', ')} sem programação completa das 09:00 às 20:00`,
              );
            }

            this.logger.log(
              `Etapa Guest Dias ${chunk.startDay} a ${chunk.endDay} (${chunk.city}) concluída!`,
            );
            return processedDays;
          } catch (err: any) {
            this.logger.warn(
              `Falha na etapa Guest Dias ${chunk.startDay}-${chunk.endDay} (tentativa ${attempts}/${maxAttempts}): ${err.message}`,
            );
            if (attempts >= maxAttempts) {
              throw new BadRequestException(
                `Falha na geração detalhada dos dias ${chunk.startDay} a ${chunk.endDay}: ${err.message}`,
              );
            }
          }
        }
        return [];
      }),
    );

    const allDays = chunkResults.flat();
    allDays.sort((a, b) => (a.dayNumber || 0) - (b.dayNumber || 0));

    if (allDays.length < totalDays) {
      throw new BadRequestException(
        `O roteiro Guest resultou em ${allDays.length} dias, mas eram esperados ${totalDays}.`,
      );
    }

    const calendarAligned = alignGeneratedDaysToCalendar(
      allDays,
      input.destinations,
    );
    const normalizedDays = this.normalizeDays(
      calendarAligned,
      primaryDest,
      totalDays,
    );

    return {
      rawResponse: JSON.stringify({ days: normalizedDays }),
      parsedData: { days: normalizedDays },
      tokensUsed: totalTokens,
      model: this.model,
      provider: 'OPENAI',
    };
  }

  // ==========================================
  // CHUNK PLANNING HELPERS
  // ==========================================

  private planItineraryChunks(input: GenerateItineraryInput): Array<{
    startDay: number;
    endDay: number;
    city: string;
    isFirst: boolean;
    isLast: boolean;
    previousCity?: string;
  }> {
    const { numberOfDays, destination, travelProfile } = input;
    const destinations =
      input.destinations || travelProfile?.destinations || travelProfile?.tripPreferences?.destinations;

    if (Array.isArray(destinations) && destinations.length > 1) {
      const chunks: any[] = [];
      let currentDay = 1;
      let prevCity: string | undefined = undefined;

      for (let i = 0; i < destinations.length; i++) {
        const dest = destinations[i];
        const daysInCity = dest.numberOfDays || dest.days || 3;
        const startDay = currentDay;
        const endDay = Math.min(numberOfDays, currentDay + daysInCity - 1);

        chunks.push({
          startDay,
          endDay,
          city: dest.city || dest.name,
          isFirst: i === 0,
          isLast: i === destinations.length - 1 || endDay >= numberOfDays,
          previousCity: prevCity,
        });

        prevCity = dest.city || dest.name;
        currentDay = endDay + 1;
        if (currentDay > numberOfDays) break;
      }
      return chunks;
    }

    // Default uniform chunking by 3-4 days
    const chunks: any[] = [];
    const chunkSize = 3;
    let day = 1;

    while (day <= numberOfDays) {
      const startDay = day;
      const endDay = Math.min(numberOfDays, day + chunkSize - 1);
      chunks.push({
        startDay,
        endDay,
        city: destination,
        isFirst: startDay === 1,
        isLast: endDay === numberOfDays,
      });
      day = endDay + 1;
    }

    return chunks;
  }

  private planGuestChunks(
    input: GenerateGuestItineraryInput,
    totalDays: number,
  ): Array<{
    startDay: number;
    endDay: number;
    city: string;
    isFirst: boolean;
    isLast: boolean;
    previousCity?: string;
  }> {
    const destinations = input.destinations || [];
    const calendar = buildGuestDayCalendar(destinations);

    if (calendar.length > 0 && destinations.length > 1) {
      const chunks: any[] = [];
      let prevCity: string | undefined = undefined;
      let rangeStart = 0;

      while (rangeStart < calendar.length) {
        const city = calendar[rangeStart].destination;
        let rangeEnd = rangeStart;
        while (
          rangeEnd + 1 < calendar.length &&
          calendar[rangeEnd + 1].destination === city
        ) {
          rangeEnd += 1;
        }

        // Keep chunk size manageable for the model (~3 days).
        let cursor = rangeStart;
        while (cursor <= rangeEnd) {
          const startDay = calendar[cursor].dayNumber;
          const endIdx = Math.min(cursor + 2, rangeEnd);
          const endDay = calendar[endIdx].dayNumber;
          chunks.push({
            startDay,
            endDay,
            city,
            isFirst: startDay === 1,
            isLast: endDay === totalDays,
            previousCity: prevCity,
          });
          cursor = endIdx + 1;
        }

        prevCity = city;
        rangeStart = rangeEnd + 1;
      }

      return chunks;
    }

    const chunks: any[] = [];
    const chunkSize = 3;
    let day = 1;
    const city = destinations[0]?.city || destinations[0]?.name || 'Destino';

    while (day <= totalDays) {
      const startDay = day;
      const endDay = Math.min(totalDays, day + chunkSize - 1);
      chunks.push({
        startDay,
        endDay,
        city,
        isFirst: startDay === 1,
        isLast: endDay === totalDays,
      });
      day = endDay + 1;
    }

    return chunks;
  }

  // ==========================================
  // NORMALIZATION
  // ==========================================

  private normalizeDays(
    rawDays: any[],
    defaultDestination: string,
    expectedCount: number,
  ): any[] {
    return rawDays.map((day: any, idx: number) => {
      const dayNumber = day.dayNumber || idx + 1;
      const dayDest = day.destination || defaultDestination;
      const localCurrency = inferCurrency(dayDest);

      const items = Array.isArray(day.items) ? day.items : [];
      const normalizedItems = items.map((item: any, itemIdx: number) => {
        const category = normalizeCategory(item.category);
        const costNum = Number(item.cost ?? item.estimatedCost ?? 0);
        const validCost = Number.isFinite(costNum) ? Math.max(0, costNum) : 0;
        const itemCurrency = item.currency || localCurrency || null;

        const timeLabel =
          item.timeLabel &&
          typeof item.timeLabel === 'string' &&
          item.timeLabel.trim()
            ? item.timeLabel.trim()
            : null;

        const duration = Number.isFinite(Number(item.duration))
          ? Number(item.duration)
          : this.inferDuration(category, item.period);

        return {
          title: String(item.title || 'Experiência').trim(),
          category,
          timeLabel,
          duration,
          period: String(item.period || 'Manhã').trim(),
          location: String(item.location || dayDest).trim(),
          description: String(item.description || '').trim(),
          cost: validCost,
          currency: itemCurrency ? String(itemCurrency).toUpperCase().trim() : null,
          notes: String(item.notes || '').trim(),
          sourceType: item.sourceType || 'AI',
          sourceId: item.sourceId || null,
          providerPlaceId: item.providerPlaceId || null,
          order: itemIdx + 1,
        };
      });

      return {
        dayNumber,
        date: day.date,
        destination: dayDest,
        title: String(day.title || `Dia ${dayNumber}`).trim(),
        description: String(day.description || '').trim(),
        items: normalizedItems,
      };
    });
  }

  private inferDuration(category: ItineraryCategory, period?: string): number {
    switch (category) {
      case ItineraryCategory.CAFE:
        return 45;
      case ItineraryCategory.RESTAURANT:
        return 90;
      case ItineraryCategory.MUSEUM:
      case ItineraryCategory.TOURIST_ATTRACTION:
        return 120;
      case ItineraryCategory.TRANSPORT:
        return 150;
      case ItineraryCategory.BAR:
      case ItineraryCategory.NIGHTLIFE:
        return 90;
      case ItineraryCategory.PARK:
        return 75;
      default:
        return 60;
    }
  }

  // ==========================================
  // PROMPTS
  // ==========================================

  private getSystemPrompt(): string {
    return `Você é o Especialista Chefe em Roteiros e Curador de Viagens da 2GO.
Sua missão é criar roteiros de viagem personalizados, cronologicamente precisos, harmoniosos e altamente acionáveis para qualquer destino do mundo, integrando prioritariamente o acervo curado da biblioteca 2GO com a inteligência do modelo.

DIRETRIZES DE ESTRUTURA DIÁRIA (OBRIGATÓRIO, DAS 09:00 ÀS 20:00):
Cada dia precisa de programação contínua e completa das 09:00 às 20:00. O primeiro item começa às 09:00 e o último termina às 20:00 ou depois, salvo chegada depois das 09:00 ou partida antes das 20:00.
1. CAFÉ DA MANHÃ às 09:00: cafeteria ou bistrô local autêntico.
2. BLOCO DA MANHÃ: atrações ou passeios depois do café.
3. ALMOÇO no meio do dia.
4. BLOCO DA TARDE: atrações ou experiências.
5. JANTAR até 20:00: o dia não termina à tarde. O último horário do dia cobre 20:00.

INTEGRAÇÃO COM A BIBLIOTECA 2GO (PRIORIDADE ABSOLUTA):
- Quando houver atrações e restaurantes cadastrados na biblioteca 2GO informados no contexto, você DEVE priorizá-los e incluí-los no roteiro.
- Para itens da biblioteca 2GO: preserve o nome e o endereço exatos, e defina sourceType: "BASE_TRIP" e sourceId: "[id da biblioteca]".
- Para itens adicionais sugeridos pela IA: complete a ordem, transfers e o que faltar com seu conhecimento especialista, definindo sourceType: "AI", sourceId: null, providerPlaceId: null.
- ZERO PLACE ID SINTÉTICO: providerPlaceId deve ser nulo se não veio especificado na biblioteca 2GO. NUNCA invente Place IDs fictícios!

REGRAS DE CONTEÚDO PARA CADA ATIVIDADE:
- title: Nome específico, autêntico e real do local ou experiência (NUNCA genérico como "Visitar um museu" ou "Almoço em restaurante local").
- category: Exclusivamente um dos ENUMs: TOURIST_ATTRACTION, MUSEUM, RESTAURANT, CAFE, BAR, BEACH, PARK, SHOPPING, EXPERIENCE, TRANSPORT, EVENT, NIGHTLIFE, FREE_ACTIVITY, PAID_ACTIVITY.
- timeLabel: Faixa horária sequencial e realista (ex: "09:00 - 10:30", "12:30 - 14:00", "19:00 - 20:00"). A janela diária é 09:00–20:00.
- duration: Duração em minutos inteiros (ex: 45, 60, 90, 120).
- period: "Manhã", "Almoço", "Tarde", "Pausa", "Jantar" ou "Noite".
- location: Endereço completo, bairro ou referência geográfica verificável no destino.
- description: 3–6 frases em pt-BR, estilo guia 2GO, prontas para o bloco editorial da tela Detalhes (contexto do lugar + o que experimentar + vibe). NÃO repetir endereço, horário, faixa de preço nem rating.
- cost: Custo estimado por pessoa em moeda local (número decimal, 0 para gratuitas).
- currency: Código ISO da moeda local oficial do destino (ex: BRL no Brasil, USD nos EUA, EUR na Europa, JPY no Japão, etc.). NUNCA assuma EUR ou BRL se o destino for de outro país!
- notes: Texto estruturado com Deslocamento, Reserva/Ingresso, Dica útil e Alternativa (operacional — não substitui a description da tela Detalhes).

FATOS VERIFICADOS (MAPS / BIBLIOTECA — NÃO INVENTAR):
- Nunca invente rating, horário de funcionamento, priceLevel ($$), fotos, avaliações de usuários ou Place IDs.
- Esses campos são anexados depois via providerPlaceId / Google Places ou vêm da biblioteca 2GO.

IMPORTANTE:
- Não crie horários sobrepostos.
- Adapte o primeiro dia conforme horário real de chegada e o último dia conforme partida.
- Retorne EXATAMENTE no seguinte formato JSON, sem nenhum texto fora das chaves:
{
  "days": [
    {
      "dayNumber": 1,
      "date": "YYYY-MM-DD",
      "destination": "Nome da Cidade / Região",
      "title": "Título expressivo e elegante do dia",
      "description": "Resumo executivo do dia: foco temático, logística e objetivo principal.",
      "items": [
        {
          "title": "Nome Exato do Local ou Experiência",
          "category": "CAFE",
          "timeLabel": "09:00 - 10:00",
          "duration": 60,
          "period": "Manhã",
          "location": "Rua / Bairro / Cidade",
          "description": "3–6 frases editoriais em pt-BR para a tela Detalhes (sem rating/horário/preço/reviews inventados).",
          "cost": 10.0,
          "currency": "MOEDA_LOCAL_ISO",
          "notes": "Deslocamento: caminhada curta do hotel. Reserva: Acesso livre.",
          "sourceType": "BASE_TRIP",
          "sourceId": "id-se-da-biblioteca-ou-null",
          "providerPlaceId": null
        }
      ]
    }
  ]
}`;
  }

  private getGuestSystemPrompt(): string {
    return this.getSystemPrompt();
  }

  private formatBlogContext(blogContext: unknown, city?: string): string {
    const destinations = (blogContext as any)?.destinations;
    if (!Array.isArray(destinations) || destinations.length === 0) return '';
    const selected = city
      ? destinations.filter((entry: any) =>
          String(entry?.destination || '')
            .toLowerCase()
            .includes(String(city).toLowerCase()) ||
          String(city)
            .toLowerCase()
            .includes(String(entry?.destination || '').toLowerCase()),
        )
      : destinations;
    const rows = selected.length ? selected : destinations;
    let text =
      '\n### BLOG DO SITE 2GO (BASE OBRIGATÓRIA — leia e mescle com o questionário):\n';
    for (const entry of rows) {
      text += `\nDestino do blog: ${entry.destination}\n`;
      for (const guide of entry.guides || []) {
        text += `Guia: ${guide.title || guide.city}\n`;
        if (guide.summaryText) text += `${guide.summaryText}\n`;
        if (guide.intro) text += `${guide.intro}\n`;
        if (guide.idealDays) text += `Duração sugerida: ${guide.idealDays}\n`;
        for (const attraction of guide.attractions || []) {
          text += `- Atração: ${attraction.name}. ${attraction.desc || ''} ${attraction.tip2GO || ''}\n`;
        }
        for (const day of guide.suggestedItinerary || []) {
          text += `- ${day.day}: ${day.title}. ${day.details || ''}\n`;
        }
        if (Array.isArray(guide.gastronomy)) {
          text += `Gastronomia: ${guide.gastronomy.join('; ')}\n`;
        }
      }
      for (const cms of entry.cmsDestinations || []) {
        text += `Ficha: ${cms.name}. ${cms.longDescription || cms.description || ''}\n`;
        for (const attraction of cms.attractions || []) {
          text += `- ${attraction.title}: ${attraction.desc || ''}\n`;
        }
        for (const restaurant of cms.restaurants || []) {
          text += `- Restaurante: ${restaurant.name}. ${restaurant.desc || ''}\n`;
        }
      }
      for (const itinerary of entry.itineraries || []) {
        text += `Roteiro do blog: ${itinerary.title}. ${itinerary.desc || ''}\n`;
        for (const day of itinerary.days || []) {
          const events = (day.events || [])
            .map((event: any) => `${event.time} ${event.title}`)
            .join('; ');
          text += `- ${day.day} ${day.title}: ${events}\n`;
        }
      }
      for (const post of entry.blogPosts || []) {
        text += `Artigo: ${post.title}. ${post.excerpt || ''} ${post.content || ''}\n`;
      }
    }
    text +=
      '\nUse esses lugares, bairros e ritmos como base. A OpenAI monta o plano final, completo, das 09:00 às 20:00.\n';
    return text;
  }

  private buildPrompt(input: GenerateItineraryInput): string {
    const { destination, numberOfDays, travelProfile, baseTrip } = input;
    const localCurrency = inferCurrency(destination);

    let prompt = `Crie um roteiro completo de ${numberOfDays} dias para ${destination}.\n`;
    prompt += localCurrency
      ? `Moeda local oficial para estimativas: ${localCurrency}.\n\n`
      : `Moeda local para estimativas: identifique e utilize a moeda oficial (código ISO) do destino/país informado.\n\n`;

    if (travelProfile) {
      prompt += `### Perfil do Usuário e Preferências:\n`;
      prompt += `- Estilos de viagem: ${travelProfile.preferredStyles?.join(', ') || travelProfile.travelStyle || 'Confortável'}\n`;
      prompt += `- Companhia: ${travelProfile.travelCompanions?.join(', ') || 'Adultos'}\n`;
      prompt += `- Orçamento: ${travelProfile.budgetLevel || 'Médio'}\n`;
      prompt += `- Clima preferido: ${travelProfile.preferredClimate?.join(', ') || 'Qualquer'}\n`;
      prompt += `- Ritmo: ${travelProfile.prefersRelaxing ? 'Mais relaxante e sem pressa' : 'Mais ativo e dinâmico'}\n`;
      if (travelProfile.tripPreferences?.interests || travelProfile.interests) {
        prompt += `- Interesses prioritários: ${(travelProfile.tripPreferences?.interests || travelProfile.interests)?.join(', ')}\n`;
      }
      if (travelProfile.tripPreferences?.activityHours) {
        prompt += `- Janela diária de atividades: das ${travelProfile.tripPreferences.activityHours.startTime || '09:00'} às ${travelProfile.tripPreferences.activityHours.endTime || '18:30'}\n`;
      }
      if (travelProfile.editorialBrief) {
        prompt += `- Briefing editorial: ${travelProfile.editorialBrief}\n`;
      }
      prompt += `\n`;
    }

    prompt += this.formatBlogContext(input.blogContext);

    if (baseTrip) {
      prompt += `### Referência Curada Base (BaseTrip):\n`;
      prompt += `Use as seguintes atrações e restaurantes como inspiração principal recomendada:\n`;
      prompt += JSON.stringify(baseTrip, null, 2);
      prompt += `\n\n`;
    }

    prompt += `Retorne exatamente ${numberOfDays} dias consecutivos com a programação detalhada solicitada, adaptada ao ritmo e janela de horários, sem sobreposição horária.`;

    return prompt;
  }

  private buildChunkPrompt(
    input: GenerateItineraryInput,
    chunk: {
      startDay: number;
      endDay: number;
      city: string;
      isFirst: boolean;
      isLast: boolean;
      previousCity?: string;
    },
  ): string {
    const { destination, numberOfDays, travelProfile } = input;
    const localCurrency = inferCurrency(chunk.city || destination);
    const expectedDaysCount = chunk.endDay - chunk.startDay + 1;

    let prompt = `ESTE É O PLANEJAMENTO DA ETAPA: DIAS ${chunk.startDay} A ${chunk.endDay} (Total do roteiro: ${numberOfDays} dias).\n`;
    prompt += `Destino principal do roteiro: ${destination}.\n`;
    prompt += `Cidade desta etapa: ${chunk.city || destination}.\n`;
    prompt += localCurrency
      ? `Moeda local oficial desta etapa: ${localCurrency}.\n\n`
      : `Moeda local para estimativas: identifique a moeda oficial (código ISO) de ${chunk.city || destination}.\n\n`;

    if (travelProfile) {
      prompt += `### Perfil do Viajante:\n`;
      prompt += `- Estilo: ${travelProfile.travelStyle || travelProfile.preferredStyles?.join(', ') || 'Confortável'}\n`;
      prompt += `- Orçamento: ${travelProfile.budgetLevel || 'Médio'}\n`;
      prompt += `- Interesses: ${(travelProfile.interests || travelProfile.tripPreferences?.interests)?.join(', ') || 'Cultura, Gastronomia, História'}\n`;
      if (travelProfile.tripPreferences?.activityHours) {
        prompt += `- Janela diária: ${travelProfile.tripPreferences.activityHours.startTime || '09:00'} às ${travelProfile.tripPreferences.activityHours.endTime || '18:30'}\n`;
      }
      prompt += `\n`;
    }

    if (chunk.isFirst) {
      prompt += `ORIENTAÇÃO DO DIA ${chunk.startDay} (Chegada): O viajante desembarca no destino. Inclua transfer/aeroporto, check-in no hotel, caminhada leve de aclimatação e jantar de boas-vindas.\n`;
    } else if (chunk.previousCity) {
      prompt += `ORIENTAÇÃO DO DIA ${chunk.startDay} (Transferência de Cidade): O dia inicia com o deslocamento saindo de ${chunk.previousCity} com destino a ${chunk.city}. Inclua a atividade de transporte (ex: trem, voo ou transfer), tempo de estação/aeroporto, check-in no novo hotel e programação da tarde/noite já na nova cidade.\n`;
    }

    if (chunk.isLast) {
      prompt += `ORIENTAÇÃO DO DIA ${chunk.endDay} (Despedida): Dia de encerramento da viagem. Inclua últimas compras ou café especial, check-out do hotel e transfer para o aeroporto/estação de partida.\n`;
    }

    const currencyInstruction = localCurrency ? `cost em ${localCurrency}, currency="${localCurrency}"` : `cost em moeda local, currency no código ISO oficial do destino`;

    prompt += this.formatBlogContext(input.blogContext, chunk.city);

    prompt += `\nCOMANDO:
Gere EXATAMENTE ${expectedDaysCount} dias no JSON: começando no dayNumber ${chunk.startDay} até o dayNumber ${chunk.endDay}.
Cada dia deve começar às 09:00 e seguir completo até 20:00, com refeições e atrações sem sobreposição horária.
Todos com timeLabel sequencial, duration em minutos, ${currencyInstruction}, e notes detalhadas com deslocamento, regras de reserva e alternativas.`;

    return prompt;
  }

  private buildGuestPrompt(input: GenerateGuestItineraryInput): string {
    const {
      destinations,
      travelers,
      interests,
      activityHours,
      budgetLevel,
      travelStyle,
      curatedContext,
    } = input;

    const primaryDest = destinations[0]?.name || 'Destino';
    const localCurrency = inferCurrency(primaryDest);
    const totalDays = this.calculateGuestTotalDays(input);
    const calendar = buildGuestDayCalendar(destinations);
    const arrivalDate =
      destinations.map((d) => d.arrivalDate).filter(Boolean).sort()[0] ||
      calendar[0]?.date;
    const departureDate =
      destinations
        .map((d) => d.departureDate)
        .filter(Boolean)
        .sort()
        .slice(-1)[0] || calendar[calendar.length - 1]?.date;

    let prompt = `Crie um roteiro completo e hiperdetalhado para os seguintes destinos:\n\n`;

    prompt += `### Destinos e Cronograma:\n`;
    destinations.forEach((d, idx) => {
      prompt += `${idx + 1}. ${d.name}\n`;
      if (d.arrivalDate)
        prompt += `   - Chegada: ${d.arrivalDate}${d.arrivalTime ? ` às ${d.arrivalTime}` : ''}\n`;
      if (d.departureDate)
        prompt += `   - Partida: ${d.departureDate}${d.departureTime ? ` às ${d.departureTime}` : ''}\n`;
    });

    prompt += `\n### Duração inclusiva:\n`;
    prompt += `- Total: exatamente ${totalDays} dias de calendário, da chegada até a partida, incluindo o dia de chegada e o dia de partida.\n`;
    if (arrivalDate) prompt += `- Chegada: ${arrivalDate}\n`;
    if (departureDate) prompt += `- Partida: ${departureDate}\n`;
    prompt += `- Este total NÃO é o número de noites. Não omita o dia de partida.\n`;
    if (calendar.length > 0 && calendar[0].date) {
      prompt += `- Dias obrigatórios:\n`;
      calendar.forEach((slot) => {
        prompt += `  ${slot.dayNumber}. ${slot.date} — ${slot.destination}\n`;
      });
    }
    prompt += `\n`;

    prompt += `\n### Viajantes:\n`;
    const parts: string[] = [];
    if (travelers.adults > 0) parts.push(`${travelers.adults} adulto(s)`);
    if (travelers.children > 0) parts.push(`${travelers.children} criança(s)`);
    if (travelers.elders > 0) parts.push(`${travelers.elders} idoso(s)`);
    prompt += `- Composição: ${parts.join(', ') || '1 adulto'}\n`;

    if (interests && interests.length > 0) {
      prompt += `- Interesses prioritários: ${interests.join(', ')}\n`;
    }

    if (activityHours && (activityHours.startTime || activityHours.endTime)) {
      prompt += `- Janela diária preferida de atividades: das ${activityHours.startTime || '09:00'} às ${activityHours.endTime || '18:30'}\n`;
    }

    if (budgetLevel) {
      prompt += `- Nível de orçamento: ${budgetLevel}\n`;
    }

    if (travelStyle) {
      prompt += `- Estilo de viagem: ${travelStyle}\n`;
    }

    prompt += localCurrency
      ? `- Moeda local para estimativas: ${localCurrency}\n\n`
      : `- Moeda local para estimativas: identifique a moeda oficial (código ISO) de cada destino informado.\n\n`;

    prompt += this.formatBlogContext(input.blogContext);

    if (curatedContext && curatedContext.destinations) {
      prompt += `### BIBLIOTECA DE CURADORIA 2GO (INDICAÇÕES PRÓPRIAS E SESSÃO ESCRITA):\n`;
      for (const destCtx of curatedContext.destinations) {
        prompt += `\nDestino: ${destCtx.destinationName} (Cobertura: ${destCtx.coverage})\n`;
        if (destCtx.bestBaseTrip) {
          const bt = destCtx.bestBaseTrip.baseTrip;
          prompt += `[Roteiro Base / Sessão Escrita 2GO - ID: ${bt.id}] ${bt.title}\n`;
          if (bt.shortDescription) prompt += `Resumo: ${bt.shortDescription}\n`;
          if (bt.fullDescription) prompt += `Sessão Escrita do Destino / Guia: ${bt.fullDescription}\n`;
        }
        if (destCtx.attractions?.length) {
          prompt += `\n[Indicações 2GO - Pontos Turísticos / Atrações da Biblioteca]:\n`;
          destCtx.attractions.forEach((a) => {
            const attr = a.attraction;
            prompt += `- ${attr.name} (ID: ${attr.id}) | Endereço: ${attr.address || 'N/A'} | Categoria: ${attr.category || 'Atração'} | Ingresso: ${attr.requiresTicket ? 'Sim' : 'Não'}${attr.providerPlaceId ? ` | PlaceID: ${attr.providerPlaceId}` : ''}\n`;
          });
        }
        if (destCtx.restaurants?.length) {
          prompt += `\n[Indicações 2GO - Restaurantes / Gastronomia da Biblioteca]:\n`;
          destCtx.restaurants.forEach((r) => {
            const rest = r.restaurant;
            prompt += `- ${rest.name} (ID: ${rest.id}) | Endereço: ${rest.address || 'N/A'} | Cozinha: ${rest.cuisineType || 'Local'} | Faixa: ${rest.priceRange || rest.priceLevel || 'Média'}${rest.recommendedDish ? ` | Especialidade: ${rest.recommendedDish}` : ''}${rest.providerPlaceId ? ` | PlaceID: ${rest.providerPlaceId}` : ''}\n`;
          });
        }
        if (destCtx.knowledgeArticles?.length) {
          prompt += `\n[Artigos de Conhecimento 2GO / Dicas do Destino]:\n`;
          destCtx.knowledgeArticles.forEach((ka: any) => {
            prompt += `- Artigo: ${ka.title} (${ka.category}): ${ka.summary || ka.content?.slice(0, 300)}\n`;
          });
        }
      }
      prompt += `\n`;
    }

    prompt += `\nCOMANDOS OBRIGATÓRIOS PARA CADA DIA:
1. Cada dia começa às 09:00 e termina às 20:00, com atividades contínuas. Use o conteúdo do blog do destino como base e mescle com o questionário e a ordem dos destinos.
2. Incorpore prioritariamente as atrações e restaurantes acima da Biblioteca 2GO (com seus nomes e endereços exatos).
3. Para itens da Biblioteca 2GO, defina sourceType="BASE_TRIP" e sourceId="[id da biblioteca]". Para novos itens sugeridos pela IA, defina sourceType="AI", sourceId=null, providerPlaceId=null (SEM Place IDs inventados).
4. Retorne a resposta exclusivamente no JSON estruturado com horários sequenciais realistas.
5. Retorne exatamente ${totalDays} dias consecutivos no JSON (dayNumber 1 até ${totalDays}), cobrindo cada data da chegada até a partida, inclusive.`;

    return prompt;
  }

  private buildGuestChunkPrompt(
    input: GenerateGuestItineraryInput,
    chunk: {
      startDay: number;
      endDay: number;
      city: string;
      isFirst: boolean;
      isLast: boolean;
      previousCity?: string;
    },
    totalDays: number,
  ): string {
    const { travelers, interests, activityHours, budgetLevel, travelStyle } = input;
    const localCurrency = inferCurrency(chunk.city);
    const expectedDaysCount = chunk.endDay - chunk.startDay + 1;

    let prompt = `ESTE É O PLANEJAMENTO DA ETAPA: DIAS ${chunk.startDay} A ${chunk.endDay} (Total do roteiro: ${totalDays} dias).\n`;
    prompt += `Cidade desta etapa: ${chunk.city}.\n`;
    prompt += localCurrency
      ? `Moeda local oficial desta etapa: ${localCurrency}.\n\n`
      : `Moeda local para estimativas: identifique a moeda oficial (código ISO) de ${chunk.city}.\n\n`;

    prompt += `### Perfil dos Viajantes:\n`;
    prompt += `- Composição: ${travelers.adults} adulto(s), ${travelers.children || 0} criança(s), ${travelers.elders || 0} idoso(s)\n`;
    prompt += `- Interesses: ${interests?.join(', ') || 'Cultura, Gastronomia, História'}\n`;
    prompt += `- Orçamento: ${budgetLevel || 'Médio'}\n`;
    prompt += `- Estilo: ${travelStyle || 'Confortável'}\n`;
    if (activityHours?.startTime || activityHours?.endTime) {
      prompt += `- Janela de atividades: ${activityHours.startTime || '09:00'} às ${activityHours.endTime || '18:30'}\n`;
    }
    prompt += `\n`;

    prompt += this.formatBlogContext(input.blogContext, chunk.city);

    if (input.curatedContext && input.curatedContext.destinations) {
      const destCtx = input.curatedContext.destinations.find(
        (d) =>
          d.destinationName?.toLowerCase().includes(chunk.city.toLowerCase()) ||
          chunk.city.toLowerCase().includes(d.destinationName?.toLowerCase() || ''),
      );
      if (destCtx) {
        if (destCtx.bestBaseTrip) {
          const bt = destCtx.bestBaseTrip.baseTrip;
          prompt += `### Base Curada 2GO para ${chunk.city} (ID: ${bt.id}): ${bt.title}\n`;
          if (bt.shortDescription) prompt += `Resumo: ${bt.shortDescription}\n`;
          if (bt.fullDescription) prompt += `Sessão Escrita: ${bt.fullDescription}\n`;
        }
        if (destCtx.attractions?.length) {
          prompt += `Atrações Recomendadas da Biblioteca 2GO:\n`;
          destCtx.attractions.slice(0, 8).forEach((a) => {
            prompt += `- ${a.attraction.name} (ID: ${a.attraction.id}) | Endereço: ${a.attraction.address || 'N/A'} | Categoria: ${a.attraction.category}\n`;
          });
        }
        if (destCtx.restaurants?.length) {
          prompt += `Restaurantes Recomendados da Biblioteca 2GO:\n`;
          destCtx.restaurants.slice(0, 5).forEach((r) => {
            prompt += `- ${r.restaurant.name} (ID: ${r.restaurant.id}) | Endereço: ${r.restaurant.address || 'N/A'} | Cozinha: ${r.restaurant.cuisineType || 'Local'}\n`;
          });
        }
        if (destCtx.knowledgeArticles?.length) {
          prompt += `Dicas e Artigos de Conhecimento 2GO:\n`;
          destCtx.knowledgeArticles.forEach((ka: any) => {
            prompt += `- ${ka.title}: ${ka.summary || ka.content?.slice(0, 200)}\n`;
          });
        }
        prompt += `\n`;
      }
    }

    if (chunk.isFirst) {
      prompt += `ORIENTAÇÃO DO DIA ${chunk.startDay} (Chegada): Primeiro dia no destino. Inclua transfer de chegada, check-in no hotel, caminhada de aclimatação e jantar de boas-vindas.\n`;
    } else if (chunk.previousCity) {
      prompt += `ORIENTAÇÃO DO DIA ${chunk.startDay} (Transferência): Viagem saindo de ${chunk.previousCity} com destino a ${chunk.city}. Inclua a atividade de transporte (trem, voo ou transfer), tempo de estação/aeroporto, check-in no hotel e programação da tarde/noite já em ${chunk.city}.\n`;
    }

    if (chunk.isLast) {
      prompt += `ORIENTAÇÃO DO DIA ${chunk.endDay} (Despedida): Dia de encerramento da viagem. Inclua últimas compras ou café especial, check-out do hotel e transfer para o aeroporto de partida.\n`;
    }

    const currencyInstruction = localCurrency ? `cost em ${localCurrency}, currency="${localCurrency}"` : `cost em moeda local, currency no código ISO oficial do destino`;

    prompt += `\nCOMANDO:
Gere EXATAMENTE ${expectedDaysCount} dias no JSON: começando no dayNumber ${chunk.startDay} até o dayNumber ${chunk.endDay}.
Cada dia começa às 09:00 e termina às 20:00, com atividades contínuas. Use o blog do destino como base.
Priorize fortemente as atrações e restaurantes da Biblioteca 2GO (marcando sourceType="BASE_TRIP" e sourceId="[id]").
Sem Place IDs sintéticos (providerPlaceId deve ser nulo se não veio da biblioteca).
Todos os itens com timeLabel sequencial, duration em minutos, ${currencyInstruction} e notes práticas.`;

    return prompt;
  }
}
