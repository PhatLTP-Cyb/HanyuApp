import ExcelJS from 'exceljs';
import { Readable } from 'node:stream';
import { HttpError } from './model';

export async function vocabularyRows(bytes: Buffer, format: string) {
  const workbook = new ExcelJS.Workbook();
  let sheet: ExcelJS.Worksheet;
  try {
    if (format === 'csv') sheet = await workbook.csv.read(Readable.from([bytes]),{map: value => value});
    else if (format === 'xlsx') {
      await workbook.xlsx.load(Uint8Array.from(bytes).buffer);
      sheet = workbook.worksheets[0];
    } else throw new Error('format');
  } catch {
    throw new HttpError(400,'Không đọc được tệp CSV hoặc Excel.');
  }
  if (!sheet || sheet.rowCount < 2 || sheet.rowCount > 101) throw new HttpError(400,'Tệp cần có từ 1 đến 100 dòng dữ liệu.');
  const values = (row: ExcelJS.Row) => [1,2,3].map(index=>row.getCell(index).text.trim());
  if (values(sheet.getRow(1)).map(s=>s.replace(/^\uFEFF/,'').toLowerCase()).join(',')!=='hanzi,pinyin,meaning')
    throw new HttpError(400,'Ba cột đầu cần có tiêu đề hanzi, pinyin, meaning.');
  const rows=[];
  for (let index=2;index<=sheet.rowCount;index++) {
    const [chinese,pinyin,body]=values(sheet.getRow(index));
    if (!chinese && !pinyin && !body) continue;
    if (!chinese || !body || chinese.length>160 || pinyin.length>4000 || body.length>5000)
      throw new HttpError(400,'Kiểm tra chữ Hán và nghĩa ở dòng '+index+'.');
    rows.push({type:'vocabulary',title:chinese,chinese,pinyin,body});
  }
  if (!rows.length) throw new HttpError(400,'Tệp chưa có từ vựng.');
  return rows;
}

export async function gradebookFile(rows: {name:string;assigned:number;submitted:number;graded:number;average:number|null}[]) {
  const workbook=new ExcelJS.Workbook();
  const sheet=workbook.addWorksheet('Bảng điểm');
  sheet.columns=[
    {header:'Học viên',key:'name',width:32},{header:'Đã giao',key:'assigned',width:12},
    {header:'Đã nộp',key:'submitted',width:12},{header:'Đã công bố',key:'graded',width:15},
    {header:'Trung bình (%)',key:'average',width:18},
  ];
  sheet.addRows(rows);
  sheet.getRow(1).font={bold:true};
  sheet.views=[{state:'frozen',ySplit:1}];
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
