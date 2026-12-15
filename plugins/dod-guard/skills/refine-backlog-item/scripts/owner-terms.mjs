// Turns the planned paths and symbols of a refinement into matchers that find the text of an issue naming them.

import { readTextFile } from "../../../lib/read-text.mjs";

const LINE_BREAK = /\r?\n/u;
const FILE_EXTENSION = /\.\w+$/u;
const REGEXP_SYNTAX = /[.*+?^${}()|[\]\\]/gu;
const NEVER = /(?!)/u;

function readTerms(path) {
  return readTextFile(path)
    .split(LINE_BREAK)
    .map((line) => line.trim())
    .filter(Boolean);
}

function normalizePath(text) {
  return text.trim().replaceAll("\\", "/").toLowerCase();
}

// Issues cite a file from their own root and often with backslashes, so a path matches on its last two
// parts only. Two parts keep a common file name such as index.ts from matching every issue.
function searchNeedle(term) {
  return normalizePath(term).split("/").filter(Boolean).slice(-2).join("/");
}

function fileNameIndex(files) {
  const index = new Map();
  for (const file of files) {
    const path = normalizePath(file);
    const name = path.slice(path.lastIndexOf("/") + 1);
    index.set(name, [...(index.get(name) ?? []), path]);
  }
  return index;
}

// A planned path is often shorter than the tracked one (relative to a subfolder) or longer (absolute), so two
// paths name one file when either ends with the other at a folder boundary.
function sameFile(a, b) {
  return a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);
}

// holders are the listed files with the planned file's name. Two holders are two files with that name even when
// both end with the planned path, so sameFile only decides whether the one holder is the planned file.
function isOnlyHolder(holders, path) {
  return holders.length === 0 || (holders.length === 1 && sameFile(holders[0], path));
}

// The pattern for a term's file name written without a folder. The name stands for the term only when no
// other file has it, which keeps index.ts out and lets a planned file that does not exist yet match.
// ASSUMPTION: a name without an extension is never searched alone, because a word such as Makefile or lib
// matches ordinary sentences, and a path that ends in a folder has no file name.
// The character before the name must not belong to a path, so another folder's copy and old-name.mjs are other
// files, and the text after it must not continue the name, so name.mjs.bak is another file.
function bareNamePattern(term, index) {
  const path = normalizePath(term);
  const name = path.slice(path.lastIndexOf("/") + 1);
  const namesFileInFolder = path.includes("/") && FILE_EXTENSION.test(name);
  if (index === null || !namesFileInFolder) {
    return NEVER;
  }
  if (!isOnlyHolder(index.get(name) ?? [], path)) {
    return NEVER;
  }
  return new RegExp(`(?<![\\w./-])${name.replaceAll(REGEXP_SYNTAX, "\\$&")}(?![\\w-]|\\.\\w)`, "u");
}

// files lists the checkout's files. Without it no bare file name can be told from a common one, so none is
// searched alone.
function termMatchers(terms, files = null) {
  const index = files && fileNameIndex(files);
  return terms.map((term) => {
    const needle = searchNeedle(term);
    const bare = bareNamePattern(term, index);
    return { term, matches: (text) => text.includes(needle) || bare.test(text) };
  });
}

export { bareNamePattern, fileNameIndex, normalizePath, readTerms, searchNeedle, termMatchers };
