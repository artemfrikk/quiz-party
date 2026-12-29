// Квизы: папки quizzes/<имя>/quiz.json + media/
import fs from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';

export function isSafeName(name) {
  if (typeof name !== 'string') return false;
  if (!name.trim() || name.length > 80) return false;
  if (name !== name.trim()) return false;
  if (name.startsWith('.') || name.endsWith('.')) return false;
  if (/[\\/:*?"<>|\x00-\x1f]/.test(name)) return false;
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(name)) return false;
  return true;
}

function check(name) {
  if (!isSafeName(name)) throw new Error('BadName');
}

const quizDir = (dir, name) => path.join(dir, name);
export const mediaDir = (dir, name) => { check(name); return path.join(dir, name, 'media'); };

export function isQuiz(quiz) {
  if (!Array.isArray(quiz?.slides) || (quiz.title != null && typeof quiz.title !== 'string')) return false;
  const ids = new Set();
  const strings = (values) => Array.isArray(values) && values.every((v) => typeof v === 'string');
  for (const slide of quiz.slides) {
    if (!slide || typeof slide.id !== 'string' || !slide.id || ids.has(slide.id) || Object.hasOwn(Object.prototype, slide.id)) return false;
    ids.add(slide.id);
    if (slide.text != null && typeof slide.text !== 'string') return false;
    if (slide.media != null && (!['image', 'video', 'audio'].includes(slide.media.kind) || typeof slide.media.src !== 'string')) return false;
    if (slide.type === 'info') continue;
    if (slide.type !== 'question') return false;
    if (slide.accepted != null && !strings(slide.accepted)) return false;
    if (slide.answerType === 'choice') {
      if (!strings(slide.options) || slide.options.length > 4) return false;
    } else if (slide.answerType !== 'text') return false;
    if (slide.points != null && (!Number.isFinite(slide.points) || slide.points < 0)) return false;
    if (slide.timeLimit != null && (!Number.isFinite(slide.timeLimit) || slide.timeLimit < 0 || slide.timeLimit > 2147483)) return false;
  }
  return true;
}

async function exists(p) {
  try { await fs.access(p); return true; } catch { return false; }
}

export async function listQuizzes(dir) {
  await fs.mkdir(dir, { recursive: true });
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || !isSafeName(e.name)) continue;
    try {
      const q = JSON.parse(await fs.readFile(path.join(dir, e.name, 'quiz.json'), 'utf8'));
      out.push({ name: e.name, title: q.title ?? e.name, slideCount: q.slides?.length ?? 0 });
    } catch { /* не квиз */ }
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

export async function loadQuiz(dir, name) {
  check(name);
  const file = path.join(quizDir(dir, name), 'quiz.json');
  if (!(await exists(file))) throw new Error('NotFound');
  const quiz = JSON.parse(await fs.readFile(file, 'utf8'));
  if (!isQuiz(quiz)) throw new Error('BadQuiz');
  return quiz;
}

const pendingSaves = new Map();

export async function saveQuiz(dir, name, quiz) {
  check(name);
  const target = path.resolve(dir, name);
  const key = process.platform === 'win32' || process.platform === 'darwin' ? target.toLowerCase() : target;
  const previous = pendingSaves.get(key) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(() => writeQuiz(dir, name, quiz));
  pendingSaves.set(key, next);
  try {
    await next;
  } finally {
    if (pendingSaves.get(key) === next) pendingSaves.delete(key);
  }
}

async function writeQuiz(dir, name, quiz) {
  check(name);
  await fs.mkdir(mediaDir(dir, name), { recursive: true });
  const file = path.join(quizDir(dir, name), 'quiz.json');
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(tmp, JSON.stringify(quiz, null, 2), 'utf8');
    await fs.rename(tmp, file);
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

export async function duplicateQuiz(dir, name, newName) {
  check(name); check(newName);
  if (!(await exists(quizDir(dir, name)))) throw new Error('NotFound');
  if (await exists(quizDir(dir, newName))) throw new Error('Exists');
  await fs.cp(quizDir(dir, name), quizDir(dir, newName), { recursive: true });
}

export async function deleteQuiz(dir, name) {
  check(name);
  if (!(await exists(quizDir(dir, name)))) throw new Error('NotFound');
  await fs.rm(quizDir(dir, name), { recursive: true, force: true });
}

export async function renameQuiz(dir, name, newName) {
  check(name); check(newName);
  if (!(await exists(quizDir(dir, name)))) throw new Error('NotFound');
  if (name.toLowerCase() !== newName.toLowerCase() && (await exists(quizDir(dir, newName)))) throw new Error('Exists');
  await fs.rename(quizDir(dir, name), quizDir(dir, newName));
}
