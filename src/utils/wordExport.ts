import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type { AppLanguage, Exam, ExamVariant } from '../types/exam';
import {
  formatGradeLabel,
  getExamDurationMinutes,
  getSubjectMeta,
  OPTION_LETTERS,
} from './scoring2025';
import { localizeGradeText, localizeSubjectName } from './i18n';

export interface ExportExamWordOptions {
  exam: Exam;
  variant: ExamVariant;
  includeAnswerKey: boolean;
  language: AppLanguage;
  filename: string;
}

const FONT_NAME = 'Times New Roman';
const CONTENT_WIDTH_DXA = 9906; // A4 (11906) - left/right margins (1000 * 2)

const NO_BORDER = {
  style: BorderStyle.NONE,
  size: 0,
  color: 'FFFFFF',
} as const;

const NO_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
  insideHorizontal: NO_BORDER,
  insideVertical: NO_BORDER,
} as const;

const THIN_BORDER = {
  style: BorderStyle.SINGLE,
  size: 6,
  color: '94A3B8',
} as const;

const HEADER_BOTTOM_BORDER = {
  style: BorderStyle.SINGLE,
  size: 12,
  color: '0F172A',
} as const;

function sanitizeDocxFilename(raw: string, fallback = 'de_thi'): string {
  const normalized = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const base = normalized || fallback;
  return base.endsWith('.docx') ? base : `${base}.docx`;
}

function makeText(
  text: string,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    font?: string;
  },
): TextRun {
  return new TextRun({
    text,
    bold: opts?.bold,
    italics: opts?.italics,
    size: opts?.size ?? 24, // 12pt
    color: opts?.color ?? '0F172A',
    font: opts?.font ?? FONT_NAME,
  });
}

