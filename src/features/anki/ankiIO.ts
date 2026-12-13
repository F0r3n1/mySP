import type { AnkiCard } from '../../types/domain';

export interface ImportedCardDraft {
  front: string;
  back: string;
  hint?: string;
  tags: string[];
}

function normalizeTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => String(item).trim())
      .filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(/[;,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function escapeCsvField(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function serializeCardsToJson(cards: AnkiCard[], deckTitle?: string): string {
  return JSON.stringify(
    {
      deck: deckTitle ?? 'Anki Deck',
      exportedAt: new Date().toISOString(),
      cards: cards.map((card) => ({
        front: card.front,
        back: card.back,
        hint: card.hint ?? '',
        tags: card.tags,
      })),
    },
    null,
    2
  );
}

export function serializeCardsToCsv(cards: AnkiCard[]): string {
  const header = 'front,back,hint,tags';
  const rows = cards.map((card) =>
    [
      escapeCsvField(card.front),
      escapeCsvField(card.back),
      escapeCsvField(card.hint ?? ''),
      escapeCsvField(card.tags.join('; ')),
    ].join(',')
  );
  return [header, ...rows].join('\r\n');
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/)[0] ?? '';
  let inQuotes = false;
  let tabs = 0;
  let semicolons = 0;
  let commas = 0;
  for (let i = 0; i < firstLine.length; i += 1) {
    const ch = firstLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '\t') tabs += 1;
      else if (ch === ';') semicolons += 1;
      else if (ch === ',') commas += 1;
    }
  }
  if (tabs >= semicolons && tabs >= commas && tabs > 0) return '\t';
  if (semicolons > commas) return ';';
  return ',';
}

function parseDelimitedRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) rows.push(row);
  return rows;
}

export function parseCardsImport(rawText: string): ImportedCardDraft[] {
  const clean = rawText.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  if (clean.startsWith('[') || clean.startsWith('{')) {
    try {
      const parsed = JSON.parse(clean) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { cards?: unknown[] }).cards)
          ? (parsed as { cards: unknown[] }).cards
          : [];

      return list
        .map((item): ImportedCardDraft | null => {
          if (!item || typeof item !== 'object') return null;
          const record = item as Record<string, unknown>;
          const front = String(record.front ?? record.question ?? record['вопрос'] ?? '').trim();
          const back = String(record.back ?? record.answer ?? record['ответ'] ?? '').trim();
          if (!front || !back) return null;
          const hintRaw = String(record.hint ?? record['подсказка'] ?? '').trim();
          return {
            front,
            back,
            hint: hintRaw || undefined,
            tags: normalizeTags(record.tags ?? record['теги']),
          };
        })
        .filter((item): item is ImportedCardDraft => item !== null);
    } catch {
      // Fallback to CSV parsing if malformed JSON
    }
  }

  const delimiter = detectDelimiter(clean);
  const rows = parseDelimitedRows(clean, delimiter);
  if (rows.length === 0) return [];

  const firstRowLower = rows[0].map((c) => c.toLowerCase());
  const frontHeaders = ['front', 'question', 'вопрос'];
  const backHeaders = ['back', 'answer', 'ответ'];
  const hintHeaders = ['hint', 'подсказка'];
  const tagHeaders = ['tags', 'tag', 'теги'];

  const hasHeader =
    firstRowLower.some((h) => frontHeaders.includes(h)) &&
    firstRowLower.some((h) => backHeaders.includes(h));

  let frontIdx = 0;
  let backIdx = 1;
  let hintIdx = 2;
  let tagsIdx = 3;
  let startRow = 0;

  if (hasHeader) {
    startRow = 1;
    frontIdx = firstRowLower.findIndex((h) => frontHeaders.includes(h));
    backIdx = firstRowLower.findIndex((h) => backHeaders.includes(h));
    hintIdx = firstRowLower.findIndex((h) => hintHeaders.includes(h));
    tagsIdx = firstRowLower.findIndex((h) => tagHeaders.includes(h));
  }

  const drafts: ImportedCardDraft[] = [];
  for (let i = startRow; i < rows.length; i += 1) {
    const r = rows[i];
    const front = (r[frontIdx] ?? '').trim();
    const back = (r[backIdx] ?? '').trim();
    if (!front || !back) continue;
    const hint = hintIdx >= 0 ? (r[hintIdx] ?? '').trim() : '';
    const tagsRaw = tagsIdx >= 0 ? (r[tagsIdx] ?? '').trim() : '';
    drafts.push({
      front,
      back,
      hint: hint || undefined,
      tags: normalizeTags(tagsRaw),
    });
  }

  return drafts;
}
