"use strict";

// Parse Gemini 3.5 Transcribe word timestamp offsets.
// The API commonly serializes offsets as strings such as "0.420s".
function parseGeminiOffset(value) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (value && typeof value === "object" && value.seconds != null) {
    return Number(value.seconds) + Number(value.nanos || 0) / 1e9;
  }
  const raw=String(value == null ? "" : value).trim();
  if (!raw) return NaN;
  const withUnit=raw.match(/^(-?\d+(?:\.\d+)?)\s*(ms|msec|s|sec|secs|second|seconds)?$/i);
  if (withUnit) {
    const n=Number(withUnit[1]);
    return /^m/i.test(withUnit[2] || "") ? n/1000 : n;
  }
  const clock=raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/);
  if (clock) {
    if (clock[3] != null) return Number(clock[1])*3600 + Number(clock[2])*60 + Number(clock[3]) + Number("0."+(clock[4] || "0"));
    return Number(clock[1])*60 + Number(clock[2]);
  }
  return NaN;
}

function readWords(root) {
  const out=[];
  const seen=new Set();
  const scalarKeys=new Set([
    "type","text","word","token","start_offset","startOffset","start_time","startTime","start",
    "end_offset","endOffset","end_time","endTime","end","speaker","speaker_id","start_index","end_index"
  ]);
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    const type=String(node.type || "").toLowerCase();
    const text=node.word ?? node.text ?? node.token ?? (typeof node.content === "string" ? node.content : undefined);
    const rawStart=node.start_offset ?? node.startOffset ?? node.start_time ?? node.startTime ?? node.start;
    const rawEnd=node.end_offset ?? node.endOffset ?? node.end_time ?? node.endTime ?? node.end;
    const looksLikeWord=type === "word_info" || (!type && text != null && rawStart != null && rawEnd != null);
    if (looksLikeWord && text != null && rawStart != null && rawEnd != null) {
      const start=parseGeminiOffset(rawStart);
      const end=parseGeminiOffset(rawEnd);
      const word=String(text).trim();
      if (word && Number.isFinite(start) && Number.isFinite(end) && end > start) {
        const key=word.toLocaleLowerCase()+"|"+start.toFixed(4)+"|"+end.toFixed(4);
        if (!seen.has(key)) {
          seen.add(key);
          out.push({text:word,start,end,speaker:node.speaker ?? node.speaker_id ?? null});
        }
      }
    }
    // Do not skip object-valued "content": word_info annotations are nested under
    // Interactions API steps[].content[].annotations[].
    for (const [key,value] of Object.entries(node)) {
      if (scalarKeys.has(key)) continue;
      if (value && typeof value === "object") visit(value);
    }
  }
  visit(root);
  return out.sort((a,b)=>a.start-b.start);
}

function getTranscriptionDiagnostics(raw) {
  const types={};
  let steps=0,contentItems=0,annotations=0,wordInfo=0;
  const sampleKeys=[];
  function visit(node) {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (Array.isArray(node.content)) contentItems += node.content.length;
    if (Array.isArray(node.annotations)) {
      for (const annotation of node.annotations) {
        annotations++;
        const type=String(annotation && annotation.type || "(missing type)");
        types[type]=(types[type] || 0)+1;
        if (type === "word_info") wordInfo++;
        if (sampleKeys.length < 3 && annotation && typeof annotation === "object") sampleKeys.push(Object.keys(annotation));
      }
    }
    for (const [key,value] of Object.entries(node)) {
      if (key === "annotations") continue;
      if (value && typeof value === "object") visit(value);
    }
  }
  steps=Array.isArray(raw && raw.steps) ? raw.steps.length : 0;
  visit(raw);
  return {
    status:raw && raw.status || "unknown",
    steps,
    contentItems,
    annotations,
    wordInfo,
    annotationTypes:types,
    sampleAnnotationKeys:sampleKeys,
    hasOutputText:!!(raw && (raw.output_text || raw.outputText))
  };
}

module.exports={parseGeminiOffset,readWords,getTranscriptionDiagnostics};
