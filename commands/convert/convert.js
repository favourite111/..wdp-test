// commands/convert/convert.js — all commands in one clean array; the loader loads it
// (no export line needed). Long name = main name, short form = alias.
'use strict';

// Requires

const fs = require('fs');
const path = require('path');
const os = require('os');
const ffmpegPath = require('../../utils/media/ffmpegPath');
const { downloadMediaMessage } = require('@whiskeysockets/baileys');
const { toAudio } = require('../../utils/media/converter');
const { webp2mp4 } = require('../../utils/media/webp2mp4');
const { exec, execFile } = require('child_process');
const { promisify } = require('util');
const { getTempDir } = require('../../utils/runtime/tempManager');

// Helpers for .mp3, .tov

const TEMP_DIR = path.join(os.tmpdir(), 'june-x-conv');

if (!fs.existsSync(TEMP_DIR))
  fs.mkdirSync(TEMP_DIR, {
    recursive: true,
  });

async function downloadQuoted(sock, msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  if (!ctx?.quotedMessage) return null;
  const fullQuoted = {
    key: {
      remoteJid: ctx.remoteJid || msg.key.remoteJid,
      fromMe: false,
      id: ctx.stanzaId,
      participant: ctx.participant,
    },
    message: ctx.quotedMessage,
  };
  return {
    buffer: await downloadMediaMessage(
      fullQuoted,
      'buffer',
      {},
      {
        logger: undefined,
      },
    ),
    quotedMsg: ctx.quotedMessage,
  };
}

// Helpers for .xlsx, .tow, .top

const execAsync = promisify(exec);

const docconvertTempDir = path.join(os.tmpdir(), 'june-x-docconv');

if (!fs.existsSync(docconvertTempDir))
  fs.mkdirSync(docconvertTempDir, {
    recursive: true,
  });

// ── LibreOffice check ──────────────────────────────────────────────────────

async function getLibreOfficeBin() {
  const candidates = [
    'soffice',
    'libreoffice',
    '/usr/bin/soffice',
    '/usr/lib/libreoffice/program/soffice',
  ];
  for (const bin of candidates) {
    try {
      await execAsync(`${bin} --version`);
      return bin;
    } catch {
      /* try next */
    }
  }
  return null;
}

async function libreOfficeConvert(inputPath, outputDir, targetFormat) {
  const bin = await getLibreOfficeBin();
  if (!bin) return false;
  try {
    await execAsync(
      `${bin} --headless --convert-to ${targetFormat} --outdir "${outputDir}" "${inputPath}"`,
      {
        timeout: 60000,
      },
    );
    return true;
  } catch (e) {
    console.error('LibreOffice convert error:', e.message);
    return false;
  }
}

// ── Helpers ────────────────────────────────────────────────────────────────

function writeTmp(buffer, ext) {
  const p = path.join(
    docconvertTempDir,
    `input_${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`,
  );
  fs.writeFileSync(p, buffer);
  return p;
}

function cleanup(...files) {
  for (const f of files) {
    try {
      if (f && fs.existsSync(f)) fs.unlinkSync(f);
    } catch {}
  }
}

async function downloadDocument(sock, msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  if (!ctx?.quotedMessage) return null;
  const docMsg =
    ctx.quotedMessage.documentMessage ||
    ctx.quotedMessage.documentWithCaptionMessage?.message?.documentMessage;
  if (!docMsg) return null;
  const fullQuoted = {
    key: {
      remoteJid: ctx.remoteJid || msg.key.remoteJid,
      fromMe: false,
      id: ctx.stanzaId,
      participant: ctx.participant,
    },
    message: ctx.quotedMessage,
  };
  const buffer = await downloadMediaMessage(
    fullQuoted,
    'buffer',
    {},
    {
      logger: undefined,
    },
  );
  return {
    buffer,
    docMsg,
  };
}

// ── PDF text extraction (fixed) ────────────────────────────────────────────

