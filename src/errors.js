/**
 * Custom compiler error with source location and line preview.
 */
export class BJPError extends Error {
  constructor(phase, message, file, line, col, source = '') {
    super(`${phase}Error: ${message}`);
    this.phase = phase;
    this.rawMessage = message;
    this.file = file;
    this.line = line;
    this.col = col;
    this.source = source;
  }

  format() {
    const header = `\x1b[31merror[${this.phase}]\x1b[0m: ${this.rawMessage}`;
    const loc = `  \x1b[36m-->\x1b[0m ${this.file}:${this.line}:${this.col}`;
    if (!this.source) return `${header}\n${loc}`;

    const lines = this.source.split(/\r?\n/);
    const lineText = lines[this.line - 1] ?? '';
    const lineNo = String(this.line);
    const pad = ' '.repeat(lineNo.length);
    const caretOffset = Math.max(0, this.col - 1);

    return [
      header,
      loc,
      `  ${pad} |`,
      `  ${lineNo} | ${lineText}`,
      `  ${pad} | ${' '.repeat(caretOffset)}\x1b[31m^\x1b[0m`,
    ].join('\n');
  }
}
