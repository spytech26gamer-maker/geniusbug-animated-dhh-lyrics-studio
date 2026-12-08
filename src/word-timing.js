"use strict";

// Gemini 3.5 Transcribe word_info parser.
// Walks Interactions API response steps[].content[].annotations[] and tolerates
// timestamp offsets represented as seconds (e.g. "0.42s"), numbers, or clock strings.
function parseGeminiOffset(value) {
  if (typeof value === "number") return value;
  if (value && typeof value === "object" && value.seconds != null) {
    return Number(value.seconds) + Number(value.nanos || 0) / 1e9;
  }
  const s = String(value ?? "").trim();
  if (!s) return NaN;
  if (/^\d+(?:\.\d+)?s$/i.test(s)) return Number(s.slice(0, -1));
  if (/^\d+(?:\.\d+)?$/.test(s)) return Number(s);
  const clock = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.(\d+))?$/);
  if (clock) {
    const first = Number(clock[1]);
    const second = Number(clock[2]);
    const third = clock[3] == null ? 0 : Number(clock[3]);
    const fraction = clock[4] == null ? 0 : Number("0." + clock[4]);
    return clock[3] == null
      ? first * 60 + second + fraction
      : first * 3600 + second * 60 + third + fraction;
  }
  return NaN;
}

function readGeminiWords(root) {
  const words = [];
  const seen = new Set();
  const scalarKeys = new Set([
    "text", "word", "token", "start_offset", "startOffset",
    "start_time", "startTime", "start", "end_offset", "endOffset",
    "end_time", "endTime", "end", "speaker", "start_index", "end_index"
  ]);

  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const value of node) walk(value);
      return;
    }

    const text = node.text ?? node.word ?? node.token
      ?? (typeof node.content === "string" ? node.content : undefined);
    const rawStart = node.start_offset ?? node.startOffset
      ?? node.start_time ?? node.startTime ?? node.start;
    const rawEnd = node.end_offset ?? node.endOffset
      ?? node.end_time ?? node.endTime ?? node.end;

    if (text != null && rawStart != null && rawEnd != null) {
      const start = parseGeminiOffset(rawStart);
      const end = parseGeminiOffset(rawEnd);
      const word = String(text).trim();
      if (word && Number.isFinite(start) && Number.isFinite(end) && end > start) {
        const key = word + "|" + start.toFixed(4) + "|" + end.toFixed(4);
        if (!seen.has(key)) {
          seen.add(key);
          words.push({ text: word, start, end, speaker: node.speaker || null });
        }
      }
    }

    // Do not skip object-valued content: it carries word_info annotations.
    for (const [key, value] of Object.entries(node)) {
      if (scalarKeys.has(key)) continue;
      if (value && typeof value === "object") walk(value);
    }
  }

  walk(root);
  return words.sort((a, b) => a.start - b.start || a.end - b.end);
}

module.exports = { parseGeminiOffset, readGeminiWords };