async function pdfToText(buffer) {
  // pdf-parse can choke on certain buffers — wrap defensively
  let pdfParse;
  try {
    pdfParse = require('pdf-parse');
  } catch {
    throw new Error('pdf-parse is not installed. Run: npm i pdf-parse');
  }
  // Some versions need a plain Buffer, not a Uint8Array slice
  const clean = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const data = await pdfParse(clean, {
    version: 'v1.10.100',
  });
  const text = (data.text || '').trim();
  if (!text) throw new Error('No readable text found in PDF. It may be scanned/image-based.');
  return text;
}

// ── Node-only converters ───────────────────────────────────────────────────

async function textToExcel(text, outputPath) {
  let XLSX;
  try {
    XLSX = require('xlsx');
  } catch {
    throw new Error('xlsx is not installed. Run: npm i xlsx');
  }
  const lines = text
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0);
  const rows = lines.map((line) => {
    // Split on 2+ spaces or tabs — common PDF column separator
    const cols = line.split(/\t|\s{2,}/);
    return cols.length > 1 ? cols : [line];
  });
  const ws = XLSX.utils.aoa_to_sheet(rows);
  // Auto column width
  const colWidths = rows.reduce((acc, row) => {
    row.forEach((cell, i) => {
      acc[i] = Math.max(acc[i] || 0, String(cell || '').length);
    });
    return acc;
  }, []);
  ws['!cols'] = colWidths.map((w) => ({
    wch: Math.min(w + 2, 60),
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Sheet1');
  XLSX.writeFile(wb, outputPath);
}

async function textToWord(text, outputPath) {
  let Document, Packer, Paragraph, TextRun;
  try {
    ({ Document, Packer, Paragraph, TextRun } = require('docx'));
  } catch {
    throw new Error('docx is not installed. Run: npm i docx');
  }
  const lines = text.split('\n').map((l) => l.trim());
  const paragraphs = lines.map(
    (line) =>
      new Paragraph({
        children: [
          new TextRun({
            text: line,
            size: 24,
            font: 'Calibri',
          }),
        ],
        spacing: {
          after: 120,
        },
      }),
  );
  const doc = new Document({
    sections: [
      {
        properties: {},
        children: paragraphs,
      },
    ],
  });
  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(outputPath, buf);
}

async function docxToPdfNode(buffer, outputPath) {
  let mammoth, PDFDocument;
  try {
    mammoth = require('mammoth');
  } catch {
    throw new Error('mammoth is not installed. Run: npm i mammoth');
  }
  try {
    PDFDocument = require('pdfkit');
  } catch {
    throw new Error('pdfkit is not installed. Run: npm i pdfkit');
  }
  // mammoth accepts {buffer} directly
  const result = await mammoth.extractRawText({
    buffer,
  });
  const text = (result.value || '').trim();
  if (!text) throw new Error('No readable text found in the Word document.');
  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 50,
      size: 'A4',
    });
    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);
    doc.font('Helvetica').fontSize(11);
    const pageWidth = doc.page.width - 100;
    // account for margins

    text.split('\n').forEach((line) => {
      const l = line.trim();
      if (l === '') {
        doc.moveDown(0.4);
      } else {
        doc.text(l, {
          width: pageWidth,
          lineGap: 3,
        });
      }
    });
    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

