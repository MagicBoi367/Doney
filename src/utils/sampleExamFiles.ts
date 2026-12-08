import {
  AlignmentType,
  BorderStyle,
  convertMillimetersToTwip,
  Document,
  LineRuleType,
  Packer,
  Paragraph,
  ShadingType,
  Tab,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  WidthType,
} from 'docx';
import ExcelJS from 'exceljs';

const WORD_FONT = 'Times New Roman';
const PT_12 = 24;
const PT_13 = 26;
const PT_11 = 22;

const SINGLE_LINE_SPACING = {
  line: 240,
  lineRule: LineRuleType.AUTO,
  before: 0,
  after: 80,
} as const;

const COMPACT_LINE_SPACING = {
  line: 240,
  lineRule: LineRuleType.AUTO,
  before: 0,
  after: 40,
} as const;

// A4 portrait printable width: 210mm - 25mm (left) - 15mm (right) = 170mm
const A4_WIDTH_TWIPS = 11906;
const A4_HEIGHT_TWIPS = 16838;
const MARGIN_LEFT_TWIPS = convertMillimetersToTwip(25);
const MARGIN_RIGHT_TWIPS = convertMillimetersToTwip(15);
const MARGIN_TOP_TWIPS = convertMillimetersToTwip(20);
const MARGIN_BOTTOM_TWIPS = convertMillimetersToTwip(20);
const PRINTABLE_WIDTH_TWIPS = A4_WIDTH_TWIPS - MARGIN_LEFT_TWIPS - MARGIN_RIGHT_TWIPS;

function makeWordRun(
  text: string,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
  },
): TextRun {
  return new TextRun({
    text,
    font: WORD_FONT,
    size: opts?.size ?? PT_12,
    bold: opts?.bold ?? false,
    italics: opts?.italics ?? false,
    color: opts?.color ?? '000000',
  });
}

function makeQuestionHeadingParagraph(num: number, prompt: string): Paragraph {
  return new Paragraph({
    spacing: { line: 240, lineRule: LineRuleType.AUTO, before: 80, after: 40 },
    children: [
      makeWordRun(`Câu ${num}:`, { bold: true }),
      makeWordRun(` ${prompt}`),
    ],
  });
}

function makeTwoOptionsRowParagraph(leftOption: string, rightOption: string): Paragraph {
  return new Paragraph({
    spacing: COMPACT_LINE_SPACING,
    tabStops: [
      { type: TabStopType.LEFT, position: convertMillimetersToTwip(8) },
      { type: TabStopType.LEFT, position: convertMillimetersToTwip(88) },
    ],
    children: [
      new TextRun({
        font: WORD_FONT,
        size: PT_12,
        color: '000000',
        children: [new Tab(), leftOption, new Tab(), rightOption],
      }),
    ],
  });
}

function makeSingleOptionRowParagraph(optionText: string): Paragraph {
  return new Paragraph({
    spacing: COMPACT_LINE_SPACING,
    tabStops: [{ type: TabStopType.LEFT, position: convertMillimetersToTwip(8) }],
    children: [
      new TextRun({
        font: WORD_FONT,
        size: PT_12,
        color: '000000',
        children: [new Tab(), optionText],
      }),
    ],
  });
}

function makeTrueFalseStatementParagraph(label: 'a' | 'b' | 'c' | 'd', text: string): Paragraph {
  return new Paragraph({
    spacing: COMPACT_LINE_SPACING,
    indent: { left: convertMillimetersToTwip(8) },
    children: [makeWordRun(`${label}) ${text}`)],
  });
}

