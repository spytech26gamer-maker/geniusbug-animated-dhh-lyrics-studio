"use strict";
const assert = require("node:assert/strict");
const { parseGeminiOffset, readGeminiWords } = require("../src/word-timing");

assert.equal(parseGeminiOffset("0.42s"), 0.42);
assert.equal(parseGeminiOffset("01:02.5"), 62.5);
assert.equal(parseGeminiOffset("00:01:02.5"), 62.5);
assert.equal(parseGeminiOffset({seconds: 2, nanos: 500000000}), 2.5);
assert.ok(Number.isNaN(parseGeminiOffset("not-a-time")));

const documentedShape = {
  id: "test-interaction",
  steps: [{
    content: [{
      text: "Huzz down we make",
      annotations: [
        {type:"word_info", text:"Huzz", start_offset:"0.00s", end_offset:"0.32s", speaker:"spk:0"},
        {type:"word_info", text:"down", start_offset:"0.32s", end_offset:"0.58s", speaker:"spk:0"},
        {type:"word_info", text:"we", start_offset:"0.58s", end_offset:"0.74s", speaker:"spk:0"},
        {type:"word_info", text:"make", start_offset:"0.74s", end_offset:"1.10s", speaker:"spk:0"}
      ]
    }]
  }]
};
const words = readGeminiWords(documentedShape);
assert.deepEqual(words.map(w => w.text), ["Huzz","down","we","make"]);
assert.equal(words[0].start, 0);
assert.equal(words[0].end, 0.32);
assert.equal(words[0].speaker, "spk:0");

// Nested envelopes and startOffset/endOffset variants are supported.
const nested = { result: { data: [{ content: [{ annotations: [
  {type:"word_info", text:"again", startOffset:"2.0s", endOffset:"2.3s"},
  {type:"word_info", text:"bad", start_offset:"3.0s", end_offset:"2.9s"},
  {type:"word_info", text:"again", startOffset:"2.0s", endOffset:"2.3s"}
]}]}]}};
const more = readGeminiWords(nested);
assert.equal(more.length, 1);
assert.equal(more[0].text, "again");
assert.equal(more[0].start, 2);
assert.equal(more[0].end, 2.3);

console.log("Gemini word timestamp parser: all tests passed.");