async function excelToPdfNode(buffer, outputPath) {
  let XLSX, PDFDocument;
  try {
    XLSX = require('xlsx');
  } catch {
    throw new Error('xlsx is not installed. Run: npm i xlsx');
  }
  try {
    PDFDocument = require('pdfkit');
  } catch {
    throw new Error('pdfkit is not installed. Run: npm i pdfkit');
  }
  const wb = XLSX.read(buffer, {
    type: 'buffer',
  });
  const sheetName = wb.SheetNames[0];
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, {
    header: 1,
    defval: '',
  });
  if (!rows.length) throw new Error('Excel file appears to be empty.');
  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      margin: 30,
      size: 'A4',
      layout: 'landscape',
    });
    const stream = fs.createWriteStream(outputPath);
    doc.pipe(stream);
    doc.font('Helvetica').fontSize(9);
    const pageWidth = doc.page.width - 60;
    const pageHeight = doc.page.height - 60;
    // Compute column widths proportionally
    const colCount = Math.max(...rows.map((r) => r.length));
    const colW = colCount > 0 ? Math.floor(pageWidth / colCount) : pageWidth;
    rows.forEach((row, ri) => {
      // New page if near bottom
      if (doc.y > pageHeight - 20) doc.addPage();
      let x = 30;
      const y = doc.y;
      let maxH = 14;
      row.forEach((cell, ci) => {
        const cellStr = String(cell ?? '');
        const h = doc.heightOfString(cellStr, {
          width: colW - 4,
        });
        maxH = Math.max(maxH, h + 4);
        // Header row bold
        if (ri === 0) doc.font('Helvetica-Bold');
        else doc.font('Helvetica');
        doc.text(cellStr, x + 2, y, {
          width: colW - 4,
          lineBreak: true,
        });
        x += colW;
      });
      doc.y = y + maxH;
      doc.x = 30;
      // Divider under header
      if (ri === 0) {
        doc
          .moveTo(30, doc.y)
          .lineTo(30 + pageWidth, doc.y)
          .stroke();
      }
    });
    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

// ── Universal convert dispatcher ───────────────────────────────────────────
// Tries LibreOffice first (best quality), falls back to Node libs

async function convertWithFallback(inputExt, targetExt, buffer, outputPath, nodeConverter) {
  const inputPath = writeTmp(buffer, inputExt);
  try {
    const loSuccess = await libreOfficeConvert(inputPath, docconvertTempDir, targetExt);
    if (loSuccess) {
      // LibreOffice writes to TEMP_DIR with same base name
      const base = path.basename(inputPath, `.${inputExt}`);
      const loOut = path.join(docconvertTempDir, `${base}.${targetExt}`);
      if (fs.existsSync(loOut)) {
        fs.renameSync(loOut, outputPath);
        cleanup(inputPath);
        return;
      }
    }
    // Fallback to Node
    await nodeConverter(buffer, outputPath);
  } finally {
    cleanup(inputPath);
  }
}

// ── MIME map ───────────────────────────────────────────────────────────────

const MIME_TYPES = {
  pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

// Helpers for .tog

const MAX_SECONDS = 45;

const MAX_BYTES = 16 * 1024 * 1024;

function unwrapMessage(message) {
  let m = message || {};
  if (m.ephemeralMessage?.message) m = m.ephemeralMessage.message;
  if (m.viewOnceMessageV2Extension?.message) m = m.viewOnceMessageV2Extension.message;
  if (m.viewOnceMessageV2?.message) m = m.viewOnceMessageV2.message;
  if (m.viewOnceMessage?.message) m = m.viewOnceMessage.message;
  if (m.documentWithCaptionMessage?.message) m = m.documentWithCaptionMessage.message;
  return m;
}

function findSource(msg) {
  const own = unwrapMessage(msg.message);
  if (own.videoMessage) {
    return {
      kind: 'video',
      target: msg,
      video: own.videoMessage,
    };
  }
  if (own.documentMessage?.mimetype?.startsWith('video/')) {
    return {
      kind: 'video',
      target: msg,
      video: own.documentMessage,
    };
  }
  const ctx =
    msg.message?.extendedTextMessage?.contextInfo ||
    msg.message?.imageMessage?.contextInfo ||
    msg.message?.videoMessage?.contextInfo ||
    null;
  const quoted = unwrapMessage(ctx?.quotedMessage);
  if (!quoted || !ctx) return null;
  const target = {
    key: {
      remoteJid: ctx.remoteJid || msg.key.remoteJid,
      fromMe: false,
      id: ctx.stanzaId,
      participant: ctx.participant,
    },
    message: quoted,
  };
  if (quoted.videoMessage) {
    return {
      kind: 'video',
      target,
      video: quoted.videoMessage,
    };
  }
  if (quoted.documentMessage?.mimetype?.startsWith('video/')) {
    return {
      kind: 'video',
      target,
      video: quoted.documentMessage,
    };
  }
  if (quoted.stickerMessage?.isAnimated) {
    return {
      kind: 'sticker',
      target,
      sticker: quoted.stickerMessage,
    };
  }
  return null;
}

function probeDuration(filePath) {
  return new Promise((resolve) => {
    execFile(ffmpegPath(), ['-i', filePath], (_err, _stdout, stderr) => {
      const m = (stderr || '').match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (!m) return resolve(0);
      resolve(+m[1] * 3600 + +m[2] * 60 + parseFloat(m[3]));
    });
  });
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    execFile(ffmpegPath(), args, (error, _stdout, stderr) => {
      if (error) {
        const tail = (stderr || '').split('\n').slice(-4).join(' ').trim();
        return reject(new Error(tail || error.message));
      }
      resolve();
    });
  });
}