export async function buildSampleQuestionWordBuffer(): Promise<Blob> {
  const doc = new Document({
    styles: {
      default: {
        document: {
          run: {
            font: WORD_FONT,
            size: PT_12,
            color: '000000',
          },
          paragraph: {
            spacing: SINGLE_LINE_SPACING,
          },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: {
              width: A4_WIDTH_TWIPS,
              height: A4_HEIGHT_TWIPS,
            },
            margin: {
              top: MARGIN_TOP_TWIPS,
              right: MARGIN_RIGHT_TWIPS,
              bottom: MARGIN_BOTTOM_TWIPS,
              left: MARGIN_LEFT_TWIPS,
            },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: COMPACT_LINE_SPACING,
            children: [
              makeWordRun('ĐỀ KIỂM TRA HỌC KỲ I NĂM HỌC 2025 - 2026', { bold: true }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: COMPACT_LINE_SPACING,
            children: [makeWordRun('MÔN: TIN HỌC – KHỐI 10', { bold: true })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: SINGLE_LINE_SPACING,
            children: [
              makeWordRun('Thời gian làm bài: 45 Phút (không kể thời gian phát đề)', {
                bold: true,
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: COMPACT_LINE_SPACING,
            children: [
              makeWordRun(
                'Họ và tên:………………………………………Số báo danh:……………..',
                { size: PT_13 },
              ),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            spacing: { line: 240, lineRule: LineRuleType.AUTO, before: 40, after: 120 },
            children: [
              makeWordRun('MÃ ĐỀ: 0001', { bold: true, size: PT_13 }),
            ],
          }),

          // Phần I
          new Paragraph({
            spacing: { line: 240, lineRule: LineRuleType.AUTO, before: 80, after: 60 },
            children: [makeWordRun('Phần I', { bold: true })],
          }),

          makeQuestionHeadingParagraph(
            1,
            'Thiết bị nào sau đây là thiết bị vào (Input device) của máy tính?',
          ),
          makeTwoOptionsRowParagraph('A. Màn hình', 'B. Bàn phím'),
          makeTwoOptionsRowParagraph('C. Máy in', 'D. Loa'),

          makeQuestionHeadingParagraph(
            2,
            'Trong hệ nhị phân, 1 Byte bằng bao nhiêu Bit?',
          ),
          makeTwoOptionsRowParagraph('A. 4 Bit', 'B. 16 Bit'),
          makeTwoOptionsRowParagraph('C. 8 Bit', 'D. 32 Bit'),

          makeQuestionHeadingParagraph(
            3,
            'Phát biểu nào sau đây mô tả đúng nhất chức năng của bộ xử lý trung tâm (CPU)?',
          ),
          makeSingleOptionRowParagraph(
            'A. Thực hiện các phép tính số học, logic và điều khiển hoạt động của toàn hệ thống máy tính.',
          ),
          makeSingleOptionRowParagraph(
            'B. Lưu trữ lâu dài toàn bộ tệp tin, phần mềm và hệ điều hành ngay cả khi tắt nguồn điện.',
          ),
          makeSingleOptionRowParagraph(
            'C. Chuyển đổi dữ liệu số thành hình ảnh hiển thị trực tiếp lên màn hình máy tính.',
          ),
          makeSingleOptionRowParagraph(
            'D. Cung cấp nguồn điện ổn định cho bo mạch chủ và các thiết bị ngoại vi hoạt động.',
          ),

          // Phần II
          new Paragraph({
            spacing: { line: 240, lineRule: LineRuleType.AUTO, before: 140, after: 60 },
            children: [
              makeWordRun(
                'Phần II: Câu trắc nghiệm đúng sai. Thí sinh trả lời từ câu 1 đến câu 2. Trong mỗi ý a, b, c, d ở mỗi câu, thí sinh chọn đúng hoặc sai.',
                { bold: true },
              ),
            ],
          }),

          makeQuestionHeadingParagraph(
            1,
            'Khi nói về an toàn thông tin và phòng chống phần mềm độc hại trên Internet, các phát biểu sau đây đúng hay sai?',
          ),
          makeTrueFalseStatementParagraph(
            'a',
            'Mật khẩu mạnh nên kết hợp chữ hoa, chữ thường, chữ số và ký tự đặc biệt.',
          ),
          makeTrueFalseStatementParagraph(
            'b',
            'Không nên mở các tệp đính kèm hoặc liên kết lạ trong email không rõ nguồn gốc.',
          ),
          makeTrueFalseStatementParagraph(
            'c',
            'Có thể chia sẻ mật khẩu tài khoản ngân hàng cho bạn thân để nhờ đăng nhập hộ.',
          ),
          makeTrueFalseStatementParagraph(
            'd',
            'Cài đặt phần mềm cập nhật vá lỗi hệ điều hành giúp giảm nguy cơ bị tấn công mạng.',
          ),

          makeQuestionHeadingParagraph(
            2,
            'Xét các phát biểu về mạng máy tính và Internet sau đây, phát biểu nào đúng, phát biểu nào sai?',
          ),
          makeTrueFalseStatementParagraph(
            'a',
            'Mạng LAN (Local Area Network) thường kết nối các máy tính trong phạm vi lớn như toàn cầu.',
          ),
          makeTrueFalseStatementParagraph(
            'b',
            'Giao thức HTTP/HTTPS được dùng phổ biến để truyền tải dữ liệu trang web trên Internet.',
          ),
          makeTrueFalseStatementParagraph(
            'c',
            'Địa chỉ IP giúp định danh các thiết bị khi tham gia giao tiếp trên mạng máy tính.',
          ),
          makeTrueFalseStatementParagraph(
            'd',
            'Wi-Fi là công nghệ kết nối mạng bắt buộc phải sử dụng dây cáp đồng xoắn đôi.',
          ),

          // Phần III
          new Paragraph({
            spacing: { line: 240, lineRule: LineRuleType.AUTO, before: 140, after: 60 },
            children: [
              makeWordRun(
                'Phần III: Câu trắc nghiệm trả lời ngắn. Thí sinh trả lời từ câu 1 đến câu 2.',
                { bold: true },
              ),
            ],
          }),

          makeQuestionHeadingParagraph(
            1,
            'Số nhị phân 1010 chuyển sang hệ thập phân có giá trị bằng bao nhiêu?',
          ),
          makeQuestionHeadingParagraph(
            2,
            'Một bức ảnh có dung lượng 4 MB tương ứng với bao nhiêu KB (quy đổi theo chuẩn 1 MB = 1024 KB)?',
          ),

          // Dòng cuối
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { line: 240, lineRule: LineRuleType.AUTO, before: 160, after: 180 },
            children: [makeWordRun('----------- HẾT ----------')],
          }),

          // Khung ghi chú ngắn ở cuối file
          new Table({
            width: { size: PRINTABLE_WIDTH_TWIPS, type: WidthType.DXA },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 6, color: '64748B' },
              bottom: { style: BorderStyle.SINGLE, size: 6, color: '64748B' },
              left: { style: BorderStyle.SINGLE, size: 6, color: '64748B' },
              right: { style: BorderStyle.SINGLE, size: 6, color: '64748B' },
              insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
              insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
            },
            rows: [
              new TableRow({
                children: [
                  new TableCell({
                    width: { size: PRINTABLE_WIDTH_TWIPS, type: WidthType.DXA },
                    shading: { type: ShadingType.CLEAR, color: 'auto', fill: 'F8FAFC' },
                    margins: {
                      top: convertMillimetersToTwip(2.5),
                      bottom: convertMillimetersToTwip(2.5),
                      left: convertMillimetersToTwip(3.5),
                      right: convertMillimetersToTwip(3.5),
                    },
                    children: [
                      new Paragraph({
                        spacing: COMPACT_LINE_SPACING,
                        children: [
                          makeWordRun('Ghi chú định dạng file mẫu:', {
                            bold: true,
                            size: PT_11,
                            color: '334155',
                          }),
                        ],
                      }),
                      new Paragraph({
                        spacing: COMPACT_LINE_SPACING,
                        children: [
                          makeWordRun(
                            "• Giữ nguyên định dạng: 'Phần I/II/III', 'Câu n:', đáp án A. B. C. D. và ý a) b) c) d).",
                            { italics: true, size: PT_11, color: '475569' },
                          ),
                        ],
                      }),
                      new Paragraph({
                        spacing: { line: 240, lineRule: LineRuleType.AUTO, before: 0, after: 0 },
                        children: [
                          makeWordRun(
                            '• Ở Phần I, đáp án ngắn có thể xếp 2 đáp án/dòng (ngăn cách bằng Tab) hoặc mỗi đáp án 1 dòng.',
                            { italics: true, size: PT_11, color: '475569' },
                          ),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      },
    ],
  });

  return Packer.toBlob(doc);
}

export async function buildSampleAnswerExcelBuffer(): Promise<ExcelJS.Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NTPEXION';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('MA-DE-0001');

  // Column A & B widths ~9-12; remaining columns left at Excel default
  sheet.getColumn(1).width = 10;
  sheet.getColumn(2).width = 11;

  const dataRows: Array<[string | number, string | number]> = [
    ['Câu', '0001'],
    [1, 'B'],
    [2, 'C'],
    [3, 'A'],
    [1, 'ĐĐSĐ'],
    [2, 'SĐĐS'],
    [1, 10],
    [2, 4096],
  ];

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF000000' } },
    left: { style: 'thin', color: { argb: 'FF000000' } },
    bottom: { style: 'thin', color: { argb: 'FF000000' } },
    right: { style: 'thin', color: { argb: 'FF000000' } },
  };

  dataRows.forEach(([colA, colB], idx) => {
    const rowNumber = idx + 1;
    const isHeader = rowNumber === 1;
    const row = sheet.getRow(rowNumber);

    const cellA = row.getCell(1);
    cellA.value = colA;
    cellA.font = { name: 'Times New Roman', size: 12, bold: isHeader };
    cellA.alignment = { horizontal: 'center', vertical: 'middle' };
    cellA.border = thinBorder;

    const cellB = row.getCell(2);
    cellB.value = colB;
    cellB.font = { name: 'Times New Roman', size: 12, bold: isHeader };
    cellB.alignment = { horizontal: 'center', vertical: 'middle' };
    cellB.border = thinBorder;
    if (isHeader) {
      cellB.numFmt = '@';
    }
  });

  const guideRows: Array<[number, string]> = [
    [1, 'Hướng dẫn'],
    [2, 'Phần I: 1 chữ cái A/B/C/D'],
    [3, 'Phần II: 4 ký tự Đ/S theo thứ tự a,b,c,d'],
    [4, 'Phần III: đáp án ngắn'],
  ];

  for (const [rowNum, text] of guideRows) {
    const cellD = sheet.getRow(rowNum).getCell(4);
    cellD.value = text;
    cellD.font = {
      name: 'Times New Roman',
      size: 11,
      italic: true,
      color: { argb: 'FF6B7280' },
    };
    cellD.alignment = { horizontal: 'left', vertical: 'middle' };
  }

  return workbook.xlsx.writeBuffer();
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadSampleQuestionWord(
  filename = 'Mau_De_Thi.docx',
): Promise<void> {
  const blob = await buildSampleQuestionWordBuffer();
  triggerBlobDownload(blob, filename);
}

export async function downloadSampleAnswerExcelFile(
  filename = 'Mau_Dap_An.xlsx',
): Promise<void> {
  const buffer = await buildSampleAnswerExcelBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
}
