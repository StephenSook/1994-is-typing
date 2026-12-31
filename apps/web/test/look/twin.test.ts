import { describe, expect, it } from 'vitest';
import { news, screenText } from '../../src/look/crt/twin.ts';
import { realScreen } from './spleen-files.ts';

describe('the screen as real text', () => {
  it('holds every word, without the frame lines', () => {
    const rows = screenText(realScreen('question-correct'));
    expect(rows).toHaveLength(25);
    expect(rows[2]).toContain('Funcionários');
    expect(rows[9]?.trim()).toBe('Nome......: SAMPLE, MARIA');
    expect(rows.join('')).not.toMatch(/[\u2500-\u259f]/);
  });
  it('tells a screen reader the row that changed, not the whole screen', () => {
    expect(news(realScreen('form-open'), realScreen('name-key-13'))).toBe('Nome: SAMPLE, MARIA');
  });
  it('a new picture is told by its first new line and the line with the cursor', () => {
    expect(news(null, realScreen('question-correct'))).toBe('S.C.C.V - Controle de Concessionaria Versao 1.0. Mensagens: Os dados estao corretos (S/N)?');
  });
  it('says nothing when only the cursor moved', () => {
    expect(news(realScreen('form-open'), { ...realScreen('form-open'), cursor: [3, 3] })).toBe('');
  });
});
