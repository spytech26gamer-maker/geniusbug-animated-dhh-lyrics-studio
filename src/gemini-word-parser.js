"use strict";

function parseGeminiOffset(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN;
  if (value && typeof value === "object" && value.seconds != null) {
    return Number(value.seconds) + Number(value.nanos || 0) / 1e9;
  }
  const text = String(value ?? "").trim();
  if (!text) return NaN;
  const seconds = text.match(/^(-?\d+(?:\.\d+)?)\s*s$/i);
  if (seconds) return Number(seconds[1]);
  if (/^-?\d+(?:\.\d+)?$/.test(text)) return Number(text);
  const clock = text.match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/);
  if (clock) {
    if (clock[3] != null) return Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3]) + Number("0." + (clock[4] || "0"));
    return Number(clock[1]) * 60 + Number(clock[2]);
  }
  return NaN;
}

function readWords(root) {
  const output = [];
  const seen = new Set();
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const text = typeof node.text === "string" ? node.text :
      typeof node.word === "string" ? node.word :
      typeof node.token === "string" ? node.token : null;
    const rawStart = node.start_offset ?? node.startOffset ?? node.start_time ?? node.startTime ?? node.start;
    const rawEnd = node.end_offset ?? node.endOffset ?? node.end_time ?? node.endTime ?? node.end;
    if (text != null && rawStart != null && rawEnd != null) {
      const start = parseGeminiOffset(rawStart);
      const end = parseGeminiOffset(rawEnd);
      const clean = text.trim();
      if (clean && Number.isFinite(start) && Number.isFinite(end) && end > start) {
        const key = clean + "|" + start.toFixed(4) + "|" + end.toFixed(4);
        if (!seen.has(key)) {
          seen.add(key);
          output.push({ text: clean, start, end, speaker: node.speaker || null });
        }
      }
    }
    const scalarKeys = new Set([
      "text", "word", "token", "type", "speaker", "start_offset", "startOffset",
      "start_time", "startTime", "start", "end_offset", "endOffset", "end_time",
      "endTime", "end", "start_index", "end_index"
    ]);
    for (const [key, value] of Object.entries(node)) {
      if (scalarKeys.has(key)) continue;
      if (value && typeof value === "object") visit(value);
    }
  };
  visit(root);
  return output.sort((a, b) => a.start - b.start || a.end - b.end);
}

module.exports = { parseGeminiOffset, readWords };
