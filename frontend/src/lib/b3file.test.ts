import { strToU8, zipSync } from 'fflate';
import readXlsxFile from 'read-excel-file/node';
import { describe, expect, it } from 'vitest';
import { parseB3, type Sheet } from './b3import';
import { dropSheetDimensions } from './xlsx';

/** Planilha mínima com o mesmo defeito dos arquivos da B3: dimension "A1". */
function b3Like(rows: (string | number)[][]): Uint8Array {
  const body = rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => {
    const ref = String.fromCharCode(65 + j) + (i + 1);
    return typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
  }).join('')}</row>`).join('');
  const ns = 'http://schemas.openxmlformats.org';
  return zipSync({
    '[Content_Types].xml': strToU8(`<Types xmlns="${ns}/package/2006/content-types"/>`),
    'xl/workbook.xml': strToU8(`<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="Acoes" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    'xl/worksheets/sheet1.xml': strToU8(`<worksheet xmlns="${ns}/spreadsheetml/2006/main"><dimension ref="A1"/><sheetData>${body}</sheetData></worksheet>`),
  });
}
const read = async (d: Uint8Array) => (await readXlsxFile(Buffer.from(d))) as Sheet['rows'];

describe('arquivo da B3', () => {
  it('lê todas as linhas mesmo com dimension "A1"', async () => {
    const file = b3Like([['Produto', 'Código de Negociação', 'Quantidade', 'Preço de Fechamento'], ['PETR4 - PETROBRAS', 'PETR4', 100, 30.5]]);
    expect(await read(file)).toHaveLength(1); // o defeito
    const r = parseB3([{ name: 'Acoes', rows: await read(dropSheetDimensions(file)) }], () => true);
    expect(r).toEqual({ kind: 'positions', positions: [{ symbol: 'PETR4', qty: 100, close: 30.5 }], skipped: [] });
  });

  it('renda fixa aparece como ignorada, não como planilha inválida', () => {
    const r = parseB3([{ name: 'Renda Fixa', rows: [['Produto', 'Código', 'Vencimento', 'Quantidade'], ['CDB - BANCO X', 'CDB1', '01/01/2029', 10], ['', '', '', 'Total']] }], () => true);
    expect(r).toEqual({ kind: 'positions', positions: [], skipped: [{ symbol: 'CDB - BANCO X', reason: 'renda fixa ou Tesouro (ainda não importado)', count: 1 }] });
  });
});