export async function exportExamToWord({
  exam,
  variant,
  includeAnswerKey,
  language,
  filename,
}: ExportExamWordOptions): Promise<void> {
  const tx = (vi: string, en: string) => (language === 'vi' ? vi : en);

  const subjectMeta = getSubjectMeta(exam.subject);
  const localizedSubjectName = localizeSubjectName(
    exam.subject,
    subjectMeta.name,
    language,
  );
  const localizedGrade = localizeGradeText(formatGradeLabel(exam.grade), language);
  const durationMinutes = getExamDurationMinutes(exam);

  const children: Array<Paragraph | Table> = [];

  // Official MOET 2025 Header Table
  const leftHeaderCol = 4160;
  const rightHeaderCol = CONTENT_WIDTH_DXA - leftHeaderCol;

  children.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      columnWidths: [leftHeaderCol, rightHeaderCol],
      borders: {
        top: NO_BORDER,
        left: NO_BORDER,
        right: NO_BORDER,
        insideHorizontal: NO_BORDER,
        insideVertical: NO_BORDER,
        bottom: HEADER_BOTTOM_BORDER,
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: leftHeaderCol, type: WidthType.DXA },
              margins: { bottom: 120, right: 120 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 40 },
                  children: [
                    makeText(
                      tx('SỞ GIÁO DỤC VÀ ĐÀO TẠO', 'DEPARTMENT OF EDUCATION & TRAINING'),
                      { size: 20 },
                    ),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 40 },
                  children: [
                    makeText(
                      tx('ĐỀ THI CHUẨN CẤU TRÚC 2025', '2025 STANDARDIZED EXAM PAPER'),
                      { bold: true, size: 20 },
                    ),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    makeText(
                      tx(
                        '(Đề thi có cấu trúc 3 phần trắc nghiệm)',
                        '(3-part objective assessment format)',
                      ),
                      { italics: true, size: 19 },
                    ),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: rightHeaderCol, type: WidthType.DXA },
              margins: { bottom: 120, left: 120 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 40 },
                  children: [
                    makeText(
                      tx(
                        'KỲ THI ĐÁNH GIÁ CHẤT LƯỢNG NĂM HỌC 2024 – 2025',
                        'ACADEMIC QUALITY ASSESSMENT 2024 – 2025',
                      ),
                      { bold: true, size: 20 },
                    ),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { after: 40 },
                  children: [
                    makeText(
                      `${tx('MÔN THI', 'SUBJECT')}: ${localizedSubjectName.toUpperCase()} — ${localizedGrade.toUpperCase()}`,
                      { bold: true, size: 20 },
                    ),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    makeText(`${tx('Thời gian làm bài:', 'Duration:')} `, { size: 20 }),
                    makeText(`${durationMinutes} ${tx('phút', 'minutes')}`, {
                      bold: true,
                      size: 20,
                    }),
                    makeText(
                      tx(', không kể thời gian phát đề', ', excluding paper distribution time'),
                      { size: 20 },
                    ),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  // Candidate Info + Variant Code Row
  const infoLeftCol = 7706;
  const infoRightCol = CONTENT_WIDTH_DXA - infoLeftCol;
  children.push(
    new Paragraph({
      spacing: { before: 120, after: 40 },
      children: [],
    }),
  );
  children.push(
    new Table({
      width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
      columnWidths: [infoLeftCol, infoRightCol],
      borders: NO_BORDERS,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: infoLeftCol, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  children: [
                    makeText(
                      `${tx('Họ và tên thí sinh:', 'Candidate name:')} .............................................   ${tx('Số báo danh:', 'Candidate ID:')} ...................`,
                      { size: 21 },
                    ),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: infoRightCol, type: WidthType.DXA },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              borders: {
                top: HEADER_BOTTOM_BORDER,
                bottom: HEADER_BOTTOM_BORDER,
                left: HEADER_BOTTOM_BORDER,
                right: HEADER_BOTTOM_BORDER,
              },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    makeText(`${tx('Mã đề:', 'Code:')} ${variant.variantCode}`, {
                      bold: true,
                      size: 22,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    }),
  );

  // PART I
  if (variant.part1.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 240, after: 120 },
        children: [
          makeText(
            `${tx('PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.', 'PART I. Multiple-choice questions.')} `,
            { bold: true, size: 24 },
          ),
          makeText(
            tx(
              `Thí sinh trả lời từ câu 1 đến câu ${variant.part1.length}. Mỗi câu hỏi thí sinh chỉ chọn một phương án.`,
              `Answer questions 1 to ${variant.part1.length}. Choose only one option per question.`,
            ),
            { size: 22 },
          ),
        ],
      }),
    );

    const optColWidth = Math.floor(CONTENT_WIDTH_DXA / 2);
    variant.part1.forEach((q, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 60 },
          keepNext: true,
          children: [
            makeText(`${tx('Câu', 'Question')} ${idx + 1}: `, { bold: true, size: 23 }),
            makeText(q.prompt, { size: 23 }),
          ],
        }),
      );

      const optionRows: TableRow[] = [];
      for (let rowIdx = 0; rowIdx < q.options.length; rowIdx += 2) {
        const optA = q.options[rowIdx] ?? '';
        const optB = q.options[rowIdx + 1];
        optionRows.push(
          new TableRow({
            cantSplit: true,
            children: [
              new TableCell({
                width: { size: optColWidth, type: WidthType.DXA },
                margins: { left: 220, right: 120, top: 20, bottom: 20 },
                children: [
                  new Paragraph({
                    children: [
                      makeText(`${OPTION_LETTERS[rowIdx]}. `, { bold: true, size: 22 }),
                      makeText(optA, { size: 22 }),
                    ],
                  }),
                ],
              }),
              new TableCell({
                width: { size: CONTENT_WIDTH_DXA - optColWidth, type: WidthType.DXA },
                margins: { left: 120, right: 80, top: 20, bottom: 20 },
                children:
                  optB !== undefined
                    ? [
                        new Paragraph({
                          children: [
                            makeText(`${OPTION_LETTERS[rowIdx + 1]}. `, {
                              bold: true,
                              size: 22,
                            }),
                            makeText(optB, { size: 22 }),
                          ],
                        }),
                      ]
                    : [new Paragraph({ children: [] })],
              }),
            ],
          }),
        );
      }

      children.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          columnWidths: [optColWidth, CONTENT_WIDTH_DXA - optColWidth],
          borders: NO_BORDERS,
          rows: optionRows,
        }),
      );
    });
  }

  // PART II (True/False with aligned table & tick boxes)
  if (variant.part2.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 260, after: 120 },
        children: [
          makeText(
            `${tx('PHẦN II. Câu trắc nghiệm đúng sai.', 'PART II. True/False questions.')} `,
            { bold: true, size: 24 },
          ),
          makeText(
            tx(
              `Thí sinh trả lời từ câu 1 đến câu ${variant.part2.length}. Trong mỗi ý a), b), c), d) ở mỗi câu, thí sinh chọn đúng hoặc sai.`,
              `Answer questions 1 to ${variant.part2.length}. For each item a), b), c), d), select True or False.`,
            ),
            { size: 22 },
          ),
        ],
      }),
    );

    const tfColTrue = 1100;
    const tfColFalse = 1100;
    const tfColStmt = CONTENT_WIDTH_DXA - tfColTrue - tfColFalse;

    variant.part2.forEach((q, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: 120, after: 80 },
          keepNext: true,
          children: [
            makeText(`${tx('Câu', 'Question')} ${idx + 1}: `, { bold: true, size: 23 }),
            makeText(q.prompt, { size: 23 }),
          ],
        }),
      );

      const tfRows: TableRow[] = [
        new TableRow({
          cantSplit: true,
          tableHeader: true,
          children: [
            new TableCell({
              width: { size: tfColStmt, type: WidthType.DXA },
              shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
              margins: { top: 70, bottom: 70, left: 140, right: 140 },
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  children: [
                    makeText(tx('PHÁT BIỂU', 'STATEMENT'), {
                      bold: true,
                      size: 19,
                      color: '334155',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: tfColTrue, type: WidthType.DXA },
              shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
              margins: { top: 70, bottom: 70, left: 80, right: 80 },
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    makeText(tx('ĐÚNG', 'TRUE'), {
                      bold: true,
                      size: 19,
                      color: '334155',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: tfColFalse, type: WidthType.DXA },
              shading: { fill: 'F8FAFC', type: ShadingType.CLEAR, color: 'auto' },
              margins: { top: 70, bottom: 70, left: 80, right: 80 },
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    makeText(tx('SAI', 'FALSE'), {
                      bold: true,
                      size: 19,
                      color: '334155',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        ...(q.statements ?? []).map(
          (st) =>
            new TableRow({
              cantSplit: true,
              children: [
                new TableCell({
                  width: { size: tfColStmt, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 140, right: 140 },
                  verticalAlign: VerticalAlign.CENTER,
                  children: [
                    new Paragraph({
                      children: [
                        makeText(`${st.id}) `, { bold: true, size: 22 }),
                        makeText(st.text, { size: 22 }),
                      ],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: tfColTrue, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 80, right: 80 },
                  verticalAlign: VerticalAlign.CENTER,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [makeText('☐', { size: 26 })],
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: tfColFalse, type: WidthType.DXA },
                  margins: { top: 80, bottom: 80, left: 80, right: 80 },
                  verticalAlign: VerticalAlign.CENTER,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      children: [makeText('☐', { size: 26 })],
                    }),
                  ],
                }),
              ],
            }),
        ),
      ];

      children.push(
        new Table({
          width: { size: CONTENT_WIDTH_DXA, type: WidthType.DXA },
          columnWidths: [tfColStmt, tfColTrue, tfColFalse],
          borders: {
            top: THIN_BORDER,
            bottom: THIN_BORDER,
            left: THIN_BORDER,
            right: THIN_BORDER,
            insideHorizontal: THIN_BORDER,
            insideVertical: THIN_BORDER,
          },
          rows: tfRows,
        }),
      );
    });
  }

  // PART III
  if (variant.part3.length > 0) {
    children.push(
      new Paragraph({
        spacing: { before: 260, after: 120 },
        children: [
          makeText(
            `${tx('PHẦN III. Câu trắc nghiệm trả lời ngắn.', 'PART III. Short-answer questions.')} `,
            { bold: true, size: 24 },
          ),
          makeText(
            tx(
              `Thí sinh trả lời từ câu 1 đến câu ${variant.part3.length}.`,
              `Answer questions 1 to ${variant.part3.length}.`,
            ),
            { size: 22 },
          ),
        ],
      }),
    );

    variant.part3.forEach((q, idx) => {
      children.push(
        new Paragraph({
          spacing: { before: 100, after: 100 },
          children: [
            makeText(`${tx('Câu', 'Question')} ${idx + 1}: `, { bold: true, size: 23 }),
            makeText(q.prompt, { size: 23 }),
          ],
        }),
      );
    });
  }

  // End of Exam
  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 280, after: 200 },
      children: [
        makeText(
          tx('---------- HẾT ----------', '---------- END OF EXAM ----------'),
          { bold: true, size: 21 },
        ),
      ],
    }),
  );

  // Optional Answer Key
  if (includeAnswerKey) {
    children.push(
      new Paragraph({
        spacing: { before: 240, after: 120 },
        border: {
          top: { style: BorderStyle.DASHED, size: 8, color: '64748B', space: 8 },
        },
        children: [
          makeText(
            `${tx('ĐÁP ÁN CHÍNH THỨC — MÃ ĐỀ', 'OFFICIAL ANSWER KEY — VARIANT')} ${variant.variantCode}`,
            { bold: true, size: 24 },
          ),
        ],
      }),
    );

    if (variant.part1.length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 40 },
          children: [
            makeText(tx('Phần I (Nhiều lựa chọn):', 'Part I (Multiple Choice):'), {
              bold: true,
              size: 22,
            }),
          ],
        }),
      );
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [
            makeText(
              variant.part1
                .map((q, idx) => `${idx + 1}: ${OPTION_LETTERS[q.correctOptionIndex]}`)
                .join('   |   '),
              { size: 21 },
            ),
          ],
        }),
      );
    }

    if (variant.part2.length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 40 },
          children: [
            makeText(tx('Phần II (Đúng/Sai):', 'Part II (True/False):'), {
              bold: true,
              size: 22,
            }),
          ],
        }),
      );
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [
            makeText(
              variant.part2
                .map(
                  (q, idx) =>
                    `${tx('C', 'Q')}${idx + 1}: ${(q.statements ?? [])
                      .map((s) => `${s.id}-${s.isTrue ? tx('Đ', 'T') : tx('S', 'F')}`)
                      .join(' ')}`,
                )
                .join('   |   '),
              { size: 21 },
            ),
          ],
        }),
      );
    }

    if (variant.part3.length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 40 },
          children: [
            makeText(tx('Phần III (Trả lời ngắn):', 'Part III (Short Answer):'), {
              bold: true,
              size: 22,
            }),
          ],
        }),
      );
      children.push(
        new Paragraph({
          spacing: { after: 100 },
          children: [
            makeText(
              variant.part3
                .map((q, idx) => `${tx('C', 'Q')}${idx + 1}: ${q.shortAnswer ?? ''}`)
                .join('   |   '),
              { size: 21 },
            ),
          ],
        }),
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906, // A4 width in twips
              height: 16838, // A4 height in twips
            },
            margin: {
              top: 900,
              right: 1000,
              bottom: 900,
              left: 1000,
            },
          },
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = sanitizeDocxFilename(filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    URL.revokeObjectURL(url);
  }
}