// convert commands

const commands = [
  // ---- .tomp3 (mp3) ----
  {
    name: 'tomp3',
    aliases: ['mp3', 'toaudio', 'extractaudio', 'video2mp3'],
    description: 'Extract audio from a video and send as MP3',
    usage: '.tomp3 (reply to video)',
    async execute(sock, msg, args, { reply, react }) {
      const chatId = msg.key.remoteJid;
      const ctx = msg.message?.extendedTextMessage?.contextInfo;
      if (!ctx?.quotedMessage?.videoMessage) {
        return reply('❌ Reply to a *video* to extract its audio.');
      }
      await react('🎵');
      try {
        const { buffer } = await downloadQuoted(sock, msg);
        if (!buffer || !buffer.length) throw new Error('Download failed');
        const converted = await toAudio(buffer, 'mp4');
        await sock.sendMessage(
          chatId,
          {
            audio: converted,
            mimetype: 'audio/mpeg',
            fileName: 'audio.mp3',
          },
          {
            quoted: msg,
          },
        );
      } catch (e) {
        reply(`❌ Conversion failed: ${e.message}`);
      }
    },
  },

  // ---- .tovideo (tov) ----
  {
    name: 'tovideo',
    aliases: ['tov', 'stickervideo', 'webptomp4', 'stickertomp4', 'sticker2video'],
    description: 'Convert an animated WebP sticker to an MP4 video',
    usage: '.tovideo (reply to animated sticker)',
    async execute(sock, msg, args, { reply, react }) {
      const chatId = msg.key.remoteJid;
      const ctx = msg.message?.extendedTextMessage?.contextInfo;
      if (!ctx?.quotedMessage?.stickerMessage) {
        return reply('❌ Reply to an *animated sticker* to convert it to video.');
      }
      await react('🎬');
      try {
        const { buffer } = await downloadQuoted(sock, msg);
        if (!buffer || !buffer.length) throw new Error('Download failed');
        const mp4Buffer = await webp2mp4(buffer);
        if (!mp4Buffer || !mp4Buffer.length) throw new Error('Conversion returned empty output');
        await sock.sendMessage(
          chatId,
          {
            video: mp4Buffer,
            mimetype: 'video/mp4',
            fileName: 'sticker.mp4',
          },
          {
            quoted: msg,
          },
        );
      } catch (e) {
        reply(`❌ Conversion failed: ${e.message}`);
      }
    },
  },

  // ---- .toexcel (xlsx) ----
  {
    name: 'toexcel',
    aliases: ['xlsx', 'pdftoexcel', 'pdf2excel'],
    description: 'Convert a PDF to Excel (.xlsx)',
    usage: '.toexcel (reply to a PDF)',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const downloaded = await downloadDocument(sock, msg);
      if (!downloaded) return extra.reply('📎 Reply to a *PDF document* with *.toexcel*');
      const { buffer, docMsg } = downloaded;
      if (!(docMsg.mimetype || '').includes('pdf'))
        return extra.reply('❌ Only *PDF* files can be converted to Excel.');
      await sock.sendMessage(chatId, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      const outPath = path.join(docconvertTempDir, `out_${Date.now()}.xlsx`);
      try {
        const text = await pdfToText(buffer);
        await textToExcel(text, outPath);
        await sock.sendMessage(
          chatId,
          {
            document: fs.readFileSync(outPath),
            mimetype: MIME_TYPES.xlsx,
            fileName: 'converted.xlsx',
            caption: '✅ Converted to Excel.',
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(chatId, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (e) {
        console.error('toexcel error:', e);
        await extra.reply(`❌ Conversion failed: ${e.message}`);
        await sock.sendMessage(chatId, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      } finally {
        cleanup(outPath);
      }
    },
  },

  // ---- .toword (tow) ----
  {
    name: 'toword',
    aliases: ['tow', 'docx2', 'pdftoword', 'pdf2word'],
    description: 'Convert a PDF to Word (.docx)',
    usage: '.toword (reply to a PDF)',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const downloaded = await downloadDocument(sock, msg);
      if (!downloaded) return extra.reply('📎 Reply to a *PDF document* with *.toword*');
      const { buffer, docMsg } = downloaded;
      if (!(docMsg.mimetype || '').includes('pdf'))
        return extra.reply('❌ Only *PDF* files can be converted to Word.');
      await sock.sendMessage(chatId, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      const outPath = path.join(docconvertTempDir, `out_${Date.now()}.docx`);
      try {
        const text = await pdfToText(buffer);
        await textToWord(text, outPath);
        await sock.sendMessage(
          chatId,
          {
            document: fs.readFileSync(outPath),
            mimetype: MIME_TYPES.docx,
            fileName: 'converted.docx',
            caption: '✅ Converted to Word.',
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(chatId, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (e) {
        console.error('toword error:', e);
        await extra.reply(`❌ Conversion failed: ${e.message}`);
        await sock.sendMessage(chatId, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      } finally {
        cleanup(outPath);
      }
    },
  },

  // ---- .topdf (top) ----
  {
    name: 'topdf',
    aliases: ['top', 'converttopdf', 'makepdf', 'make2pdf'],
    description: 'Convert Word (.docx) or Excel (.xlsx) to PDF',
    usage: '.topdf (reply to a .docx or .toexcel)',
    async execute(sock, msg, args, extra) {
      const chatId = extra.from;
      const downloaded = await downloadDocument(sock, msg);
      if (!downloaded)
        return extra.reply('📎 Reply to a *Word (.docx)* or *Excel (.xlsx)* with *.topdf*');
      const { buffer, docMsg } = downloaded;
      const mime = docMsg.mimetype || '';
      const fileName = (docMsg.fileName || '').toLowerCase();
      const isDocx =
        mime.includes('wordprocessingml') ||
        mime.includes('msword') ||
        fileName.endsWith('.docx') ||
        fileName.endsWith('.doc');
      const isXlsx =
        mime.includes('spreadsheetml') ||
        mime.includes('ms-excel') ||
        fileName.endsWith('.xlsx') ||
        fileName.endsWith('.xls');
      if (!isDocx && !isXlsx)
        return extra.reply('❌ Send a *Word (.docx)* or *Excel (.xlsx)* file.');
      await sock.sendMessage(chatId, {
        react: {
          text: '⏳',
          key: msg.key,
        },
      });
      const outPath = path.join(docconvertTempDir, `out_${Date.now()}.pdf`);
      try {
        if (isDocx) {
          await convertWithFallback('docx', 'pdf', buffer, outPath, docxToPdfNode);
        } else {
          await convertWithFallback('xlsx', 'pdf', buffer, outPath, excelToPdfNode);
        }
        await sock.sendMessage(
          chatId,
          {
            document: fs.readFileSync(outPath),
            mimetype: MIME_TYPES.pdf,
            fileName: 'converted.pdf',
            caption: '✅ Converted to PDF.',
          },
          {
            quoted: msg,
          },
        );
        await sock.sendMessage(chatId, {
          react: {
            text: '✅',
            key: msg.key,
          },
        });
      } catch (e) {
        console.error('topdf error:', e);
        await extra.reply(`❌ Conversion failed: ${e.message}`);
        await sock.sendMessage(chatId, {
          react: {
            text: '❌',
            key: msg.key,
          },
        });
      } finally {
        cleanup(outPath);
      }
    },
  },

  // ---- .togif (tog) ----
  {
    name: 'togif',
    aliases: ['tog', 'asgif', 'sendgif', 'videogif', 'video2gif'],
    description: 'Send a video as a WhatsApp GIF',
    usage: '.togif (reply to a video, gif, or animated sticker)',
    async execute(sock, msg, _args, extra) {
      const chatId = extra.from;
      const ts = Date.now();
      const inputFile = path.join(getTempDir(), `gif_in_${ts}.tmp`);
      const outputFile = path.join(getTempDir(), `gif_out_${ts}.mp4`);
      try {
        const source = findSource(msg);
        if (!source) {
          return extra.reply(
            '🎞️ Reply to a *video*, *gif*, or *animated sticker* with `.togif`.\n' +
              'You can also send a video with `.togif` as the caption.',
          );
        }
        if (extra.react) await extra.react('🎞️').catch(() => {});
        const buf = await downloadMediaMessage(
          source.target,
          'buffer',
          {},
          {
            logger: undefined,
            reuploadRequest: sock.updateMediaMessage,
          },
        );
        if (!buf || !buf.length) throw new Error('Failed to download the media.');
        // Animated sticker → mp4 via existing converter, then mark as gif
        if (source.kind === 'sticker') {
          const { webp2mp4 } = require('../../utils/media/webp2mp4');
          const mp4 = await webp2mp4(buf);
          if (!mp4?.length) throw new Error('Sticker conversion returned empty output.');
          if (mp4.length > MAX_BYTES) throw new Error('Converted GIF is larger than 16MB.');
          await sock.sendMessage(
            chatId,
            {
              video: mp4,
              gifPlayback: true,
              mimetype: 'video/mp4',
            },
            {
              quoted: msg,
            },
          );
          if (extra.react) await extra.react('✅').catch(() => {});
          return;
        }
        fs.writeFileSync(inputFile, buf);
        const duration = await probeDuration(inputFile);
        const trimArgs = duration > MAX_SECONDS ? ['-t', String(MAX_SECONDS)] : [];
        await runFfmpeg([
          '-y',
          '-i',
          inputFile,
          ...trimArgs,
          '-an',
          '-vf',
          'scale=trunc(iw/2)*2:trunc(ih/2)*2',
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '28',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          '-f',
          'mp4',
          outputFile,
        ]);
        if (!fs.existsSync(outputFile) || fs.statSync(outputFile).size === 0) {
          throw new Error('Conversion produced an empty file.');
        }
        const outBuf = fs.readFileSync(outputFile);
        if (outBuf.length > MAX_BYTES) throw new Error('Converted GIF is larger than 16MB.');
        await sock.sendMessage(
          chatId,
          {
            video: outBuf,
            gifPlayback: true,
            mimetype: 'video/mp4',
          },
          {
            quoted: msg,
          },
        );
        if (extra.react) await extra.react('✅').catch(() => {});
      } catch (error) {
        console.error('[togif]', error.message);
        if (extra.react) await extra.react('❌').catch(() => {});
        // Last resort: try the original bytes as a gif if ffmpeg blew up
        try {
          const source = findSource(msg);
          if (source?.kind === 'video') {
            const raw = await downloadMediaMessage(
              source.target,
              'buffer',
              {},
              {
                logger: undefined,
                reuploadRequest: sock.updateMediaMessage,
              },
            );
            if (raw?.length && raw.length <= MAX_BYTES) {
              await sock.sendMessage(
                chatId,
                {
                  video: raw,
                  gifPlayback: true,
                  mimetype: 'video/mp4',
                },
                {
                  quoted: msg,
                },
              );
              return;
            }
          }
        } catch (_) {}
        await extra.reply(`❌ ToGIF failed: ${error.message}`);
      } finally {
        for (const file of [inputFile, outputFile]) {
          try {
            if (fs.existsSync(file)) fs.unlinkSync(file);
          } catch (_) {}
        }
      }
    },
  },
];
