import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

/**
 * A B3 grava `<dimension ref="A1"/>` em todas as abas, mesmo com dezenas de linhas.
 * O read-excel-file confia nesse campo e lê só a primeira célula. Sem o campo,
 * ele calcula o tamanho da aba pelas células que existem.
 */
export function dropSheetDimensions(data: Uint8Array): Uint8Array {
  const files = unzipSync(data);
  for (const name of Object.keys(files)) {
    if (!/^xl\/worksheets\/[^/]+\.xml$/.test(name)) continue;
    files[name] = strToU8(strFromU8(files[name]).replace(/<dimension\b[^>]*?(?:\/>|>\s*<\/dimension>)/, ''));
  }
  return zipSync(files, { level: 0 });
}
