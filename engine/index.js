// engine/index.js — gom export của engine Crossianeer.
'use strict';
const normalize = require('./normalize');
const { align, autoAligned, splitSentences } = require('./align');
const { segment } = require('./segment');
const { karaokeClips, karaokeLine, wordRanges } = require('./karaoke');
const { listParams, pickLatest } = require('./mogrt-def');
const { hexToRgba, resolvePreset } = require('./preset');
const { parseGlossary, applyGlossary } = require('./glossary');
const { fromMlx } = require('./whisper');
const { ffmpegArgs } = require('./timeline-audio');
const { parseMarks, keywordSel } = require('./keywords');
const { snapCues } = require('./snap');
const { buildCaptions } = require('./pipeline');
const linebreak = require('./linebreak');

module.exports = {
  normalize, align, autoAligned, splitSentences, segment, karaokeClips, karaokeLine, wordRanges,
  listParams, pickLatest, hexToRgba, resolvePreset, parseGlossary, applyGlossary, fromMlx,
  ffmpegArgs, parseMarks, keywordSel, snapCues, buildCaptions, linebreak,
};
