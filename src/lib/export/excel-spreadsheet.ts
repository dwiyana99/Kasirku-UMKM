/**
 * Zero-dependency Multi-Sheet Excel (.xls SpreadsheetML XML) & CSV Exporter.
 * Opens natively in Microsoft Excel, Google Sheets, LibreOffice, and Android WPS
 * with multiple worksheets, bold headers, proper number types, XML escaping,
 * and spreadsheet formula-injection protection.
 */
import Decimal from 'decimal.js';

export interface ExcelCell {
  value: string | number | null | undefined;
  type?: 'String' | 'Number';
  bold?: boolean;
}

export interface ExcelSheetDefinition {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | ExcelCell>>;
}

function sanitizeSheetName(raw: string): string {
  const cleaned = raw
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'Laporan').slice(0, 31);
}

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) on text cells.
 */
export function sanitizeSpreadsheetText(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function toNumericExcelValue(val: string | number | undefined | null): number {
  try {
    const d = new Decimal(val ?? 0);
    if (!d.isFinite()) return 0;
    return d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
  } catch {
    return 0;
  }
}

/**
 * Generates a valid Microsoft Excel 2003 XML Workbook (.xls) supporting multiple sheets.
 */
export function buildExcelWorkbookXml(sheets: ExcelSheetDefinition[]): string {
  const safeSheets = sheets.length > 0 ? sheets : [{ name: 'Data', headers: [], rows: [] }];

  const worksheetsXml = safeSheets
    .map((sheet, idx) => {
      const sheetName = escapeXml(sanitizeSheetName(sheet.name || `Sheet ${idx + 1}`));
      const headerRowXml =
        sheet.headers.length > 0
          ? `<Row ss:StyleID="sHeader">${sheet.headers
              .map(
                (h) =>
                  `<Cell><Data ss:Type="String">${escapeXml(sanitizeSpreadsheetText(h))}</Data></Cell>`
              )
              .join('')}</Row>`
          : '';

      const bodyRowsXml = sheet.rows
        .map((row) => {
          const cellsXml = row
            .map((cell) => {
              const normalized: ExcelCell =
                typeof cell === 'object' && cell !== null && 'value' in cell
                  ? cell
                  : {
                      value: cell as string | number | null | undefined,
                      type: typeof cell === 'number' ? 'Number' : 'String',
                    };

              const isNum =
                normalized.type === 'Number' &&
                normalized.value !== null &&
                normalized.value !== undefined &&
                normalized.value !== '' &&
                Number.isFinite(Number(normalized.value));

              const styleAttr = normalized.bold
                ? isNum
                  ? ' ss:StyleID="sBoldNum"'
                  : ' ss:StyleID="sBold"'
                : isNum
                ? ' ss:StyleID="sNum"'
                : '';

              if (isNum) {
                return `<Cell${styleAttr}><Data ss:Type="Number">${Number(normalized.value)}</Data></Cell>`;
              }
              return `<Cell${styleAttr}><Data ss:Type="String">${escapeXml(
                sanitizeSpreadsheetText(normalized.value)
              )}</Data></Cell>`;
            })
            .join('');
          return `<Row>${cellsXml}</Row>`;
        })
        .join('\n');

      return `<Worksheet ss:Name="${sheetName}"><Table>${headerRowXml}${bodyRowsXml}</Table></Worksheet>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Alignment ss:Vertical="Center"/>
   <Font ss:FontName="Calibri" ss:Size="10" ss:Color="#1C1917"/>
  </Style>
  <Style ss:ID="sHeader">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#059669" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="sBold">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1C1917"/>
  </Style>
  <Style ss:ID="sNum">
   <NumberFormat ss:Format="#,##0"/>
  </Style>
  <Style ss:ID="sBoldNum">
   <Font ss:FontName="Calibri" ss:Size="10" ss:Bold="1" ss:Color="#1C1917"/>
   <NumberFormat ss:Format="#,##0"/>
  </Style>
 </Styles>
 ${worksheetsXml}
</Workbook>`;
}

/**
 * Triggers browser download of an Excel (.xls) workbook.
 */
export function downloadExcelWorkbook(filenameBase: string, sheets: ExcelSheetDefinition[]): string {
  const safeBase = filenameBase
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '') || 'laporan-kasirakun';
  const finalName = safeBase.endsWith('.xls') ? safeBase : `${safeBase}.xls`;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return finalName;
  }
  const xml = buildExcelWorkbookXml(sheets);
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  return finalName;
}
