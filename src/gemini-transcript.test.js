"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {parseGeminiOffset,readWords,getTranscriptionDiagnostics}=require("./gemini-transcript");

test("parses Gemini seconds and common offset representations",()=>{
  assert.equal(parseGeminiOffset("0.420s"),0.42);
  assert.equal(parseGeminiOffset("125ms"),0.125);
  assert.equal(parseGeminiOffset("1.25"),1.25);
  assert.equal(parseGeminiOffset("00:01.250"),1.25);
  assert.equal(parseGeminiOffset({seconds:2,nanos:500000000}),2.5);
  assert.ok(Number.isNaN(parseGeminiOffset("not-a-time")));
});

test("extracts word_info annotations nested in Interactions API content",()=>{
  const response={
    status:"completed",
    steps:[{
      type:"model_output",
      content:[{
        type:"text",
        text:"hello world",
        annotations:[
          {type:"word_info",word:"hello",start_offset:"0.100s",end_offset:"0.420s",speaker_id:0},
          {type:"word_info",word:"world",start_offset:"0.430s",end_offset:"0.900s",speaker_id:0}
        ]
      }]
    }]
  };
  assert.deepEqual(readWords(response),[
    {text:"hello",start:0.1,end:0.42,speaker:0},
    {text:"world",start:0.43,end:0.9,speaker:0}
  ]);
});

test("walks extra response wrappers and removes duplicate annotations",()=>{
  const response={result:{interaction:{steps:[{content:[{annotations:[
    {type:"word_info",text:"one",start_offset:"1s",end_offset:"1.2s"},
    {type:"word_info",text:"one",start_offset:"1s",end_offset:"1.2s"}
  ]}]}]}}};
  assert.equal(readWords(response).length,1);
});

test("rejects invalid or reversed timestamps instead of inventing timing",()=>{
  const response={steps:[{content:[{annotations:[
    {type:"word_info",word:"bad",start_offset:"2s",end_offset:"1s"},
    {type:"word_info",word:"unknown",start_offset:"?",end_offset:"2s"}
  ]}]}]};
  assert.deepEqual(readWords(response),[]);
});

test("reports whether Gemini returned word_info annotations",()=>{
  const response={steps:[{content:[{annotations:[
    {type:"word_info",word:"go",start_offset:"0s",end_offset:"0.2s"}
  ]}]}]};
  const d=getTranscriptionDiagnostics(response);
  assert.equal(d.steps,1);
  assert.equal(d.annotations,1);
  assert.equal(d.wordInfo,1);
  assert.deepEqual(d.annotationTypes,{word_info:1});
});
